// Vercel 서버리스 진입점. vercel.json이 /api/* 요청을 모두 이 함수로 보낸다.
import { app } from '../server/app.js'

export default app
