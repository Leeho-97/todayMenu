// 프론트와 백엔드가 함께 쓰는 입력 규칙과 API 타입.
import { z } from 'zod'

export const LOGIN_ID_RULE_MESSAGE =
  '아이디는 영문 소문자로 시작하고 영문 소문자, 숫자, 밑줄(_)만 쓴 4~20자여야 합니다.'
export const PASSWORD_MIN_MESSAGE = '비밀번호는 8자 이상이어야 합니다.'
export const PASSWORD_MAX_MESSAGE =
  '비밀번호가 너무 깁니다. 영문 기준 72자(한글 기준 24자) 이내로 줄여 주세요.'
export const EMAIL_RULE_MESSAGE = '이메일 주소 형식이 올바르지 않습니다. 예: name@example.com'

const PASSWORD_MAX_BYTES = 72 // bcrypt 입력 한계

/** 입력값을 소문자로 바꾼 뒤 검사한다. */
export const loginIdSchema = z
  .string({ error: '아이디를 입력해 주세요.' })
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9_]{3,19}$/, LOGIN_ID_RULE_MESSAGE)

export const passwordSchema = z
  .string({ error: '비밀번호를 입력해 주세요.' })
  .min(8, PASSWORD_MIN_MESSAGE)
  .refine((value) => new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES, {
    message: PASSWORD_MAX_MESSAGE,
  })

export const emailSchema = z
  .string({ error: '이메일을 입력해 주세요.' })
  .trim()
  .toLowerCase()
  .pipe(z.email(EMAIL_RULE_MESSAGE).max(254, EMAIL_RULE_MESSAGE))

// 요청 ------------------------------------------------------------------------

export const signupRequestSchema = z.object({
  loginId: loginIdSchema,
  password: passwordSchema,
  email: emailSchema,
  agreeTerms: z.literal(true, { error: '이용약관에 동의해야 가입할 수 있습니다.' }),
  agreePrivacy: z.literal(true, {
    error: '개인정보 처리방침에 동의해야 가입할 수 있습니다.',
  }),
})
export type SignupRequest = z.infer<typeof signupRequestSchema>

/** 가입 화면용: 비밀번호 확인을 더한다. */
export const signupFormSchema = signupRequestSchema
  .extend({ passwordConfirm: z.string() })
  .refine((value) => value.password === value.passwordConfirm, {
    path: ['passwordConfirm'],
    message: '비밀번호가 서로 다릅니다. 같은 비밀번호를 한 번 더 입력해 주세요.',
  })

// 로그인은 형식 규칙을 알려 주지 않는다. 틀리면 모두 같은 실패로 처리한다.
export const loginRequestSchema = z.object({
  loginId: z
    .string({ error: '아이디를 입력해 주세요.' })
    .trim()
    .toLowerCase()
    .min(1, '아이디를 입력해 주세요.')
    .max(64, '아이디가 너무 깁니다.'),
  password: z
    .string({ error: '비밀번호를 입력해 주세요.' })
    .min(1, '비밀번호를 입력해 주세요.')
    .max(200, '비밀번호가 너무 깁니다.'),
})
export type LoginRequest = z.infer<typeof loginRequestSchema>

export const checkIdQuerySchema = z.object({ loginId: loginIdSchema })

export const forgotPasswordRequestSchema = z.object({ email: emailSchema })
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>

export const resetPasswordRequestSchema = z.object({
  token: z
    .string({ error: '재설정 링크가 올바르지 않습니다.' })
    .min(1, '재설정 링크가 올바르지 않습니다.')
    .max(200, '재설정 링크가 올바르지 않습니다.'),
  password: passwordSchema,
})
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>

export const resetPasswordFormSchema = z
  .object({ password: passwordSchema, passwordConfirm: z.string() })
  .refine((value) => value.password === value.passwordConfirm, {
    path: ['passwordConfirm'],
    message: '비밀번호가 서로 다릅니다. 같은 비밀번호를 한 번 더 입력해 주세요.',
  })

export const withdrawRequestSchema = z.object({
  password: z
    .string({ error: '비밀번호를 입력해 주세요.' })
    .min(1, '비밀번호를 입력해 주세요.')
    .max(200, '비밀번호가 너무 깁니다.'),
})
export type WithdrawRequest = z.infer<typeof withdrawRequestSchema>

// 응답 ------------------------------------------------------------------------

export const authUserSchema = z.object({
  id: z.string(),
  /** 소셜 로그인만 연결된 회원은 null */
  loginId: z.string().nullable(),
  email: z.string(),
  role: z.string(),
})
export type AuthUser = z.infer<typeof authUserSchema>

export const userResponseSchema = z.object({ user: authUserSchema })
export type UserResponse = z.infer<typeof userResponseSchema>

export const checkIdResponseSchema = z.object({ available: z.boolean() })
export type CheckIdResponse = z.infer<typeof checkIdResponseSchema>

export const messageResponseSchema = z.object({ message: z.string() })
export type MessageResponse = z.infer<typeof messageResponseSchema>

export const errorCodeSchema = z.enum([
  'VALIDATION_ERROR',
  'BAD_REQUEST',
  'INVALID_CREDENTIALS',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'WRONG_PASSWORD',
  'LOGIN_ID_TAKEN',
  'EMAIL_TAKEN',
  'RATE_LIMITED',
  'RESET_TOKEN_INVALID',
  'RESET_TOKEN_EXPIRED',
  'RESET_TOKEN_USED',
  'BAD_ORIGIN',
  'UNSUPPORTED_MEDIA_TYPE',
  'NOT_FOUND',
  'INTERNAL_ERROR',
])
export type ErrorCode = z.infer<typeof errorCodeSchema>

export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    /** 필드별 오류 문구 (입력 오류일 때) */
    fields: z.record(z.string(), z.string()).optional(),
    /** 다시 시도할 수 있는 시각, ISO 8601 (429일 때) */
    retryAt: z.string().optional(),
  }),
})
export type ErrorResponse = z.infer<typeof errorResponseSchema>

/** Zod 오류를 { 필드명: 첫 오류 문구 }로 바꾼다. */
export function toFieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '_')
    if (!(key in fields)) fields[key] = issue.message
  }
  return fields
}
