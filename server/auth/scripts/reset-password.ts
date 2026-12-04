// 운영자용 비밀번호 수동 초기화.
// 사용: npm run auth:reset-password -- <로그인ID>
// 임시 비밀번호를 만들어 한 번 출력하고, 해당 회원의 모든 세션을 폐기한다.
import { randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { createClient } from '@supabase/supabase-js'
import { authConfig } from '../../../auth.config.js'
import { EnvError, loadEnv } from '../env.js'
import { createSupabaseAuthRepository } from '../repository.supabase.js'

try {
  process.loadEnvFile()
} catch {
  // .env 파일이 없으면 셸의 환경변수만 쓴다.
}

async function main(): Promise<number> {
  const loginId = (process.argv[2] ?? '').trim().toLowerCase()
  if (!loginId) {
    console.error('사용법: npm run auth:reset-password -- <로그인ID>')
    return 1
  }

  const env = loadEnv()
  const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const repo = createSupabaseAuthRepository(supabase)

  const found = await repo.findLocalIdentity(loginId)
  if (!found) {
    console.error(`'${loginId}' 아이디의 회원을 찾을 수 없습니다.`)
    return 1
  }

  const temporaryPassword = randomBytes(12).toString('base64url')
  const passwordHash = await bcrypt.hash(temporaryPassword, authConfig.bcryptCost)
  await repo.setPasswordAndRevokeSessions(found.user.id, passwordHash)
  await repo.clearAttempts('login_fail_id', loginId)

  console.log(`'${loginId}' 회원의 비밀번호를 초기화하고 모든 세션을 폐기했습니다.`)
  console.log(`임시 비밀번호: ${temporaryPassword}`)
  console.log('이 값은 다시 볼 수 없습니다. 안전한 경로로 전달해 주세요.')
  return 0
}

try {
  process.exit(await main())
} catch (error) {
  console.error(error instanceof EnvError ? error.message : error)
  process.exit(1)
}
