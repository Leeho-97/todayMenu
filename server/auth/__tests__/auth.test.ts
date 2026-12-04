import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { hashToken } from '../crypto.js'
import { EnvError, loadEnv } from '../env.js'
import { ORIGIN, createTestApp, tokenFromMail, validSignup } from './helpers.js'

const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE

describe('가입', () => {
  it('가입하면 바로 로그인 상태가 되고 users와 auth_identities가 함께 생긴다', async () => {
    const t = createTestApp()
    const c = t.client()
    const res = await c.post('/api/auth/signup', validSignup)
    expect(res.status).toBe(201)
    expect(res.body.user).toMatchObject({
      loginId: 'alice',
      email: 'alice@example.com',
      role: 'user',
    })
    expect(t.repo.tables.users).toHaveLength(1)
    expect(t.repo.tables.identities).toHaveLength(1)
    expect((await c.get('/api/auth/me')).status).toBe(200)
  })

  it('ID가 중복이면 409와 필드 오류를 준다', async () => {
    const t = createTestApp()
    await t.client().post('/api/auth/signup', validSignup)
    const res = await t
      .client()
      .post('/api/auth/signup', { ...validSignup, email: 'other@example.com' })
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('LOGIN_ID_TAKEN')
    expect(res.body.error.fields.loginId).toBeTruthy()
    expect(t.repo.tables.users).toHaveLength(1)
  })

  it('이메일이 중복이면 409를 주고 회원이 반만 생기지 않는다', async () => {
    const t = createTestApp()
    await t.client().post('/api/auth/signup', validSignup)
    const res = await t
      .client()
      .post('/api/auth/signup', { ...validSignup, loginId: 'bobby', email: 'ALICE@example.com' })
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('EMAIL_TAKEN')
    expect(t.repo.tables.users).toHaveLength(1)
    expect(t.repo.tables.identities).toHaveLength(1)
  })

  it('대소문자만 다른 ID는 같은 ID로 본다', async () => {
    const t = createTestApp()
    await t.client().post('/api/auth/signup', validSignup)
    const res = await t
      .client()
      .post('/api/auth/signup', { ...validSignup, loginId: 'ALICE', email: 'b@example.com' })
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('LOGIN_ID_TAKEN')
  })

  it('약관에 동의하지 않으면 400을 준다', async () => {
    const t = createTestApp()
    const res = await t.client().post('/api/auth/signup', { ...validSignup, agreeTerms: false })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
    expect(res.body.error.fields.agreeTerms).toBeTruthy()
  })

  it('ID 중복 확인이 사용 가능 여부를 알려 준다', async () => {
    const t = createTestApp()
    const c = t.client()
    await c.post('/api/auth/signup', validSignup)
    expect((await c.get('/api/auth/check-id?loginId=Alice')).body).toEqual({ available: false })
    expect((await c.get('/api/auth/check-id?loginId=bobby')).body).toEqual({ available: true })
    expect((await c.get('/api/auth/check-id?loginId=ab')).status).toBe(400)
  })
})

describe('로그인', () => {
  it('올바른 ID와 비밀번호로 로그인된다(ID 대소문자 무시)', async () => {
    const t = createTestApp()
    await t.client().post('/api/auth/signup', validSignup)
    const c = t.client()
    const res = await c.post('/api/auth/login', { loginId: 'Alice', password: validSignup.password })
    expect(res.status).toBe(200)
    expect(res.body.user.loginId).toBe('alice')
    expect((await c.get('/api/auth/me')).body.user.email).toBe('alice@example.com')
  })

  it('틀린 비밀번호와 없는 ID의 응답이 같다', async () => {
    const t = createTestApp()
    await t.client().post('/api/auth/signup', validSignup)
    const wrong = await t
      .client()
      .post('/api/auth/login', { loginId: 'alice', password: 'wrong-password' })
    const missing = await t
      .client()
      .post('/api/auth/login', { loginId: 'nobody', password: 'wrong-password' })
    expect(wrong.status).toBe(401)
    expect(missing.status).toBe(401)
    expect(missing.body).toEqual(wrong.body)
    expect(wrong.body.error.message).toBe('아이디 또는 비밀번호가 올바르지 않습니다.')
    expect(wrong.headers['set-cookie']).toBeUndefined()
  })

  it('로그인할 때마다 새 세션을 발급한다', async () => {
    const t = createTestApp()
    await t.client().post('/api/auth/signup', validSignup)
    await t.client().post('/api/auth/login', validSignup)
    await t.client().post('/api/auth/login', validSignup)
    const hashes = new Set(t.repo.tables.sessions.map((session) => session.tokenHash))
    expect(hashes.size).toBe(3)
  })
})

describe('세션', () => {
  it('쿠키는 HttpOnly, SameSite=Lax, Path=/ 이고 http에서는 Secure가 없다', async () => {
    const t = createTestApp()
    const res = await t.client().post('/api/auth/signup', validSignup)
    const cookie = String(res.headers['set-cookie'])
    expect(cookie).toMatch(/^session=/)
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Path=/')
    expect(cookie).not.toContain('Secure')
  })

  it('운영(https) 설정에서는 쿠키에 Secure가 붙는다', async () => {
    const t = createTestApp({ appUrl: 'https://example.com' })
    const res = await t.client().post('/api/auth/signup', validSignup)
    expect(res.status).toBe(201)
    expect(String(res.headers['set-cookie'])).toContain('Secure')
  })

  it('DB에는 토큰의 SHA-256 해시만 저장한다', async () => {
    const t = createTestApp()
    const res = await t.client().post('/api/auth/signup', validSignup)
    const token = decodeURIComponent(/session=([^;]+)/.exec(String(res.headers['set-cookie']))![1]!)
    expect(token.length).toBeGreaterThanOrEqual(43)
    const stored = JSON.stringify(t.repo.tables)
    expect(stored).not.toContain(token)
    expect(stored).not.toContain(validSignup.password)
    expect(t.repo.tables.sessions[0]?.tokenHash).toBe(hashToken(token))
    expect(t.repo.tables.identities[0]?.passwordHash).toMatch(/^\$2[aby]\$/)
  })

  it('로그아웃하면 /me가 401이고 세션이 삭제된다', async () => {
    const t = createTestApp()
    const c = t.client()
    await c.post('/api/auth/signup', validSignup)
    expect((await c.post('/api/auth/logout')).status).toBe(200)
    expect(t.repo.tables.sessions).toHaveLength(0)
    const me = await c.get('/api/auth/me')
    expect(me.status).toBe(401)
    expect(me.body.error.code).toBe('UNAUTHENTICATED')
  })

  it('만료된 세션은 거부한다', async () => {
    const t = createTestApp()
    const c = t.client()
    await c.post('/api/auth/signup', validSignup)
    t.advance(30 * DAY - MINUTE)
    expect((await c.get('/api/auth/me')).status).toBe(200)
    t.advance(2 * MINUTE)
    expect((await c.get('/api/auth/me')).status).toBe(401)
    expect(t.repo.tables.sessions).toHaveLength(0)
  })

  it('쿠키 없이 /me를 부르면 401이다', async () => {
    const t = createTestApp()
    expect((await t.client().get('/api/auth/me')).status).toBe(401)
  })

  it('requireRole은 역할이 다르면 403을 준다', async () => {
    const t = createTestApp()
    const c = t.client()
    await c.post('/api/auth/signup', validSignup)
    expect((await c.get('/api/admin')).status).toBe(403)
    t.repo.tables.users[0]!.role = 'admin'
    expect((await c.get('/api/admin')).status).toBe(200)
  })
})

describe('비밀번호 재설정', () => {
  it('가입 이메일과 미가입 이메일의 응답이 같고, 메일은 가입자에게만 간다', async () => {
    const t = createTestApp()
    await t.client().post('/api/auth/signup', validSignup)
    const known = await t.client().post('/api/auth/password/forgot', { email: validSignup.email })
    const unknown = await t
      .client()
      .post('/api/auth/password/forgot', { email: 'nobody@example.com' })
    expect(known.status).toBe(200)
    expect(unknown.status).toBe(200)
    expect(unknown.body).toEqual(known.body)
    expect(t.mails).toHaveLength(1)
    expect(t.mails[0]?.to).toBe('alice@example.com')
    expect(t.mails[0]?.text).toContain('로그인 아이디: alice')
  })

  it('링크로 비밀번호를 바꾸면 기존 세션이 모두 폐기되고 새 비밀번호로 로그인된다', async () => {
    const t = createTestApp()
    const c = t.client()
    await c.post('/api/auth/signup', validSignup)
    await t.client().post('/api/auth/login', validSignup)
    expect(t.repo.tables.sessions).toHaveLength(2)

    await t.client().post('/api/auth/password/forgot', { email: validSignup.email })
    const token = tokenFromMail(t.mails[0]!)
    expect(JSON.stringify(t.repo.tables)).not.toContain(token)

    const res = await t
      .client()
      .post('/api/auth/password/reset', { token, password: 'new-password-5678' })
    expect(res.status).toBe(200)
    expect(t.repo.tables.sessions).toHaveLength(0)
    expect((await c.get('/api/auth/me')).status).toBe(401)

    const oldLogin = await t.client().post('/api/auth/login', validSignup)
    expect(oldLogin.status).toBe(401)
    const newLogin = await t
      .client()
      .post('/api/auth/login', { loginId: 'alice', password: 'new-password-5678' })
    expect(newLogin.status).toBe(200)
  })

  it('토큰은 한 번만 쓸 수 있다', async () => {
    const t = createTestApp()
    await t.client().post('/api/auth/signup', validSignup)
    await t.client().post('/api/auth/password/forgot', { email: validSignup.email })
    const token = tokenFromMail(t.mails[0]!)
    const first = await t
      .client()
      .post('/api/auth/password/reset', { token, password: 'new-password-5678' })
    const second = await t
      .client()
      .post('/api/auth/password/reset', { token, password: 'another-password-9' })
    expect(first.status).toBe(200)
    expect(second.status).toBe(400)
    expect(second.body.error.code).toBe('RESET_TOKEN_USED')
  })

  it('만료된 토큰은 거부한다', async () => {
    const t = createTestApp()
    await t.client().post('/api/auth/signup', validSignup)
    await t.client().post('/api/auth/password/forgot', { email: validSignup.email })
    const token = tokenFromMail(t.mails[0]!)
    t.advance(31 * MINUTE)
    const res = await t
      .client()
      .post('/api/auth/password/reset', { token, password: 'new-password-5678' })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('RESET_TOKEN_EXPIRED')
    expect((await t.client().post('/api/auth/login', validSignup)).status).toBe(200)
  })

  it('새로 요청하면 이전 토큰은 무효가 된다', async () => {
    const t = createTestApp()
    await t.client().post('/api/auth/signup', validSignup)
    await t.client().post('/api/auth/password/forgot', { email: validSignup.email })
    await t.client().post('/api/auth/password/forgot', { email: validSignup.email })
    const oldToken = tokenFromMail(t.mails[0]!)
    const res = await t
      .client()
      .post('/api/auth/password/reset', { token: oldToken, password: 'new-password-5678' })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('RESET_TOKEN_INVALID')
  })
})

describe('탈퇴', () => {
  it('비밀번호가 틀리면 거부하고 회원은 남는다', async () => {
    const t = createTestApp()
    const c = t.client()
    await c.post('/api/auth/signup', validSignup)
    const res = await c.post('/api/auth/withdraw', { password: 'wrong-password' })
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('WRONG_PASSWORD')
    expect(t.repo.tables.users).toHaveLength(1)
    expect(t.deletedUsers).toHaveLength(0)
  })

  it('탈퇴하면 연결 데이터가 남지 않고 같은 ID·이메일로 다시 가입할 수 있다', async () => {
    const t = createTestApp()
    const c = t.client()
    await c.post('/api/auth/signup', validSignup)
    await t.client().post('/api/auth/login', validSignup)
    await t.client().post('/api/auth/password/forgot', { email: validSignup.email })
    const userId = t.repo.tables.users[0]!.id

    const res = await c.post('/api/auth/withdraw', { password: validSignup.password })
    expect(res.status).toBe(200)
    expect(t.deletedUsers).toEqual([userId])
    expect(t.repo.tables.users).toHaveLength(0)
    expect(t.repo.tables.identities).toHaveLength(0)
    expect(t.repo.tables.sessions).toHaveLength(0)
    expect(t.repo.tables.resetTokens).toHaveLength(0)
    expect((await c.get('/api/auth/me')).status).toBe(401)

    expect((await t.client().post('/api/auth/signup', validSignup)).status).toBe(201)
  })

  it('로그인하지 않으면 탈퇴할 수 없다', async () => {
    const t = createTestApp()
    const res = await t.client().post('/api/auth/withdraw', { password: 'whatever-1' })
    expect(res.status).toBe(401)
  })
})

describe('요청 횟수 제한', () => {
  it('같은 ID로 로그인 5회 실패하면 6번째는 429와 재시도 시각을 준다', async () => {
    const t = createTestApp()
    await t.client().post('/api/auth/signup', validSignup)
    for (let i = 0; i < 5; i++) {
      const res = await t.client().post('/api/auth/login', { loginId: 'alice', password: 'nope' })
      expect(res.status).toBe(401)
    }
    const blocked = await t.client().post('/api/auth/login', validSignup)
    expect(blocked.status).toBe(429)
    expect(blocked.body.error.code).toBe('RATE_LIMITED')
    expect(blocked.body.error.retryAt).toBe('2040-01-01T00:15:00.000Z')
    expect(blocked.headers['retry-after']).toBeTruthy()

    t.advance(15 * MINUTE + 1000)
    expect((await t.client().post('/api/auth/login', validSignup)).status).toBe(200)
    // 오래된 기록은 조회 시점에 지워진다.
    expect(t.repo.tables.attempts.filter((row) => row.kind === 'login_fail_id')).toHaveLength(0)
  })

  it('같은 IP에서 로그인 20회 실패하면 429를 준다', async () => {
    const t = createTestApp()
    for (let i = 0; i < 20; i++) {
      const res = await t
        .client()
        .post('/api/auth/login', { loginId: `user${i}`, password: 'nope' })
        .set('X-Forwarded-For', '203.0.113.9, 10.0.0.1')
      expect(res.status).toBe(401)
    }
    const blocked = await t
      .client()
      .post('/api/auth/login', { loginId: 'someone', password: 'nope' })
      .set('X-Forwarded-For', '203.0.113.9')
    expect(blocked.status).toBe(429)
    const otherIp = await t
      .client()
      .post('/api/auth/login', { loginId: 'someone', password: 'nope' })
      .set('X-Forwarded-For', '203.0.113.10')
    expect(otherIp.status).toBe(401)
  })

  it('같은 IP에서 가입을 1시간에 10회 넘게 요청하면 429를 준다', async () => {
    const t = createTestApp()
    for (let i = 0; i < 10; i++) {
      const res = await t.client().post('/api/auth/signup', {
        ...validSignup,
        loginId: `user${i}`,
        email: `user${i}@example.com`,
      })
      expect(res.status).toBe(201)
    }
    const blocked = await t
      .client()
      .post('/api/auth/signup', { ...validSignup, loginId: 'user10', email: 'u10@example.com' })
    expect(blocked.status).toBe(429)
  })

  it('같은 이메일로 재설정을 1시간에 3회 넘게 요청하면 가입 여부와 무관하게 429를 준다', async () => {
    const t = createTestApp()
    for (let i = 0; i < 3; i++) {
      const res = await t.client().post('/api/auth/password/forgot', { email: 'x@example.com' })
      expect(res.status).toBe(200)
    }
    const blocked = await t.client().post('/api/auth/password/forgot', { email: 'X@example.com' })
    expect(blocked.status).toBe(429)
  })

  it('ID 중복 확인은 IP당 1분에 30회까지다', async () => {
    const t = createTestApp()
    const c = t.client()
    for (let i = 0; i < 30; i++) {
      expect((await c.get('/api/auth/check-id?loginId=alice')).status).toBe(200)
    }
    expect((await c.get('/api/auth/check-id?loginId=alice')).status).toBe(429)
  })
})

describe('CSRF 방어', () => {
  it('다른 Origin의 POST는 거부한다', async () => {
    const t = createTestApp()
    const res = await request(t.app)
      .post('/api/auth/signup')
      .set('Origin', 'https://evil.example')
      .send(validSignup)
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('BAD_ORIGIN')
    expect(t.repo.tables.users).toHaveLength(0)
  })

  it('Origin이 없는 POST도 거부한다', async () => {
    const t = createTestApp()
    const res = await request(t.app).post('/api/auth/signup').send(validSignup)
    expect(res.status).toBe(403)
  })

  it('JSON이 아닌 본문은 거부한다', async () => {
    const t = createTestApp()
    const res = await request(t.app)
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .type('form')
      .send({ loginId: 'alice', password: 'password-1234' })
    expect(res.status).toBe(415)
    expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE')
  })

  it('깨진 JSON은 공통 오류 형식의 400으로 응답한다', async () => {
    const t = createTestApp()
    const res = await request(t.app)
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .set('Content-Type', 'application/json')
      .send('{"loginId":')
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('BAD_REQUEST')
  })
})

describe('환경변수', () => {
  it('빠진 값을 모두 알려 준다', () => {
    try {
      loadEnv({ MAIL_PROVIDER: 'resend' })
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(EnvError)
      const message = (error as Error).message
      for (const name of [
        'SUPABASE_URL',
        'SUPABASE_SERVICE_ROLE_KEY',
        'APP_URL',
        'MAIL_FROM',
        'RESEND_API_KEY',
      ]) {
        expect(message).toContain(name)
      }
    }
  })

  it('APP_URL과 SUPABASE_URL은 origin만 남긴다', () => {
    const env = loadEnv({
      SUPABASE_URL: 'https://x.supabase.co/rest/v1/',
      SUPABASE_SERVICE_ROLE_KEY: 'key',
      APP_URL: 'https://example.com/',
    })
    expect(env.APP_URL).toBe('https://example.com')
    expect(env.SUPABASE_URL).toBe('https://x.supabase.co')
    expect(env.MAIL_PROVIDER).toBe('console')
  })
})
