// 인증 규칙. HTTP와 DB 구현을 모른다.
import bcrypt from 'bcryptjs'
import type { AuthConfig } from '../../auth.config.js'
import type { LoginRequest, SignupRequest } from '../../shared/auth/schemas.js'
import { generateToken, hashToken } from './crypto.js'
import { AuthError, errors } from './errors.js'
import { buildResetMail, type Mailer } from './mail.js'
import { createRateLimiter } from './rateLimit.js'
import { DuplicateError, type AuthRepository, type AuthUser } from './repository.js'

export type AuthServiceConfig = Pick<
  AuthConfig,
  'serviceName' | 'sessionDays' | 'resetTokenMinutes' | 'bcryptCost' | 'rateLimits'
>

export interface AuthServiceDeps {
  repo: AuthRepository
  mailer: Mailer
  config: AuthServiceConfig
  /** 메일 링크에 쓰는 사이트 origin */
  appUrl: string
  now?: () => Date
  onBeforeDeleteUser?: (user: AuthUser) => Promise<void>
  /**
   * 재설정 요청의 최소 응답 시간(ms).
   * 가입된 이메일만 메일 발송으로 느려져 가입 여부가 드러나는 것을 줄인다.
   */
  forgotMinResponseMs?: number
  logError?: (message: string) => void
}

export interface IssuedSession {
  token: string
  expiresAt: Date
}

export interface RequestContext {
  ip: string
}

export type AuthService = ReturnType<typeof createAuthService>

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export function createAuthService(deps: AuthServiceDeps) {
  const { repo, mailer, config, appUrl } = deps
  const now = deps.now ?? (() => new Date())
  const logError = deps.logError ?? ((message: string) => console.error(message))
  const forgotMinResponseMs = deps.forgotMinResponseMs ?? 800
  const limiter = createRateLimiter(repo, now)
  const limits = config.rateLimits

  // 없는 ID로 로그인해도 같은 비용의 비교를 수행하기 위한 더미 해시.
  const dummyHash = bcrypt.hash(generateToken(), config.bcryptCost)

  async function issueSession(userId: string): Promise<IssuedSession> {
    const token = generateToken()
    const expiresAt = new Date(now().getTime() + config.sessionDays * 24 * 60 * 60 * 1000)
    await repo.createSession({ userId, tokenHash: hashToken(token), expiresAt })
    return { token, expiresAt }
  }

  return {
    /** 소셜 로그인 콜백 등에서 재사용하는 세션 발급 함수 */
    issueSession,

    async signup(
      input: SignupRequest,
      context: RequestContext,
    ): Promise<{ user: AuthUser; session: IssuedSession }> {
      await limiter.consume('signup_ip', context.ip, limits.signupPerIp)
      const passwordHash = await bcrypt.hash(input.password, config.bcryptCost)
      let user: AuthUser
      try {
        user = await repo.createLocalUser({
          email: input.email,
          loginId: input.loginId,
          passwordHash,
          agreedAt: now(),
        })
      } catch (error) {
        if (error instanceof DuplicateError) {
          if (error.field === 'loginId') {
            const message = '이미 사용 중인 아이디입니다. 다른 아이디를 입력해 주세요.'
            throw new AuthError(409, 'LOGIN_ID_TAKEN', message, { fields: { loginId: message } })
          }
          const message =
            '이미 가입된 이메일입니다. 다른 이메일을 쓰거나 비밀번호 재설정을 이용해 주세요.'
          throw new AuthError(409, 'EMAIL_TAKEN', message, { fields: { email: message } })
        }
        throw error
      }
      return { user, session: await issueSession(user.id) }
    },

    async isLoginIdAvailable(loginId: string, context: RequestContext): Promise<boolean> {
      await limiter.consume('check_id_ip', context.ip, limits.checkIdPerIp)
      return !(await repo.isLoginIdTaken(loginId))
    },

    async login(
      input: LoginRequest,
      context: RequestContext,
    ): Promise<{ user: AuthUser; session: IssuedSession }> {
      await limiter.check('login_fail_ip', context.ip, limits.loginFailPerIp)
      await limiter.check('login_fail_id', input.loginId, limits.loginFailPerId)

      const found = await repo.findLocalIdentity(input.loginId)
      const matched = await bcrypt.compare(input.password, found?.passwordHash ?? (await dummyHash))
      if (!found || !matched) {
        await limiter.hit('login_fail_ip', context.ip)
        await limiter.hit('login_fail_id', input.loginId)
        throw errors.invalidCredentials()
      }

      await limiter.clear('login_fail_id', input.loginId)
      await repo.deleteExpiredSessions(found.user.id, now())
      return { user: found.user, session: await issueSession(found.user.id) }
    },

    async logout(sessionToken: string): Promise<void> {
      await repo.deleteSessionByTokenHash(hashToken(sessionToken))
    },

    /** 유효한 세션이면 회원을, 아니면 null을 반환한다. */
    async authenticate(sessionToken: string): Promise<AuthUser | null> {
      if (sessionToken.length === 0 || sessionToken.length > 200) return null
      const tokenHash = hashToken(sessionToken)
      const session = await repo.findSessionWithUser(tokenHash)
      if (!session) return null
      if (session.expiresAt <= now()) {
        await repo.deleteSessionByTokenHash(tokenHash)
        return null
      }
      return session.user
    },

    /** 가입 여부와 무관하게 같은 결과로 끝난다. */
    async requestPasswordReset(email: string): Promise<void> {
      await limiter.consume('forgot_email', email, limits.forgotPerEmail)

      const work = (async () => {
        const user = await repo.findUserByEmail(email)
        if (!user || user.loginId === null) return
        const token = generateToken()
        await repo.replaceResetToken({
          userId: user.id,
          tokenHash: hashToken(token),
          expiresAt: new Date(now().getTime() + config.resetTokenMinutes * 60 * 1000),
        })
        await mailer.sendMail(
          buildResetMail({
            to: user.email,
            serviceName: config.serviceName,
            loginId: user.loginId,
            resetUrl: `${appUrl}/reset-password?token=${encodeURIComponent(token)}`,
            validMinutes: config.resetTokenMinutes,
          }),
        )
      })().catch((error: unknown) => {
        // 발송 실패도 응답은 같다. 토큰과 주소는 로그에 남기지 않는다.
        logError(
          `[auth] 재설정 메일 처리 실패: ${error instanceof Error ? error.message : 'unknown'}`,
        )
      })

      await Promise.all([work, sleep(forgotMinResponseMs)])
    },

    async resetPassword(token: string, newPassword: string): Promise<void> {
      const record = await repo.findResetTokenByHash(hashToken(token))
      if (!record) {
        throw new AuthError(
          400,
          'RESET_TOKEN_INVALID',
          '재설정 링크가 올바르지 않거나 새 링크가 발급되어 더 이상 쓸 수 없습니다. 재설정을 다시 요청해 주세요.',
        )
      }
      const usedError = () =>
        new AuthError(
          400,
          'RESET_TOKEN_USED',
          '이미 사용한 재설정 링크입니다. 비밀번호를 다시 바꾸려면 재설정을 새로 요청해 주세요.',
        )
      const expiredError = () =>
        new AuthError(
          400,
          'RESET_TOKEN_EXPIRED',
          '재설정 링크의 유효시간이 지났습니다. 재설정을 다시 요청해 주세요.',
        )
      if (record.usedAt !== null) throw usedError()
      if (record.expiresAt <= now()) throw expiredError()

      const passwordHash = await bcrypt.hash(newPassword, config.bcryptCost)
      const done = await repo.resetPassword({ tokenId: record.id, passwordHash, now: now() })
      // 해시를 만드는 사이 다른 요청이 먼저 토큰을 썼거나 만료된 경우
      if (!done) throw record.expiresAt <= now() ? expiredError() : usedError()

      const credentials = await repo.getLocalCredentials(record.userId)
      if (credentials) await limiter.clear('login_fail_id', credentials.loginId)
    },

    async withdraw(user: AuthUser, password: string): Promise<void> {
      const credentials = await repo.getLocalCredentials(user.id)
      if (!credentials) throw errors.forbidden()

      // 로그인된 세션으로 비밀번호를 무한히 대입하지 못하게 로그인 실패 한도를 함께 쓴다.
      await limiter.check('login_fail_id', credentials.loginId, limits.loginFailPerId)
      const matched = await bcrypt.compare(password, credentials.passwordHash)
      if (!matched) {
        await limiter.hit('login_fail_id', credentials.loginId)
        const message = '비밀번호가 올바르지 않습니다. 다시 입력해 주세요.'
        throw new AuthError(403, 'WRONG_PASSWORD', message, { fields: { password: message } })
      }

      await deps.onBeforeDeleteUser?.(user)
      await repo.deleteUser(user.id)
      await limiter.clear('login_fail_id', credentials.loginId)
    },
  }
}
