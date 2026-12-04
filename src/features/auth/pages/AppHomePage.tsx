import { AuthLayout, TextLink } from '../components/AuthLayout.tsx'
import { Card, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx'
import { useAuth } from '../hooks/useAuth.ts'

/** 보호 화면 예시. 실제 서비스 화면으로 교체한다. */
export function AppHomePage() {
  const { user } = useAuth()
  return (
    <AuthLayout>
      <Card>
        <CardHeader className="mb-0">
          <CardTitle>{user?.loginId ?? user?.email} 님, 반갑습니다</CardTitle>
          <CardDescription>로그인한 회원만 볼 수 있는 화면입니다.</CardDescription>
        </CardHeader>
        <p className="mt-6 text-sm">
          <TextLink to="/account">내 계정</TextLink>
        </p>
      </Card>
    </AuthLayout>
  )
}
