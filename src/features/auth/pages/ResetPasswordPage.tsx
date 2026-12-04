import { useMutation } from '@tanstack/react-query'
import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { resetPasswordFormSchema } from '../../../../shared/auth/schemas.js'
import { authApi } from '../api/authApi.ts'
import { ApiError } from '../api/client.ts'
import { AuthLayout, TextLink } from '../components/AuthLayout.tsx'
import { FormField } from '../components/FormField.tsx'
import { Alert } from '../components/ui/alert.tsx'
import { Button } from '../components/ui/button.tsx'
import { Card, CardHeader, CardTitle } from '../components/ui/card.tsx'
import { focusFirstInvalid, parseForm, toSubmitError, type FieldErrors } from '../lib/form.ts'

const TOKEN_ERROR_CODES = ['RESET_TOKEN_INVALID', 'RESET_TOKEN_EXPIRED', 'RESET_TOKEN_USED']
const NO_TOKEN_MESSAGE =
  '재설정 링크가 올바르지 않습니다. 메일의 링크를 다시 열거나 재설정을 새로 요청해 주세요.'

export function ResetPasswordPage() {
  const reset = useMutation({ mutationFn: authApi.resetPassword })
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') ?? ''
  const formRef = useRef<HTMLFormElement>(null)
  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  // 링크를 더 쓸 수 없는 상태(만료, 사용됨, 잘못됨)
  const [linkError, setLinkError] = useState<string | null>(token ? null : NO_TOKEN_MESSAGE)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    const parsed = parseForm(resetPasswordFormSchema, { password, passwordConfirm })
    if (!parsed.ok) {
      setErrors(parsed.errors)
      focusFirstInvalid(formRef.current)
      return
    }
    setErrors({})
    try {
      await reset.mutateAsync({ token, password: parsed.data.password })
      navigate('/login?reset=done', { replace: true })
    } catch (error) {
      if (error instanceof ApiError && TOKEN_ERROR_CODES.includes(error.code)) {
        setLinkError(error.message)
        return
      }
      const submitError = toSubmitError(error, ['password'])
      setErrors(submitError.fields)
      // token 필드 오류는 화면에 입력란이 없으므로 링크 문제로 안내한다.
      if (error instanceof ApiError && error.fields.token) setLinkError(NO_TOKEN_MESSAGE)
      else setFormError(submitError.message)
      if (Object.keys(submitError.fields).length > 0) focusFirstInvalid(formRef.current)
    }
  }

  return (
    <AuthLayout>
      <Card>
        <CardHeader>
          <CardTitle>새 비밀번호 설정</CardTitle>
        </CardHeader>
        {linkError ? (
          <div className="grid gap-4">
            <Alert variant="error">{linkError}</Alert>
            <Button asChild>
              <Link to="/forgot-password">재설정 다시 요청하기</Link>
            </Button>
          </div>
        ) : (
          <form ref={formRef} onSubmit={handleSubmit} noValidate className="grid gap-5">
            {formError && <Alert variant="error">{formError}</Alert>}
            <FormField
              id="reset-password"
              label="새 비밀번호"
              name="new-password"
              type="password"
              autoComplete="new-password"
              autoFocus
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              hint="8자 이상"
              error={errors.password}
            />
            <FormField
              id="reset-password-confirm"
              label="새 비밀번호 확인"
              name="new-password-confirm"
              type="password"
              autoComplete="new-password"
              value={passwordConfirm}
              onChange={(event) => setPasswordConfirm(event.target.value)}
              error={errors.passwordConfirm}
            />
            <Button type="submit" disabled={reset.isPending}>
              {reset.isPending ? '바꾸는 중…' : '비밀번호 바꾸기'}
            </Button>
          </form>
        )}
        <p className="mt-6 text-sm">
          <TextLink to="/login">로그인으로 돌아가기</TextLink>
        </p>
      </Card>
    </AuthLayout>
  )
}
