import { useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { loginRequestSchema } from '../../../../shared/auth/schemas.js'
import { AuthLayout, TextLink } from '../components/AuthLayout.tsx'
import { FormField } from '../components/FormField.tsx'
import { Alert } from '../components/ui/alert.tsx'
import { Button } from '../components/ui/button.tsx'
import { Card, CardHeader, CardTitle } from '../components/ui/card.tsx'
import { useAuth } from '../hooks/useAuth.ts'
import { focusFirstInvalid, parseForm, toSubmitError, type FieldErrors } from '../lib/form.ts'

const FIELDS = ['loginId', 'password'] as const

export function LoginPage() {
  const { login } = useAuth()
  const [searchParams] = useSearchParams()
  const formRef = useRef<HTMLFormElement>(null)
  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)

  // 로그인에 성공하면 me 쿼리가 갱신되고, GuestRoute가 원래 가려던 화면으로 보낸다.
  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    const parsed = parseForm(loginRequestSchema, { loginId, password })
    if (!parsed.ok) {
      setErrors(parsed.errors)
      focusFirstInvalid(formRef.current)
      return
    }
    setErrors({})
    try {
      await login.mutateAsync(parsed.data)
    } catch (error) {
      const submitError = toSubmitError(error, FIELDS)
      setErrors(submitError.fields)
      setFormError(submitError.message)
      if (Object.keys(submitError.fields).length > 0) focusFirstInvalid(formRef.current)
    }
  }

  const redirect = searchParams.get('redirect')

  return (
    <AuthLayout>
      <Card>
        <CardHeader>
          <CardTitle>로그인</CardTitle>
        </CardHeader>
        <form ref={formRef} onSubmit={handleSubmit} noValidate className="grid gap-5">
          {searchParams.get('reset') === 'done' && !formError && (
            <Alert variant="success">비밀번호를 바꿨습니다. 새 비밀번호로 로그인해 주세요.</Alert>
          )}
          {formError && <Alert variant="error">{formError}</Alert>}
          <FormField
            id="login-id"
            label="아이디"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            value={loginId}
            onChange={(event) => setLoginId(event.target.value)}
            error={errors.loginId}
          />
          <FormField
            id="login-password"
            label="비밀번호"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={errors.password}
          />
          <Button type="submit" disabled={login.isPending}>
            {login.isPending ? '로그인하는 중…' : '로그인'}
          </Button>
        </form>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
          <TextLink
            to={{
              pathname: '/signup',
              search: redirect ? `?redirect=${encodeURIComponent(redirect)}` : '',
            }}
          >
            회원가입
          </TextLink>
          <TextLink to="/forgot-password">아이디·비밀번호를 잊으셨나요?</TextLink>
        </div>
      </Card>
    </AuthLayout>
  )
}
