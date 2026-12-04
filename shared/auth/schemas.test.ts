import { describe, expect, it } from 'vitest'
import {
  emailSchema,
  loginIdSchema,
  passwordSchema,
  signupFormSchema,
  toFieldErrors,
} from './schemas.js'

describe('로그인 ID 규칙', () => {
  it.each(['abcd', 'a123', 'a_b_', 'a'.repeat(20), 'user_01'])('%s 허용', (value) => {
    expect(loginIdSchema.safeParse(value).success).toBe(true)
  })

  it.each([
    ['abc', '3자'],
    ['a'.repeat(21), '21자'],
    ['1abc', '숫자로 시작'],
    ['_abc', '밑줄로 시작'],
    ['ab-cd', '허용하지 않는 문자'],
    ['ab cd', '공백'],
    ['아이디입니다', '한글'],
    ['', '빈 값'],
  ])('%s 거부 (%s)', (value) => {
    expect(loginIdSchema.safeParse(value).success).toBe(false)
  })

  it('앞뒤 공백을 떼고 소문자로 바꾼다', () => {
    expect(loginIdSchema.parse('  Alice_01 ')).toBe('alice_01')
  })
})

describe('비밀번호 규칙', () => {
  it('7자는 거부하고 8자는 허용한다', () => {
    expect(passwordSchema.safeParse('1234567').success).toBe(false)
    expect(passwordSchema.safeParse('12345678').success).toBe(true)
  })

  it('72바이트는 허용하고 73바이트는 거부한다', () => {
    expect(passwordSchema.safeParse('a'.repeat(72)).success).toBe(true)
    expect(passwordSchema.safeParse('a'.repeat(73)).success).toBe(false)
  })

  it('글자 수가 아니라 바이트로 센다(한글 1자 = 3바이트)', () => {
    expect(passwordSchema.safeParse('가'.repeat(24)).success).toBe(true)
    expect(passwordSchema.safeParse('가'.repeat(25)).success).toBe(false)
  })

  it('문자 조합을 강제하지 않고 공백도 그대로 둔다', () => {
    expect(passwordSchema.parse('aaaaaaaa')).toBe('aaaaaaaa')
    expect(passwordSchema.parse(' pass word ')).toBe(' pass word ')
  })
})

describe('이메일 규칙', () => {
  it.each(['a@b.co', 'name.surname+tag@example.com'])('%s 허용', (value) => {
    expect(emailSchema.safeParse(value).success).toBe(true)
  })

  it.each(['', 'plain', 'a@', '@b.com', 'a@b', 'a b@c.com'])('%s 거부', (value) => {
    expect(emailSchema.safeParse(value).success).toBe(false)
  })

  it('소문자로 바꾼다', () => {
    expect(emailSchema.parse(' Alice@Example.COM ')).toBe('alice@example.com')
  })
})

describe('가입 폼', () => {
  const valid = {
    loginId: 'alice',
    password: 'password-1234',
    passwordConfirm: 'password-1234',
    email: 'alice@example.com',
    agreeTerms: true,
    agreePrivacy: true,
  }

  it('올바른 입력을 통과시킨다', () => {
    expect(signupFormSchema.safeParse(valid).success).toBe(true)
  })

  it('비밀번호 확인이 다르면 passwordConfirm 필드 오류를 낸다', () => {
    const result = signupFormSchema.safeParse({ ...valid, passwordConfirm: 'different' })
    expect(result.success).toBe(false)
    if (!result.success) expect(toFieldErrors(result.error).passwordConfirm).toBeTruthy()
  })

  it('약관 동의가 없으면 필드별 오류를 낸다', () => {
    const result = signupFormSchema.safeParse({ ...valid, agreeTerms: false, agreePrivacy: false })
    expect(result.success).toBe(false)
    if (!result.success) {
      const fields = toFieldErrors(result.error)
      expect(fields.agreeTerms).toContain('이용약관')
      expect(fields.agreePrivacy).toContain('개인정보')
    }
  })
})
