import type { ComponentProps, ReactNode } from 'react'
import { Link } from 'react-router'
import { authConfig } from '../../../../auth.config.js'
import '../auth.css'
import { cn } from '../lib/cn.ts'

/** 인증 화면 공통 틀. 이 안에서만 인증 스타일(.auth-scope)이 적용된다. */
export function AuthLayout({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="auth-scope flex min-h-svh w-full flex-1 flex-col items-center bg-background px-4 py-10 sm:justify-center sm:py-16">
      <div className={cn('w-full', wide ? 'max-w-2xl' : 'max-w-sm')}>
        <p className="mb-6 text-center">
          <Link
            to="/"
            className="rounded-sm text-base font-semibold tracking-tight outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {authConfig.serviceName}
          </Link>
        </p>
        {children}
      </div>
    </div>
  )
}

/** 본문 안의 글 링크 */
export function TextLink({ className, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        'rounded-sm font-medium underline underline-offset-4 outline-none hover:text-foreground/75 focus-visible:ring-[3px] focus-visible:ring-ring/50',
        className,
      )}
      {...props}
    />
  )
}

export function LoadingScreen() {
  return (
    <AuthLayout>
      <p role="status" className="text-center text-sm text-muted-foreground">
        로그인 상태를 확인하는 중입니다…
      </p>
    </AuthLayout>
  )
}
