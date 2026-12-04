import type { z } from 'zod'
import { toFieldErrors } from '../../../../shared/auth/schemas.js'
import { ApiError } from '../api/client.ts'

export type FieldErrors = Record<string, string>

export type ParseResult<T> = { ok: true; data: T } | { ok: false; errors: FieldErrors }

/** 공용 Zod 스키마로 폼 값을 검사한다. */
export function parseForm<T extends z.ZodType>(schema: T, values: unknown): ParseResult<z.infer<T>> {
  const result = schema.safeParse(values)
  if (result.success) return { ok: true, data: result.data }
  return { ok: false, errors: toFieldErrors(result.error) }
}

/** 재시도 가능 시각을 "오후 2:35" 또는 "12월 5일 오후 2:35"로 적는다. */
export function formatRetryTime(retryAt: Date, now: Date = new Date()): string {
  const sameDay = retryAt.toDateString() === now.toDateString()
  return new Intl.DateTimeFormat('ko-KR', {
    ...(sameDay ? {} : { month: 'long', day: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
  }).format(retryAt)
}

export interface SubmitError {
  /** 폼 위에 보여 줄 문구. 필드 오류만 있으면 null */
  message: string | null
  fields: FieldErrors
}

/** 서버 오류를 화면에 보여 줄 형태로 바꾼다. */
export function toSubmitError(error: unknown, knownFields: readonly string[]): SubmitError {
  if (!(error instanceof ApiError)) {
    return { message: '일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.', fields: {} }
  }
  if (error.status === 429) {
    const when = error.retryAt ? `${formatRetryTime(error.retryAt)} 이후에` : '잠시 후'
    return { message: `요청이 너무 많습니다. ${when} 다시 시도해 주세요.`, fields: {} }
  }
  const fields: FieldErrors = {}
  for (const [name, message] of Object.entries(error.fields)) {
    if (knownFields.includes(name)) fields[name] = message
  }
  // 화면의 필드에 붙일 수 있는 오류면 필드 옆에만 보여 준다.
  return { message: Object.keys(fields).length > 0 ? null : error.message, fields }
}

/** 오류가 난 첫 입력으로 포커스를 옮긴다. */
export function focusFirstInvalid(form: HTMLFormElement | null): void {
  requestAnimationFrame(() => {
    form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  })
}
