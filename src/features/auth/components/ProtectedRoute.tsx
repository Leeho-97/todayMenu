import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router'
import { authConfig } from '../../../../auth.config.js'
import { useAuth } from '../hooks/useAuth.ts'
import { safeRedirectPath } from '../lib/redirect.ts'
import { AuthLayout, LoadingScreen } from './AuthLayout.tsx'
import { Alert } from './ui/alert.tsx'
import { Button } from './ui/button.tsx'

function AuthCheckFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <AuthLayout>
      <div className="grid gap-4">
        <Alert variant="error">
          로그인 상태를 확인하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.
        </Alert>
        <Button variant="outline" onClick={onRetry}>
          다시 시도
        </Button>
      </div>
    </AuthLayout>
  )
}

/**
 * 로그인해야 볼 수 있는 화면을 감싼다. 비로그인이면 /login으로 보내고,
 * 로그인 후 원래 경로로 돌아오도록 경로를 넘긴다.
 * 라우트의 Component로 쓰거나(<Outlet />), 화면을 children으로 감싼다.
 */
export function ProtectedRoute({ children }: { children?: ReactNode }) {
  const auth = useAuth()
  const location = useLocation()

  if (auth.isLoading) return <LoadingScreen />
  if (auth.error) return <AuthCheckFailed onRetry={() => void auth.refetch()} />
  if (!auth.user) {
    const from = location.pathname + location.search
    return <Navigate to={`/login?redirect=${encodeURIComponent(from)}`} replace />
  }
  return children ?? <Outlet />
}

/** 로그인·가입 화면용. 이미 로그인한 상태면 돌아갈 경로나 기본 화면으로 보낸다. */
export function GuestRoute({ children }: { children?: ReactNode }) {
  const auth = useAuth()
  const [searchParams] = useSearchParams()

  if (auth.isLoading) return <LoadingScreen />
  if (auth.user) {
    const target =
      safeRedirectPath(searchParams.get('redirect'), window.location.origin) ??
      authConfig.afterLoginPath
    return <Navigate to={target} replace />
  }
  return children ?? <Outlet />
}
