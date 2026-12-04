import type { z } from 'zod'
import { errorResponseSchema } from '../../../../shared/auth/schemas.js'

/** API가 돌려준 오류. message는 사용자에게 그대로 보여 줄 수 있는 문장이다. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fields: Record<string, string>
  readonly retryAt: Date | null

  constructor(
    status: number,
    code: string,
    message: string,
    fields: Record<string, string> = {},
    retryAt: Date | null = null,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields
    this.retryAt = retryAt
  }
}

const NETWORK_MESSAGE = '서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.'
const UNEXPECTED_MESSAGE = '일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.'

/** 같은 출처의 /api만 호출한다. 세션은 HttpOnly 쿠키로 오간다. */
export async function apiRequest<T extends z.ZodType>(
  schema: T,
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown } = {},
): Promise<z.infer<T>> {
  const method = options.method ?? 'GET'
  let response: Response
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
      body: method === 'POST' ? JSON.stringify(options.body ?? {}) : undefined,
    })
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', NETWORK_MESSAGE)
  }

  const payload: unknown = await response.json().catch(() => null)

  if (!response.ok) {
    const parsed = errorResponseSchema.safeParse(payload)
    if (!parsed.success) throw new ApiError(response.status, 'UNKNOWN', UNEXPECTED_MESSAGE)
    const { code, message, fields, retryAt } = parsed.data.error
    const retryDate = retryAt ? new Date(retryAt) : null
    throw new ApiError(
      response.status,
      code,
      message,
      fields,
      retryDate && !Number.isNaN(retryDate.getTime()) ? retryDate : null,
    )
  }

  const parsed = schema.safeParse(payload)
  if (!parsed.success) throw new ApiError(response.status, 'UNKNOWN', UNEXPECTED_MESSAGE)
  return parsed.data
}
