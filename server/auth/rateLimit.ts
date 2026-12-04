// DB 테이블(auth_attempts) 기반 요청 횟수 제한. 서버리스에서는 메모리 변수가 유지되지 않는다.
import type { RateLimitRule } from '../../auth.config.js'
import { errors } from './errors.js'
import type { AttemptKind, AuthRepository } from './repository.js'

export interface RateLimiter {
  /** 한도를 넘었으면 429 오류를 던진다. 기록은 남기지 않는다. */
  check(kind: AttemptKind, key: string, rule: RateLimitRule): Promise<void>
  /** 기록 1건을 남긴다. */
  hit(kind: AttemptKind, key: string): Promise<void>
  /** check 후 hit. 요청 자체를 세는 제한에 쓴다. */
  consume(kind: AttemptKind, key: string, rule: RateLimitRule): Promise<void>
  clear(kind: AttemptKind, key: string): Promise<void>
}

export function createRateLimiter(repo: AuthRepository, now: () => Date): RateLimiter {
  const limiter: RateLimiter = {
    async check(kind, key, rule) {
      const current = now()
      const windowMs = rule.windowSeconds * 1000
      const since = new Date(current.getTime() - windowMs)
      // 오래된 기록은 조회할 때 함께 지운다(예약 작업 없음).
      await repo.pruneAttempts(kind, since)
      const { count, oldest } = await repo.countAttempts(kind, key, since)
      if (count >= rule.limit) {
        const base = oldest ?? current
        throw errors.rateLimited(new Date(base.getTime() + windowMs))
      }
    },
    async hit(kind, key) {
      await repo.addAttempt(kind, key, now())
    },
    async consume(kind, key, rule) {
      await limiter.check(kind, key, rule)
      await limiter.hit(kind, key)
    },
    async clear(kind, key) {
      await repo.clearAttempts(kind, key)
    },
  }
  return limiter
}
