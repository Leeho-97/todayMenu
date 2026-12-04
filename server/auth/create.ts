// 인증 구성 요소를 조립한다. 운영은 index.ts가, 테스트는 메모리 저장소로 직접 호출한다.
import { createAuthMiddleware, authErrorHandler } from './middleware.js'
import { createAuthRouter } from './router.js'
import { createAuthService, type AuthServiceDeps } from './service.js'

export interface CreateAuthOptions extends AuthServiceDeps {
  cookieName: string
}

export function createAuth(options: CreateAuthOptions) {
  const { cookieName, ...serviceDeps } = options
  const appOrigin = new URL(options.appUrl).origin
  const service = createAuthService({ ...serviceDeps, appUrl: appOrigin })
  const middleware = createAuthMiddleware({ service, cookieName, appOrigin })
  const router = createAuthRouter({
    service,
    middleware,
    cookieName,
    secureCookie: appOrigin.startsWith('https://'),
  })
  return {
    service,
    router,
    requireAuth: middleware.requireAuth,
    requireRole: middleware.requireRole,
    errorHandler: authErrorHandler,
  }
}
