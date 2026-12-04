import type { ComponentProps, ReactNode } from 'react'
import { Input } from './ui/input.tsx'
import { Label } from './ui/label.tsx'

type FormFieldProps = Omit<ComponentProps<typeof Input>, 'id'> & {
  id: string
  label: string
  /** 입력 규칙 안내. 항상 보인다. */
  hint?: string
  error?: string
  /** 입력 오른쪽에 붙는 요소(버튼 등) */
  action?: ReactNode
  /** 오류가 없을 때 입력 아래에 보이는 상태 문구 */
  status?: ReactNode
}

export function FormField({ id, label, hint, error, action, status, ...inputProps }: FormFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...inputProps}
        />
        {action}
      </div>
      {hint && (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : (
        status
      )}
    </div>
  )
}
