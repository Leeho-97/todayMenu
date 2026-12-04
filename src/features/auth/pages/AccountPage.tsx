import { useRef, useState, type FormEvent } from 'react'
import { authConfig } from '../../../../auth.config.js'
import { withdrawRequestSchema } from '../../../../shared/auth/schemas.js'
import { AuthLayout, TextLink } from '../components/AuthLayout.tsx'
import { FormField } from '../components/FormField.tsx'
import { Alert } from '../components/ui/alert.tsx'
import { Button } from '../components/ui/button.tsx'
import { Card, CardHeader, CardTitle } from '../components/ui/card.tsx'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../components/ui/dialog.tsx'
import { useAuth } from '../hooks/useAuth.ts'
import { focusFirstInvalid, parseForm, toSubmitError, type FieldErrors } from '../lib/form.ts'

function WithdrawDialog() {
  const { withdraw } = useAuth()
  const formRef = useRef<HTMLFormElement>(null)
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)

  function handleOpenChange(next: boolean) {
    if (withdraw.isPending) return
    setOpen(next)
    if (!next) {
      setPassword('')
      setErrors({})
      setFormError(null)
    }
  }

  // 탈퇴에 성공하면 useAuth가 로그아웃 후 화면으로 이동시킨다.
  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    const parsed = parseForm(withdrawRequestSchema, { password })
    if (!parsed.ok) {
      setErrors(parsed.errors)
      focusFirstInvalid(formRef.current)
      return
    }
    setErrors({})
    try {
      await withdraw.mutateAsync(parsed.data)
    } catch (error) {
      const submitError = toSubmitError(error, ['password'])
      setErrors(submitError.fields)
      setFormError(submitError.message)
      if (Object.keys(submitError.fields).length > 0) focusFirstInvalid(formRef.current)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="destructive-outline" size="sm">
          회원 탈퇴
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form ref={formRef} onSubmit={handleSubmit} noValidate className="grid gap-5">
          <DialogHeader>
            <DialogTitle>정말 탈퇴할까요?</DialogTitle>
            <DialogDescription>
              탈퇴하면 계정과 개인정보가 바로 삭제되고 되돌릴 수 없습니다. 계속하려면 비밀번호를
              입력해 주세요.
            </DialogDescription>
          </DialogHeader>
          {formError && <Alert variant="error">{formError}</Alert>}
          <FormField
            id="withdraw-password"
            label="비밀번호"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={errors.password}
          />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={withdraw.isPending}>
                취소
              </Button>
            </DialogClose>
            <Button type="submit" variant="destructive" disabled={withdraw.isPending}>
              {withdraw.isPending ? '탈퇴 처리 중…' : '탈퇴하기'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function AccountPage() {
  const { user, logout } = useAuth()
  if (!user) return null

  return (
    <AuthLayout>
      <Card>
        <CardHeader>
          <CardTitle>내 계정</CardTitle>
        </CardHeader>
        <dl className="grid gap-4 text-sm">
          <div className="grid gap-1">
            <dt className="text-muted-foreground">아이디</dt>
            <dd className="font-medium break-all">{user.loginId ?? '(없음)'}</dd>
          </div>
          <div className="grid gap-1">
            <dt className="text-muted-foreground">이메일</dt>
            <dd className="font-medium break-all">{user.email}</dd>
          </div>
        </dl>
        {logout.isError && (
          <Alert variant="error" className="mt-5">
            로그아웃하지 못했습니다. 잠시 후 다시 시도해 주세요.
          </Alert>
        )}
        <div className="mt-6 grid gap-2">
          <Button
            variant="outline"
            onClick={() => logout.mutate()}
            disabled={logout.isPending}
          >
            {logout.isPending ? '로그아웃하는 중…' : '로그아웃'}
          </Button>
        </div>
        <p className="mt-4 text-sm">
          <TextLink to={authConfig.afterLoginPath}>서비스로 돌아가기</TextLink>
        </p>
        <div className="mt-6 flex items-center justify-between gap-4 border-t border-border pt-5">
          <p className="text-sm text-muted-foreground">계정과 개인정보를 삭제합니다.</p>
          <WithdrawDialog />
        </div>
      </Card>
    </AuthLayout>
  )
}
