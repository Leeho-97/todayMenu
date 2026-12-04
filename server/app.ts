// API 앱. 로컬(server/dev.ts)과 Vercel(api/index.ts)이 같은 앱을 쓴다.
import express from 'express'
import { authErrorHandler, authRouter } from './auth/index.js'

export const app = express()
app.disable('x-powered-by')

app.use('/api/auth', authRouter)

// 서비스 API는 여기에 추가한다. 로그인이 필요한 API 예:
//   app.get('/api/orders', requireAuth, (req, res) => { res.json({ userId: req.user?.id }) })

app.use('/api', (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: '요청한 API를 찾을 수 없습니다.' } })
})

app.use(authErrorHandler)
