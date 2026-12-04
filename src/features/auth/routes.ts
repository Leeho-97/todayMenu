import type { RouteObject } from 'react-router'
import { GuestRoute, ProtectedRoute } from './components/ProtectedRoute.tsx'
import { AccountPage } from './pages/AccountPage.tsx'
import { AppHomePage } from './pages/AppHomePage.tsx'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage.tsx'
import { PrivacyPage, TermsPage } from './pages/LegalPages.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { ResetPasswordPage } from './pages/ResetPasswordPage.tsx'
import { SignupPage } from './pages/SignupPage.tsx'

/** 인증 화면 라우트. 프로젝트의 라우터 정의에 펼쳐 넣는다. */
export const authRoutes: RouteObject[] = [
  {
    Component: GuestRoute,
    children: [
      { path: '/login', Component: LoginPage },
      { path: '/signup', Component: SignupPage },
    ],
  },
  { path: '/forgot-password', Component: ForgotPasswordPage },
  { path: '/reset-password', Component: ResetPasswordPage },
  { path: '/terms', Component: TermsPage },
  { path: '/privacy', Component: PrivacyPage },
  {
    Component: ProtectedRoute,
    children: [
      { path: '/account', Component: AccountPage },
      // 보호 화면 예시. 실제 서비스 화면으로 교체한다.
      { path: '/app', Component: AppHomePage },
    ],
  },
]
