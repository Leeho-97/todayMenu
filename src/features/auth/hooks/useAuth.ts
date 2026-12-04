import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { authConfig } from '../../../../auth.config.js'
import type { AuthUser } from '../../../../shared/auth/schemas.js'
import { authApi } from '../api/authApi.ts'

/** 인증 상태의 기준이 되는 쿼리 키 */
export const meQueryKey = ['auth', 'me'] as const

/** 로그아웃·탈퇴 후에는 페이지를 새로 불러 메모리에 남은 이전 회원의 데이터를 모두 버린다. */
function leaveToLoggedOutPage(): void {
  window.location.assign(authConfig.afterLogoutPath)
}

/**
 * 인증 상태와 동작. 상태는 `me` 쿼리 하나가 기준이다.
 * - user: 로그인한 회원, 비로그인 또는 확인 전이면 null
 * - isLoading: 로그인 여부를 아직 확인하는 중
 */
export function useAuth() {
  const queryClient = useQueryClient()

  const meQuery = useQuery({
    queryKey: meQueryKey,
    queryFn: authApi.me,
    staleTime: 60_000,
    retry: false,
  })

  const setUser = (user: AuthUser) => queryClient.setQueryData(meQueryKey, user)

  const login = useMutation({ mutationFn: authApi.login, onSuccess: setUser })
  const signup = useMutation({ mutationFn: authApi.signup, onSuccess: setUser })
  const logout = useMutation({ mutationFn: authApi.logout, onSuccess: leaveToLoggedOutPage })
  const withdraw = useMutation({ mutationFn: authApi.withdraw, onSuccess: leaveToLoggedOutPage })

  const user = meQuery.data ?? null

  return {
    user,
    isAuthenticated: user !== null,
    isLoading: meQuery.isPending,
    /** 로그인 여부 확인 자체가 실패한 경우(네트워크·서버 오류) */
    error: meQuery.error,
    refetch: meQuery.refetch,
    login,
    signup,
    logout,
    withdraw,
  }
}
