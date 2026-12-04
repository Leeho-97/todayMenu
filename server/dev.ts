// 로컬 개발용 API 서버. Vite가 /api 요청을 이 서버로 넘긴다(vite.config.ts의 proxy).
import { EnvError } from './auth/env.js'

try {
  process.loadEnvFile()
} catch {
  // .env 파일이 없으면 셸의 환경변수만 쓴다.
}

const port = Number(process.env.API_PORT ?? 8787)

try {
  const { app } = await import('./app.js')
  app.listen(port, '127.0.0.1', () => {
    console.log(`[api] http://127.0.0.1:${port} 에서 실행 중`)
  })
} catch (error) {
  if (error instanceof EnvError) {
    console.error(error.message)
    process.exit(1)
  }
  throw error
}
