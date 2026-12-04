// 테스트용 메모리 저장소. 001_auth.sql의 제약(UNIQUE, CASCADE)을 같은 규칙으로 흉내 낸다.
import { randomUUID } from 'node:crypto'
import {
  DuplicateError,
  type AttemptKind,
  type AuthRepository,
  type AuthUser,
} from './repository.js'

interface UserRow {
  id: string
  email: string
  role: string
  agreedAt: Date
}
interface IdentityRow {
  userId: string
  provider: string
  providerUserId: string
  passwordHash: string | null
}
interface SessionRow {
  userId: string
  tokenHash: string
  expiresAt: Date
}
interface ResetTokenRow {
  id: string
  userId: string
  tokenHash: string
  expiresAt: Date
  usedAt: Date | null
}
interface AttemptRow {
  kind: AttemptKind
  key: string
  createdAt: Date
}

export interface MemoryAuthRepository extends AuthRepository {
  /** 테스트에서 저장 내용을 직접 확인하기 위한 통로 */
  readonly tables: {
    users: UserRow[]
    identities: IdentityRow[]
    sessions: SessionRow[]
    resetTokens: ResetTokenRow[]
    attempts: AttemptRow[]
  }
}

export function createMemoryAuthRepository(): MemoryAuthRepository {
  const tables: MemoryAuthRepository['tables'] = {
    users: [],
    identities: [],
    sessions: [],
    resetTokens: [],
    attempts: [],
  }

  const toAuthUser = (user: UserRow): AuthUser => {
    const local = tables.identities.find(
      (identity) => identity.userId === user.id && identity.provider === 'local',
    )
    return {
      id: user.id,
      loginId: local?.providerUserId ?? null,
      email: user.email,
      role: user.role,
    }
  }
  const findLocal = (loginId: string) =>
    tables.identities.find(
      (identity) => identity.provider === 'local' && identity.providerUserId === loginId,
    )

  return {
    tables,

    async createLocalUser({ email, loginId, passwordHash, agreedAt }) {
      if (findLocal(loginId)) throw new DuplicateError('loginId')
      if (tables.users.some((user) => user.email === email)) throw new DuplicateError('email')
      const user: UserRow = { id: randomUUID(), email, role: 'user', agreedAt }
      tables.users.push(user)
      tables.identities.push({
        userId: user.id,
        provider: 'local',
        providerUserId: loginId,
        passwordHash,
      })
      return toAuthUser(user)
    },

    async isLoginIdTaken(loginId) {
      return findLocal(loginId) !== undefined
    },

    async findLocalIdentity(loginId) {
      const identity = findLocal(loginId)
      if (!identity || identity.passwordHash === null) return null
      const user = tables.users.find((row) => row.id === identity.userId)
      if (!user) return null
      return { user: toAuthUser(user), passwordHash: identity.passwordHash }
    },

    async findUserByEmail(email) {
      const user = tables.users.find((row) => row.email === email)
      return user ? toAuthUser(user) : null
    },

    async getLocalCredentials(userId) {
      const identity = tables.identities.find(
        (row) => row.userId === userId && row.provider === 'local',
      )
      if (!identity || identity.passwordHash === null) return null
      return { loginId: identity.providerUserId, passwordHash: identity.passwordHash }
    },

    async deleteUser(userId) {
      tables.users = tables.users.filter((row) => row.id !== userId)
      tables.identities = tables.identities.filter((row) => row.userId !== userId)
      tables.sessions = tables.sessions.filter((row) => row.userId !== userId)
      tables.resetTokens = tables.resetTokens.filter((row) => row.userId !== userId)
    },

    async createSession(input) {
      tables.sessions.push({ ...input })
    },

    async findSessionWithUser(tokenHash) {
      const session = tables.sessions.find((row) => row.tokenHash === tokenHash)
      if (!session) return null
      const user = tables.users.find((row) => row.id === session.userId)
      if (!user) return null
      return { expiresAt: session.expiresAt, user: toAuthUser(user) }
    },

    async deleteSessionByTokenHash(tokenHash) {
      tables.sessions = tables.sessions.filter((row) => row.tokenHash !== tokenHash)
    },

    async deleteExpiredSessions(userId, now) {
      tables.sessions = tables.sessions.filter(
        (row) => !(row.userId === userId && row.expiresAt <= now),
      )
    },

    async replaceResetToken({ userId, tokenHash, expiresAt }) {
      tables.resetTokens = tables.resetTokens.filter((row) => row.userId !== userId)
      tables.resetTokens.push({ id: randomUUID(), userId, tokenHash, expiresAt, usedAt: null })
    },

    async findResetTokenByHash(tokenHash) {
      const token = tables.resetTokens.find((row) => row.tokenHash === tokenHash)
      if (!token) return null
      return {
        id: token.id,
        userId: token.userId,
        expiresAt: token.expiresAt,
        usedAt: token.usedAt,
      }
    },

    async resetPassword({ tokenId, passwordHash, now }) {
      const token = tables.resetTokens.find((row) => row.id === tokenId)
      if (!token || token.usedAt !== null || token.expiresAt <= now) return false
      token.usedAt = now
      await this.setPasswordAndRevokeSessions(token.userId, passwordHash)
      return true
    },

    async setPasswordAndRevokeSessions(userId, passwordHash) {
      for (const identity of tables.identities) {
        if (identity.userId === userId && identity.provider === 'local') {
          identity.passwordHash = passwordHash
        }
      }
      tables.sessions = tables.sessions.filter((row) => row.userId !== userId)
    },

    async countAttempts(kind, key, since) {
      const matched = tables.attempts
        .filter((row) => row.kind === kind && row.key === key && row.createdAt >= since)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      return { count: matched.length, oldest: matched[0]?.createdAt ?? null }
    },

    async addAttempt(kind, key, at) {
      tables.attempts.push({ kind, key, createdAt: at })
    },

    async clearAttempts(kind, key) {
      tables.attempts = tables.attempts.filter((row) => !(row.kind === kind && row.key === key))
    },

    async pruneAttempts(kind, before) {
      tables.attempts = tables.attempts.filter(
        (row) => !(row.kind === kind && row.createdAt < before),
      )
    },
  }
}
