import { createHash, randomBytes } from 'node:crypto'

/** 세션·재설정 토큰 원본. 32바이트 난수(base64url 43자). */
export function generateToken(): string {
  return randomBytes(32).toString('base64url')
}

/** DB에는 이 해시만 저장한다. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}
