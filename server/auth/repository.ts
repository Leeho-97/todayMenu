// 저장소 계층 인터페이스. 운영은 Supabase, 테스트는 메모리 구현체를 쓴다.
import type { AuthUser } from '../../shared/auth/schemas.js'

export type { AuthUser }

export type AttemptKind =
  | 'login_fail_id'
  | 'login_fail_ip'
  | 'signup_ip'
  | 'forgot_email'
  | 'check_id_ip'

export class DuplicateError extends Error {
  readonly field: 'loginId' | 'email'
  constructor(field: 'loginId' | 'email') {
    super(`duplicate ${field}`)
    this.name = 'DuplicateError'
    this.field = field
  }
}

export interface LocalCredentials {
  loginId: string
  passwordHash: string
}

export interface SessionWithUser {
  expiresAt: Date
  user: AuthUser
}

export interface ResetTokenRecord {
  id: string
  userId: string
  expiresAt: Date
  usedAt: Date | null
}

export interface AuthRepository {
  /** users와 auth_identities를 원자적으로 만든다. 중복이면 DuplicateError. */
  createLocalUser(input: {
    email: string
    loginId: string
    passwordHash: string
    agreedAt: Date
  }): Promise<AuthUser>
  isLoginIdTaken(loginId: string): Promise<boolean>
  findLocalIdentity(loginId: string): Promise<{ user: AuthUser; passwordHash: string } | null>
  findUserByEmail(email: string): Promise<AuthUser | null>
  getLocalCredentials(userId: string): Promise<LocalCredentials | null>
  /** 연결된 로그인 수단, 세션, 재설정 토큰까지 함께 삭제한다. */
  deleteUser(userId: string): Promise<void>

  createSession(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<void>
  findSessionWithUser(tokenHash: string): Promise<SessionWithUser | null>
  deleteSessionByTokenHash(tokenHash: string): Promise<void>
  deleteExpiredSessions(userId: string, now: Date): Promise<void>

  /** 해당 회원의 이전 토큰을 모두 지우고 새 토큰을 저장한다. */
  replaceResetToken(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<void>
  findResetTokenByHash(tokenHash: string): Promise<ResetTokenRecord | null>
  /**
   * 토큰 사용 처리 + 비밀번호 교체 + 모든 세션 폐기를 원자적으로 한다.
   * 토큰이 이미 쓰였거나 만료됐으면 아무것도 바꾸지 않고 false.
   */
  resetPassword(input: { tokenId: string; passwordHash: string; now: Date }): Promise<boolean>
  /** 운영자 수동 초기화용: 비밀번호 교체 + 모든 세션 폐기 */
  setPasswordAndRevokeSessions(userId: string, passwordHash: string): Promise<void>

  countAttempts(
    kind: AttemptKind,
    key: string,
    since: Date,
  ): Promise<{ count: number; oldest: Date | null }>
  addAttempt(kind: AttemptKind, key: string, at: Date): Promise<void>
  clearAttempts(kind: AttemptKind, key: string): Promise<void>
  /** 해당 종류의 기록 중 before보다 오래된 것을 지운다. */
  pruneAttempts(kind: AttemptKind, before: Date): Promise<void>
}
