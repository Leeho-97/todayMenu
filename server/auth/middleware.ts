import type { ErrorRequestHandler, Request, RequestHandler } from 'express'
import type { AuthUser, ErrorResponse } from '../../shared/auth/schemas.js'
import { AuthError, errors } from './errors.js'
import type { AuthService } from './service.js'

declare module 'express-serve-static-core' {
  interface Request {
    /** requireAuth를 통과한 요청에만 있다. */
    user?: AuthUser
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index === -1) continue
    if (part.slice(0, index).trim() !== name) continue
    try {
      return decodeURIComponent(part.slice(index + 1).trim())
    } catch {
      return null
    }
  }
  return null
}

/** Vercel이 넣어 주는 x-forwarded-for의 첫 값. 없으면 소켓 주소. */
export function clientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for']
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim()
  return (first || req.socket.remoteAddress || 'unknown').slice(0, 64)
}

/** requireAuth 뒤의 핸들러에서 회원을 꺼낸다. */
export function currentUser(req: Request): AuthUser {
  if (!req.user) throw errors.unauthenticated()
  return req.user
}

export interface AuthMiddlewareOptions {
  service: AuthService
  cookieName: string
  /** 허용하는 Origin (APP_URL의 origin) */
  appOrigin: string
}

export function createAuthMiddleware({ service, cookieName, appOrigin }: AuthMiddlewareOptions) {
  /**
   * 상태를 바꾸는 요청(GET·HEAD·OPTIONS 외)의 CSRF 방어.
   * JSON 본문만 받고, Origin이 APP_URL과 같아야 한다.
   */
  const protectStateChange: RequestHandler = (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) return next()
    if (!req.is('application/json')) {
      return next(
        new AuthError(
          415,
          'UNSUPPORTED_MEDIA_TYPE',
          '요청 형식이 올바르지 않습니다. Content-Type은 application/json이어야 합니다.',
        ),
      )
    }
    if (req.headers.origin !== appOrigin) {
      return next(new AuthError(403, 'BAD_ORIGIN', '허용되지 않은 출처의 요청입니다.'))
    }
    next()
  }

  /** 세션을 확인해 req.user를 넣는다. 없으면 401. 상태 변경 요청은 Origin도 확인한다. */
  const requireAuth: RequestHandler = (req, res, next) => {
    protectStateChange(req, res, (error?: unknown) => {
      if (error) return next(error)
      const token = readCookie(req.headers.cookie, cookieName)
      if (!token) return next(errors.unauthenticated())
      service
        .authenticate(token)
        .then((user) => {
          if (!user) return next(errors.unauthenticated())
          req.user = user
          next()
        })
        .catch(next)
    })
  }

  /** requireAuth 뒤에 쓴다. 역할이 다르면 403. */
  const requireRole =
    (...roles: string[]): RequestHandler =>
    (req, _res, next) => {
      if (!req.user) return next(errors.unauthenticated())
      if (!roles.includes(req.user.role)) return next(errors.forbidden())
      next()
    }

  return { protectStateChange, requireAuth, requireRole }
}

function isBodyParserError(error: unknown): error is { type: string; status: number } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'type' in error &&
    typeof error.type === 'string' &&
    'status' in error &&
    typeof error.status === 'number'
  )
}

/** 공통 오류 형식 { error: { code, message } }으로 응답한다. 앱의 마지막 미들웨어로 등록한다. */
export const authErrorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error)

  let status = 500
  let body: ErrorResponse = {
    error: {
      code: 'INTERNAL_ERROR',
      message: '일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
    },
  }

  if (error instanceof AuthError) {
    status = error.status
    body = {
      error: {
        code: error.code,
        message: error.message,
        ...(error.fields ? { fields: error.fields } : {}),
        ...(error.retryAt ? { retryAt: error.retryAt.toISOString() } : {}),
      },
    }
    if (error.retryAt) {
      const seconds = Math.max(1, Math.ceil((error.retryAt.getTime() - Date.now()) / 1000))
      res.setHeader('Retry-After', String(seconds))
    }
  } else if (isBodyParserError(error) && error.status >= 400 && error.status < 500) {
    status = error.status
    body = {
      error: {
        code: 'BAD_REQUEST',
        message:
          error.type === 'entity.too.large'
            ? '요청 본문이 너무 큽니다.'
            : '요청 본문을 읽을 수 없습니다. 올바른 JSON인지 확인해 주세요.',
      },
    }
  } else {
    // 요청 본문(비밀번호, 토큰)은 남기지 않는다.
    console.error('[auth] 처리 중 오류:', error instanceof Error ? error.message : error)
  }

  res.status(status).json(body)
}
