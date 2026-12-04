// 환경변수 읽기와 검증. import만으로는 아무 일도 하지 않는다.

export interface AuthEnv {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
  /** 끝의 슬래시를 뗀 origin. 예: https://example.com */
  APP_URL: string
  MAIL_PROVIDER: 'console' | 'resend'
  MAIL_FROM: string
  RESEND_API_KEY: string
}

export class EnvError extends Error {
  constructor(problems: string[]) {
    super(
      [
        '[auth] 환경변수 설정에 문제가 있어 서버를 시작할 수 없습니다.',
        ...problems.map((problem) => `  - ${problem}`),
        '.env.example을 참고해 값을 채워 주세요.',
      ].join('\n'),
    )
    this.name = 'EnvError'
  }
}

export function loadEnv(source: Record<string, string | undefined> = process.env): AuthEnv {
  const problems: string[] = []
  const read = (name: string): string => (source[name] ?? '').trim()
  const required = (name: string): string => {
    const value = read(name)
    if (!value) problems.push(`${name} 값이 없습니다.`)
    return value
  }

  const supabaseUrlRaw = required('SUPABASE_URL')
  const serviceRoleKey = required('SUPABASE_SERVICE_ROLE_KEY')
  const appUrlRaw = required('APP_URL')

  // 대시보드의 API 주소(.../rest/v1/)를 그대로 붙여 넣어도 동작하도록 origin만 쓴다.
  let supabaseUrl = ''
  if (supabaseUrlRaw) {
    try {
      const parsed = new URL(supabaseUrlRaw)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocol')
      supabaseUrl = parsed.origin
    } catch {
      problems.push('SUPABASE_URL은 https://<프로젝트>.supabase.co 같은 주소여야 합니다.')
    }
  }

  let appUrl = ''
  if (appUrlRaw) {
    try {
      const parsed = new URL(appUrlRaw)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocol')
      appUrl = parsed.origin
    } catch {
      problems.push('APP_URL은 https://example.com 같은 주소여야 합니다.')
    }
  }

  const mailProvider = read('MAIL_PROVIDER') || 'console'
  if (mailProvider !== 'console' && mailProvider !== 'resend') {
    problems.push('MAIL_PROVIDER는 console 또는 resend여야 합니다.')
  }
  const mailFrom = read('MAIL_FROM')
  const resendApiKey = read('RESEND_API_KEY')
  if (mailProvider === 'resend') {
    if (!mailFrom) problems.push('MAIL_PROVIDER=resend이면 MAIL_FROM 값이 필요합니다.')
    if (!resendApiKey) problems.push('MAIL_PROVIDER=resend이면 RESEND_API_KEY 값이 필요합니다.')
  }

  if (problems.length > 0) throw new EnvError(problems)

  return {
    SUPABASE_URL: supabaseUrl,
    SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
    APP_URL: appUrl,
    MAIL_PROVIDER: mailProvider as AuthEnv['MAIL_PROVIDER'],
    MAIL_FROM: mailFrom,
    RESEND_API_KEY: resendApiKey,
  }
}
