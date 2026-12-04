import type { ErrorCode } from '../../shared/auth/schemas.js'

/** API 응답으로 그대로 나가는 오류. message는 사용자에게 보여 줄 문장이다. */
export class AuthError extends Error {
  readonly status: number
  readonly code: ErrorCode
  readonly fields?: Record<string, string>
  readonly retryAt?: Date

  constructor(
    status: number,
    code: ErrorCode,
    message: string,
    extra: { fields?: Record<string, string>; retryAt?: Date } = {},
  ) {
    super(message)
    this.name = 'AuthError'
    this.status = status
    this.code = code
    this.fields = extra.fields
    this.retryAt = extra.retryAt
  }
}

export const errors = {
  invalidCredentials: () =>
    new AuthError(401, 'INVALID_CREDENTIALS', '아이디 또는 비밀번호가 올바르지 않습니다.'),
  unauthenticated: () =>
    new AuthError(401, 'UNAUTHENTICATED', '로그인이 필요합니다. 다시 로그인해 주세요.'),
  forbidden: () => new AuthError(403, 'FORBIDDEN', '이 기능을 사용할 권한이 없습니다.'),
  rateLimited: (retryAt: Date) =>
    new AuthError(429, 'RATE_LIMITED', '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.', {
      retryAt,
    }),
}
