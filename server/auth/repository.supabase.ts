// Supabase(Postgres) 저장소. service role 클라이언트로만 접근한다.
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import {
  DuplicateError,
  type AuthRepository,
  type AuthUser,
} from './repository.js'

// PostgREST는 다대일 관계를 객체로, 일대다 관계를 배열로 돌려준다.
// 어느 쪽이 와도 읽을 수 있게 맞춘다.
const oneOf = <T extends z.ZodType>(schema: T) =>
  z.union([schema, z.array(schema)]).transform((value): z.infer<T> | undefined =>
    Array.isArray(value) ? value[0] : value,
  )

const identityRefSchema = z.object({ provider: z.string(), provider_user_id: z.string() })

const userRowSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: z.string(),
  auth_identities: z.array(identityRefSchema).optional(),
})
type UserRow = z.infer<typeof userRowSchema>

const USER_COLUMNS = 'id, email, role, auth_identities(provider, provider_user_id)'

function toAuthUser(row: UserRow): AuthUser {
  const local = row.auth_identities?.find((identity) => identity.provider === 'local')
  return { id: row.id, loginId: local?.provider_user_id ?? null, email: row.email, role: row.role }
}

/** DB 오류는 내부 오류로 올린다. 메시지는 서버 로그에만 남는다. */
function check(operation: string, error: { message: string } | null): void {
  if (error) throw new Error(`[auth] DB 작업 실패 (${operation}): ${error.message}`)
}

export function createSupabaseAuthRepository(supabase: SupabaseClient): AuthRepository {
  async function findUserById(userId: string): Promise<AuthUser | null> {
    const { data, error } = await supabase
      .from('users')
      .select(USER_COLUMNS)
      .eq('id', userId)
      .maybeSingle()
    check('findUserById', error)
    return data ? toAuthUser(userRowSchema.parse(data)) : null
  }

  return {
    async createLocalUser({ email, loginId, passwordHash, agreedAt }) {
      const { data, error } = await supabase.rpc('auth_create_local_user', {
        p_email: email,
        p_login_id: loginId,
        p_password_hash: passwordHash,
        p_agreed_at: agreedAt.toISOString(),
      })
      if (error) {
        if (error.message.includes('AUTH_LOGIN_ID_TAKEN')) throw new DuplicateError('loginId')
        if (error.message.includes('AUTH_EMAIL_TAKEN')) throw new DuplicateError('email')
        check('createLocalUser', error)
      }
      return { id: z.string().parse(data), loginId, email, role: 'user' }
    },

    async isLoginIdTaken(loginId) {
      const { data, error } = await supabase
        .from('auth_identities')
        .select('id')
        .eq('provider', 'local')
        .eq('provider_user_id', loginId)
        .maybeSingle()
      check('isLoginIdTaken', error)
      return data !== null
    },

    async findLocalIdentity(loginId) {
      const { data, error } = await supabase
        .from('auth_identities')
        .select('user_id, password_hash')
        .eq('provider', 'local')
        .eq('provider_user_id', loginId)
        .maybeSingle()
      check('findLocalIdentity', error)
      if (!data) return null
      const row = z
        .object({ user_id: z.string(), password_hash: z.string().nullable() })
        .parse(data)
      if (row.password_hash === null) return null
      const user = await findUserById(row.user_id)
      return user ? { user, passwordHash: row.password_hash } : null
    },

    async findUserByEmail(email) {
      const { data, error } = await supabase
        .from('users')
        .select(USER_COLUMNS)
        .eq('email', email)
        .maybeSingle()
      check('findUserByEmail', error)
      return data ? toAuthUser(userRowSchema.parse(data)) : null
    },

    async getLocalCredentials(userId) {
      const { data, error } = await supabase
        .from('auth_identities')
        .select('provider_user_id, password_hash')
        .eq('user_id', userId)
        .eq('provider', 'local')
        .maybeSingle()
      check('getLocalCredentials', error)
      if (!data) return null
      const row = z
        .object({ provider_user_id: z.string(), password_hash: z.string().nullable() })
        .parse(data)
      if (row.password_hash === null) return null
      return { loginId: row.provider_user_id, passwordHash: row.password_hash }
    },

    async deleteUser(userId) {
      const { error } = await supabase.from('users').delete().eq('id', userId)
      check('deleteUser', error)
    },

    async createSession({ userId, tokenHash, expiresAt }) {
      const { error } = await supabase.from('sessions').insert({
        user_id: userId,
        token_hash: tokenHash,
        expires_at: expiresAt.toISOString(),
      })
      check('createSession', error)
    },

    async findSessionWithUser(tokenHash) {
      const { data, error } = await supabase
        .from('sessions')
        .select(`expires_at, users(${USER_COLUMNS})`)
        .eq('token_hash', tokenHash)
        .maybeSingle()
      check('findSessionWithUser', error)
      if (!data) return null
      const row = z
        .object({ expires_at: z.string(), users: oneOf(userRowSchema) })
        .parse(data)
      if (!row.users) return null
      return { expiresAt: new Date(row.expires_at), user: toAuthUser(row.users) }
    },

    async deleteSessionByTokenHash(tokenHash) {
      const { error } = await supabase.from('sessions').delete().eq('token_hash', tokenHash)
      check('deleteSessionByTokenHash', error)
    },

    async deleteExpiredSessions(userId, now) {
      const { error } = await supabase
        .from('sessions')
        .delete()
        .eq('user_id', userId)
        .lte('expires_at', now.toISOString())
      check('deleteExpiredSessions', error)
    },

    async replaceResetToken({ userId, tokenHash, expiresAt }) {
      const removed = await supabase.from('password_reset_tokens').delete().eq('user_id', userId)
      check('replaceResetToken.delete', removed.error)
      const inserted = await supabase.from('password_reset_tokens').insert({
        user_id: userId,
        token_hash: tokenHash,
        expires_at: expiresAt.toISOString(),
      })
      check('replaceResetToken.insert', inserted.error)
    },

    async findResetTokenByHash(tokenHash) {
      const { data, error } = await supabase
        .from('password_reset_tokens')
        .select('id, user_id, expires_at, used_at')
        .eq('token_hash', tokenHash)
        .maybeSingle()
      check('findResetTokenByHash', error)
      if (!data) return null
      const row = z
        .object({
          id: z.string(),
          user_id: z.string(),
          expires_at: z.string(),
          used_at: z.string().nullable(),
        })
        .parse(data)
      return {
        id: row.id,
        userId: row.user_id,
        expiresAt: new Date(row.expires_at),
        usedAt: row.used_at ? new Date(row.used_at) : null,
      }
    },

    async resetPassword({ tokenId, passwordHash, now }) {
      const { data, error } = await supabase.rpc('auth_reset_password', {
        p_token_id: tokenId,
        p_password_hash: passwordHash,
        p_now: now.toISOString(),
      })
      check('resetPassword', error)
      return z.boolean().parse(data)
    },

    async setPasswordAndRevokeSessions(userId, passwordHash) {
      const updated = await supabase
        .from('auth_identities')
        .update({ password_hash: passwordHash })
        .eq('user_id', userId)
        .eq('provider', 'local')
      check('setPassword', updated.error)
      const removed = await supabase.from('sessions').delete().eq('user_id', userId)
      check('revokeSessions', removed.error)
    },

    async countAttempts(kind, key, since) {
      const { data, count, error } = await supabase
        .from('auth_attempts')
        .select('created_at', { count: 'exact' })
        .eq('kind', kind)
        .eq('key', key)
        .gte('created_at', since.toISOString())
        .order('created_at', { ascending: true })
        .limit(1)
      check('countAttempts', error)
      const rows = z.array(z.object({ created_at: z.string() })).parse(data ?? [])
      return {
        count: count ?? rows.length,
        oldest: rows[0] ? new Date(rows[0].created_at) : null,
      }
    },

    async addAttempt(kind, key, at) {
      const { error } = await supabase
        .from('auth_attempts')
        .insert({ kind, key, created_at: at.toISOString() })
      check('addAttempt', error)
    },

    async clearAttempts(kind, key) {
      const { error } = await supabase.from('auth_attempts').delete().eq('kind', kind).eq('key', key)
      check('clearAttempts', error)
    },

    async pruneAttempts(kind, before) {
      const { error } = await supabase
        .from('auth_attempts')
        .delete()
        .eq('kind', kind)
        .lt('created_at', before.toISOString())
      check('pruneAttempts', error)
    },
  }
}
