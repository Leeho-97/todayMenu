// 서비스별로 바꾸는 값 모음. 프론트와 백엔드가 함께 읽는다.
// 이 파일에서 server/ 코드를 import하지 않는다(프론트 번들에 섞인다).
import type { SupabaseClient } from '@supabase/supabase-js'

export interface RateLimitRule {
  /** 기간 안에 허용하는 횟수 */
  limit: number
  /** 기간(초) */
  windowSeconds: number
}

export interface BeforeDeleteUserContext {
  user: { id: string; loginId: string | null; email: string }
  /** service role 클라이언트. 서비스 테이블 정리에 쓴다. */
  supabase: SupabaseClient
}

export const authConfig = {
  /** 화면 제목과 메일에 쓰는 서비스명 */
  serviceName: '오늘의 메뉴',

  /** 로그인·가입 후 기본 이동 경로 */
  afterLoginPath: '/app',
  /** 로그아웃·탈퇴 후 이동 경로 */
  afterLogoutPath: '/login',

  sessionCookieName: 'session',
  /** 세션 유효기간(일) */
  sessionDays: 30,
  /** 비밀번호 재설정 링크 유효시간(분) */
  resetTokenMinutes: 30,
  bcryptCost: 12,

  rateLimits: {
    loginFailPerId: { limit: 5, windowSeconds: 15 * 60 },
    loginFailPerIp: { limit: 20, windowSeconds: 15 * 60 },
    signupPerIp: { limit: 10, windowSeconds: 60 * 60 },
    forgotPerEmail: { limit: 3, windowSeconds: 60 * 60 },
    checkIdPerIp: { limit: 30, windowSeconds: 60 },
  } satisfies Record<string, RateLimitRule>,

  /**
   * 회원 삭제 직전에 호출된다. 서비스 데이터 정리가 필요하면 여기서 한다.
   * 오류를 던지면 탈퇴가 중단되고 회원은 삭제되지 않는다.
   */
  async onBeforeDeleteUser(context: BeforeDeleteUserContext): Promise<void> {
    void context // 예: await context.supabase.from('orders').delete().eq('user_id', context.user.id)
  },
}

export type AuthConfig = typeof authConfig
