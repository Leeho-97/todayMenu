import express, { Router, type CookieOptions, type Response } from 'express'
import type { z } from 'zod'
import {
  checkIdQuerySchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  resetPasswordRequestSchema,
  signupRequestSchema,
  toFieldErrors,
  withdrawRequestSchema,
  type CheckIdResponse,
  type MessageResponse,
  type UserResponse,
} from '../../shared/auth/schemas.js'
import { AuthError } from './errors.js'
import {
  clientIp,
  currentUser,
  readCookie,
  type createAuthMiddleware,
} from './middleware.js'
import type { AuthService, IssuedSession } from './service.js'

export interface AuthRouterOptions {
  service: AuthService
  middleware: ReturnType<typeof createAuthMiddleware>
  cookieName: string
  /** 운영(https)에서 true */
  secureCookie: boolean
}

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input ?? {})
  if (result.success) return result.data
  const fields = toFieldErrors(result.error)
  const message = result.error.issues[0]?.message ?? '입력값을 확인해 주세요.'
  throw new AuthError(400, 'VALIDATION_ERROR', message, { fields })
}

export function createAuthRouter(options: AuthRouterOptions): Router {
  const { service, middleware, cookieName, secureCookie } = options
  const router = Router()

  const cookieOptions: CookieOptions = {
    httpOnly: true,
    secure: secureCookie,
    sameSite: 'lax',
    path: '/',
  }
  const setSessionCookie = (res: Response, session: IssuedSession) =>
    res.cookie(cookieName, session.token, { ...cookieOptions, expires: session.expiresAt })
  const clearSessionCookie = (res: Response) => res.clearCookie(cookieName, cookieOptions)

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    next()
  })
  router.use(middleware.protectStateChange)
  router.use(express.json({ limit: '10kb' }))

  router.post('/signup', async (req, res) => {
    const input = parse(signupRequestSchema, req.body)
    const { user, session } = await service.signup(input, { ip: clientIp(req) })
    setSessionCookie(res, session)
    res.status(201).json({ user } satisfies UserResponse)
  })

  router.get('/check-id', async (req, res) => {
    const { loginId } = parse(checkIdQuerySchema, req.query)
    const available = await service.isLoginIdAvailable(loginId, { ip: clientIp(req) })
    res.json({ available } satisfies CheckIdResponse)
  })

  router.post('/login', async (req, res) => {
    const input = parse(loginRequestSchema, req.body)
    const { user, session } = await service.login(input, { ip: clientIp(req) })
    setSessionCookie(res, session)
    res.json({ user } satisfies UserResponse)
  })

  router.post('/logout', middleware.requireAuth, async (req, res) => {
    const token = readCookie(req.headers.cookie, cookieName)
    if (token) await service.logout(token)
    clearSessionCookie(res)
    res.json({ message: '로그아웃했습니다.' } satisfies MessageResponse)
  })

  router.get('/me', middleware.requireAuth, (req, res) => {
    res.json({ user: currentUser(req) } satisfies UserResponse)
  })

  router.post('/password/forgot', async (req, res) => {
    const { email } = parse(forgotPasswordRequestSchema, req.body)
    await service.requestPasswordReset(email)
    res.json({
      message: '입력한 이메일로 안내를 보냈습니다.',
    } satisfies MessageResponse)
  })

  router.post('/password/reset', async (req, res) => {
    const { token, password } = parse(resetPasswordRequestSchema, req.body)
    await service.resetPassword(token, password)
    clearSessionCookie(res)
    res.json({
      message: '비밀번호를 바꿨습니다. 새 비밀번호로 로그인해 주세요.',
    } satisfies MessageResponse)
  })

  router.post('/withdraw', middleware.requireAuth, async (req, res) => {
    const { password } = parse(withdrawRequestSchema, req.body)
    await service.withdraw(currentUser(req), password)
    clearSessionCookie(res)
    res.json({ message: '탈퇴 처리가 끝났습니다.' } satisfies MessageResponse)
  })

  return router
}
