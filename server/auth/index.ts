// 인증 모듈의 공개 창구. 다른 API는 여기서 requireAuth, requireRole만 가져다 쓴다.
// import 시점에 환경변수를 검증한다. 값이 없으면 EnvError를 던진다.
import { createClient } from '@supabase/supabase-js'
import { authConfig } from '../../auth.config.js'
import { createAuth } from './create.js'
import { loadEnv } from './env.js'
import { createMailer } from './mail.js'
import { createSupabaseAuthRepository } from './repository.supabase.js'

const env = loadEnv()

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const auth = createAuth({
  repo: createSupabaseAuthRepository(supabase),
  mailer: createMailer(env),
  config: authConfig,
  appUrl: env.APP_URL,
  cookieName: authConfig.sessionCookieName,
  onBeforeDeleteUser: (user) => authConfig.onBeforeDeleteUser({ user, supabase }),
})

/** `/api/auth`에 연결하는 라우터 */
export const authRouter = auth.router
/** 세션 확인 후 req.user 주입. 없으면 401 */
export const requireAuth = auth.requireAuth
/** requireAuth 뒤에 사용. 예: requireRole('admin') */
export const requireRole = auth.requireRole
/** 공통 오류 형식으로 응답하는 오류 처리기. 앱의 마지막에 등록한다. */
export const authErrorHandler = auth.errorHandler
/** 소셜 로그인 콜백 등에서 세션을 발급할 때 쓴다. */
export const issueSession = auth.service.issueSession

export type { AuthUser } from '../../shared/auth/schemas.js'
