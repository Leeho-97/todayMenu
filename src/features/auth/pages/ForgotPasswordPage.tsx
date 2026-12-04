import { useMutation } from '@tanstack/react-query'
import { useRef, useState, type FormEvent } from 'react'
import { forgotPasswordRequestSchema } from '../../../../shared/auth/schemas.js'
import { authApi } from '../api/authApi.ts'
import { AuthLayout, TextLink } from '../components/AuthLayout.tsx'
import { FormField } from '../components/FormField.tsx'
import { Alert } from '../components/ui/alert.tsx'
import { Button } from '../components/ui/button.tsx'
import { Card, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx'
import { focusFirstInvalid, parseForm, toSubmitError, type FieldErrors } from '../lib/form.ts'

export function ForgotPasswordPage() {
  const forgot = useMutation({ mutationFn: authApi.forgotPassword })
  const formRef = useRef<HTMLFormElement>(null)
  const [email, setEmail] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    const parsed = parseForm(forgotPasswordRequestSchema, { email })
    if (!parsed.ok) {
      setErrors(parsed.errors)
      focusFirstInvalid(formRef.current)
      return
    }
    setErrors({})
    try {
      await forgot.mutateAsync(parsed.data)
      setSentTo(parsed.data.email)
    } catch (error) {
      const submitError = toSubmitError(error, ['email'])
      setErrors(submitError.fields)
      setFormError(submitError.message)
      if (Object.keys(submitError.fields).length > 0) focusFirstInvalid(formRef.current)
    }
  }

  return (
    <AuthLayout>
      <Card>
        <CardHeader>
          <CardTitle>아이디·비밀번호 찾기</CardTitle>
          {!sentTo && (
            <CardDescription>
              가입할 때 쓴 이메일을 입력하면 아이디와 비밀번호 재설정 링크를 보내 드립니다.
            </CardDescription>
          )}
        </CardHeader>
        {sentTo ? (
          <div className="grid gap-4">
            <Alert variant="success">
              <p className="font-medium">입력한 이메일로 안내를 보냈습니다.</p>
              <p className="mt-1 break-all">{sentTo}</p>
            </Alert>
            <p className="text-sm text-muted-foreground">
              몇 분이 지나도 메일이 없으면 스팸함을 확인해 주세요. 가입하지 않은 이메일로는 메일이
              가지 않습니다.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSentTo(null)
                setEmail('')
              }}
            >
              다른 이메일로 다시 요청
            </Button>
          </div>
        ) : (
          <form ref={formRef} onSubmit={handleSubmit} noValidate className="grid gap-5">
            {formError && <Alert variant="error">{formError}</Alert>}
            <FormField
              id="forgot-email"
              label="이메일"
              name="email"
              type="email"
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              error={errors.email}
            />
            <Button type="submit" disabled={forgot.isPending}>
              {forgot.isPending ? '보내는 중…' : '안내 메일 받기'}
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
