import express from 'express'
import request from 'supertest'
import { authConfig } from '../../../auth.config.js'
import { createAuth } from '../create.js'
import type { MailMessage } from '../mail.js'
import { createMemoryAuthRepository } from '../repository.memory.js'

export const ORIGIN = 'http://localhost:5173'

export function createTestApp(options: { appUrl?: string } = {}) {
  const appUrl = options.appUrl ?? ORIGIN
  const repo = createMemoryAuthRepository()
  const mails: MailMessage[] = []
  // 쿠키 만료일이 실제 현재보다 뒤여야 테스트 클라이언트가 쿠키를 보관한다.
  const clock = { now: new Date('2040-01-01T00:00:00.000Z') }
  const deletedUsers: string[] = []

  const auth = createAuth({
    repo,
    mailer: {
      async sendMail(message) {
        mails.push(message)
      },
    },
    config: { ...authConfig, bcryptCost: 4 },
    appUrl,
    cookieName: 'session',
    now: () => new Date(clock.now),
    forgotMinResponseMs: 0,
    logError: () => {},
    onBeforeDeleteUser: async (user) => {
      deletedUsers.push(user.id)
    },
  })

  const app = express()
  app.use('/api/auth', auth.router)
  app.get('/api/admin', auth.requireAuth, auth.requireRole('admin'), (_req, res) => {
    res.json({ ok: true })
  })
  app.use(auth.errorHandler)

  /** 쿠키를 유지하는 클라이언트. POST에는 Origin을 붙인다. */
  function client() {
    const agent = request.agent(app)
    return {
      get: (path: string) => agent.get(path),
      post: (path: string, body: object = {}) =>
        agent.post(path).set('Origin', appUrl).send(body),
    }
  }

  return {
    app,
    repo,
    mails,
    clock,
    deletedUsers,
    client,
    advance(ms: number) {
      clock.now = new Date(clock.now.getTime() + ms)
    },
  }
}

export const validSignup = {
  loginId: 'alice',
  password: 'password-1234',
  email: 'alice@example.com',
  agreeTerms: true,
  agreePrivacy: true,
}

/** 메일 본문에서 재설정 토큰을 꺼낸다. */
export function tokenFromMail(mail: MailMessage): string {
  const match = /reset-password\?token=([\w%-]+)/.exec(mail.text)
  if (!match?.[1]) throw new Error('메일에 재설정 링크가 없습니다.')
  return decodeURIComponent(match[1])
}
