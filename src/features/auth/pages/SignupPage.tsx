import { useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { loginIdSchema, signupFormSchema } from '../../../../shared/auth/schemas.js'
import { authApi } from '../api/authApi.ts'
import { AuthLayout, TextLink } from '../components/AuthLayout.tsx'
import { FormField } from '../components/FormField.tsx'
import { Alert } from '../components/ui/alert.tsx'
import { Button } from '../components/ui/button.tsx'
import { Card, CardHeader, CardTitle } from '../components/ui/card.tsx'
import { Checkbox } from '../components/ui/checkbox.tsx'
import { useAuth } from '../hooks/useAuth.ts'
import { focusFirstInvalid, parseForm, toSubmitError, type FieldErrors } from '../lib/form.ts'

const FIELDS = ['loginId', 'password', 'passwordConfirm', 'email', 'agreeTerms', 'agreePrivacy'] as const

type IdCheck =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'available'; loginId: string }

interface AgreementProps {
  id: string
  checked: boolean
  onChange: (checked: boolean) => void
  error?: string
  linkTo: string
  linkLabel: string
}

function Agreement({ id, checked, onChange, error, linkTo, linkLabel }: AgreementProps) {
  const errorId = error ? `${id}-error` : undefined
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center gap-2.5 text-sm">
        <Checkbox
          id={id}
          checked={checked}
          onCheckedChange={(value) => onChange(value === true)}
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
        />
        <label htmlFor={id} className="flex-1">
          (필수) {linkLabel}에 동의합니다
        </label>
        <TextLink
          to={linkTo}
          target="_blank"
          rel="noopener"
          aria-label={`${linkLabel} 내용 보기 (새 창)`}
          className="shrink-0 font-normal text-muted-foreground"
        >
          내용 보기
        </TextLink>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

export function SignupPage() {
  const { signup } = useAuth()
  const [searchParams] = useSearchParams()
  const formRef = useRef<HTMLFormElement>(null)
  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [email, setEmail] = useState('')
  const [agreeTerms, setAgreeTerms] = useState(false)
  const [agreePrivacy, setAgreePrivacy] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [idCheck, setIdCheck] = useState<IdCheck>({ state: 'idle' })

  function changeLoginId(value: string) {
    setLoginId(value)
    setIdCheck({ state: 'idle' })
  }

  async function handleCheckId() {
    const parsed = loginIdSchema.safeParse(loginId)
    if (!parsed.success) {
      setErrors((current) => ({ ...current, loginId: parsed.error.issues[0]?.message ?? '' }))
      return
    }
    setErrors((current) => ({ ...current, loginId: '' }))
    setIdCheck({ state: 'checking' })
    try {
      const available = await authApi.checkLoginId(parsed.data)
      if (available) {
        setIdCheck({ state: 'available', loginId: parsed.data })
      } else {
        setIdCheck({ state: 'idle' })
        setErrors((current) => ({
          ...current,
          loginId: '이미 사용 중인 아이디입니다. 다른 아이디를 입력해 주세요.',
        }))
      }
    } catch (error) {
      setIdCheck({ state: 'idle' })
      const submitError = toSubmitError(error, ['loginId'])
      setErrors((current) => ({
        ...current,
        loginId: submitError.fields.loginId ?? submitError.message ?? '',
      }))
    }
  }

  // 가입에 성공하면 me 쿼리가 갱신되고, GuestRoute가 기본 화면으로 보낸다.
  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    const parsed = parseForm(signupFormSchema, {
      loginId,
      password,
      passwordConfirm,
      email,
      agreeTerms,
      agreePrivacy,
    })
    if (!parsed.ok) {
      setErrors(parsed.errors)
      focusFirstInvalid(formRef.current)
      return
    }
    setErrors({})
    try {
      await signup.mutateAsync({
        loginId: parsed.data.loginId,
        password: parsed.data.password,
        email: parsed.data.email,
        agreeTerms: parsed.data.agreeTerms,
        agreePrivacy: parsed.data.agreePrivacy,
      })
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
          <CardTitle>회원가입</CardTitle>
        </CardHeader>
        <form ref={formRef} onSubmit={handleSubmit} noValidate className="grid gap-5">
          {formError && <Alert variant="error">{formError}</Alert>}
          <FormField
            id="signup-id"
            label="아이디"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            maxLength={20}
            value={loginId}
            onChange={(event) => changeLoginId(event.target.value)}
            hint="영문 소문자로 시작, 영문 소문자·숫자·밑줄(_) 4~20자"
            error={errors.loginId || undefined}
            action={
              <Button
                type="button"
                variant="outline"
                onClick={handleCheckId}
                disabled={idCheck.state === 'checking'}
              >
                {idCheck.state === 'checking' ? '확인 중…' : '중복 확인'}
              </Button>
            }
            status={
              idCheck.state === 'available' ? (
                <p role="status" className="text-sm text-success">
                  사용할 수 있는 아이디입니다.
                </p>
              ) : null
            }
          />
          <FormField
            id="signup-password"
            label="비밀번호"
            name="new-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            hint="8자 이상"
            error={errors.password}
          />
          <FormField
            id="signup-password-confirm"
            label="비밀번호 확인"
            name="new-password-confirm"
            type="password"
            autoComplete="new-password"
            value={passwordConfirm}
            onChange={(event) => setPasswordConfirm(event.target.value)}
            error={errors.passwordConfirm}
          />
          <FormField
            id="signup-email"
            label="이메일"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            hint="아이디나 비밀번호를 잊었을 때 안내를 받을 주소입니다."
            error={errors.email}
          />
          <div className="grid gap-3">
            <Agreement
              id="signup-agree-terms"
              checked={agreeTerms}
              onChange={setAgreeTerms}
              error={errors.agreeTerms}
              linkTo="/terms"
              linkLabel="이용약관"
            />
            <Agreement
              id="signup-agree-privacy"
              checked={agreePrivacy}
              onChange={setAgreePrivacy}
              error={errors.agreePrivacy}
              linkTo="/privacy"
              linkLabel="개인정보 처리방침"
            />
          </div>
          <Button type="submit" disabled={signup.isPending}>
            {signup.isPending ? '가입하는 중…' : '가입하기'}
          </Button>
        </form>
        <p className="mt-6 text-sm text-muted-foreground">
          이미 계정이 있나요?{' '}
          <TextLink
            to={{
              pathname: '/login',
              search: redirect ? `?redirect=${encodeURIComponent(redirect)}` : '',
            }}
            className="text-foreground"
          >
            로그인
          </TextLink>
        </p>
      </Card>
    </AuthLayout>
  )
}
