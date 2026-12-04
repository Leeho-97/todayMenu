// 메일 발송 인터페이스와 구현체. 다른 서비스로 바꾸려면 Mailer 구현체만 추가한다.
import type { AuthEnv } from './env.js'

export interface MailMessage {
  to: string
  subject: string
  text: string
  html: string
}

export interface Mailer {
  sendMail(message: MailMessage): Promise<void>
}

/** 개발용: 메일 내용을 서버 로그에 출력한다. 재설정 링크가 로그에 남으므로 운영에서 쓰지 않는다. */
export function createConsoleMailer(log: (line: string) => void = console.log): Mailer {
  return {
    async sendMail(message) {
      log(
        [
          '',
          '──────── [auth] 메일 (console 구현체) ────────',
          `받는 사람: ${message.to}`,
          `제목: ${message.subject}`,
          '',
          message.text,
          '──────────────────────────────────────────────',
          '',
        ].join('\n'),
      )
    },
  }
}

export function createResendMailer(options: { apiKey: string; from: string }): Mailer {
  return {
    async sendMail(message) {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${options.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: options.from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
        }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!response.ok) {
        // 응답 본문에는 수신 주소가 들어 있을 수 있어 상태 코드만 남긴다.
        throw new Error(`Resend 메일 발송 실패 (HTTP ${response.status})`)
      }
    },
  }
}

export function createMailer(env: AuthEnv): Mailer {
  if (env.MAIL_PROVIDER === 'resend') {
    return createResendMailer({ apiKey: env.RESEND_API_KEY, from: env.MAIL_FROM })
  }
  if (env.APP_URL.startsWith('https://')) {
    console.warn(
      '[auth] MAIL_PROVIDER=console 상태입니다. 재설정 메일이 발송되지 않고 링크가 서버 로그에 남습니다. 운영에서는 resend로 바꿔 주세요.',
    )
  }
  return createConsoleMailer()
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/** 비밀번호 재설정 메일. 로그인 ID를 함께 알려 준다(아이디 찾기 겸용). */
export function buildResetMail(input: {
  to: string
  serviceName: string
  loginId: string
  resetUrl: string
  validMinutes: number
}): MailMessage {
  const { to, serviceName, loginId, resetUrl, validMinutes } = input
  const subject = `[${serviceName}] 비밀번호 재설정 안내`
  const text = [
    `${serviceName} 비밀번호 재설정을 요청하셨습니다.`,
    '',
    `로그인 아이디: ${loginId}`,
    '',
    '아래 링크를 열어 새 비밀번호를 설정해 주세요.',
    resetUrl,
    '',
    `이 링크는 ${validMinutes}분 동안 한 번만 쓸 수 있습니다.`,
    '직접 요청하지 않았다면 이 메일을 무시해도 됩니다. 비밀번호는 바뀌지 않습니다.',
  ].join('\n')
  const html = `<div style="font-family:sans-serif;font-size:15px;line-height:1.6;color:#18181b">
<p>${escapeHtml(serviceName)} 비밀번호 재설정을 요청하셨습니다.</p>
<p>로그인 아이디: <strong>${escapeHtml(loginId)}</strong></p>
<p><a href="${escapeHtml(resetUrl)}">새 비밀번호 설정하기</a></p>
<p>이 링크는 ${validMinutes}분 동안 한 번만 쓸 수 있습니다.<br>
직접 요청하지 않았다면 이 메일을 무시해도 됩니다. 비밀번호는 바뀌지 않습니다.</p>
</div>`
  return { to, subject, text, html }
}
