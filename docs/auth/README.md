# 공통 로그인 템플릿 사용 안내

React(Vite) + Node API + Supabase(Postgres) 프로젝트에 복사해서 쓰는 회원 인증 모듈이다.
회원가입, 로그인, 로그아웃, 비밀번호 재설정, 회원 탈퇴, 라우트 보호를 제공한다.
설계 배경과 정책은 [SPEC.md](./SPEC.md)에 있다.

- 화면 → Node API(`/api/*`) → Supabase 경로만 쓴다. 프론트는 Supabase에 직접 접근하지 않는다.
- Supabase Auth와 JWT를 쓰지 않는다. 세션은 DB에 해시로 저장하고 HttpOnly 쿠키로 전달한다.

## 1. 새 프로젝트에 적용하는 절차

전제: React + Vite + TypeScript 프로젝트이고, API를 프론트와 같은 도메인의 `/api/*`로 제공한다.

### 1) 파일 복사

| 복사할 것 | 내용 |
|---|---|
| `src/features/auth/` | 인증 화면, `useAuth`, 라우트 가드, 전용 스타일 |
| `server/auth/` | 라우터, 서비스, 미들웨어, 메일, 요청 제한, 테스트 |
| `server/sql/001_auth.sql` | 테이블과 함수 |
| `shared/auth/` | 프론트·백엔드 공용 Zod 스키마와 타입 |
| `auth.config.ts` | 서비스별 설정 |

프로젝트에 API 서버가 아직 없으면 아래도 함께 복사한다. 이미 있으면 3)의 연결만 한다.

| 복사할 것 | 내용 |
|---|---|
| `server/app.ts`, `server/dev.ts` | Express 앱과 로컬 개발 서버 |
| `api/index.ts`, `vercel.json` | Vercel 서버리스 진입점과 `/api/*` rewrite |
| `tsconfig.server.json`, `vitest.config.ts`, `.env.example` | 백엔드 타입 검사, 테스트, 환경변수 예시 |

패키지를 설치한다.

```bash
npm install react-router @tanstack/react-query zod radix-ui class-variance-authority clsx tailwind-merge lucide-react express @supabase/supabase-js bcryptjs
npm install -D tailwindcss @tailwindcss/vite vitest supertest @types/supertest @types/express tsx concurrently
```

### 2) SQL 실행

Supabase 대시보드의 SQL 편집기에 `server/sql/001_auth.sql` 전체를 붙여 한 번 실행한다.
다시 실행해도 안전하다. 테이블 5개(`users`, `auth_identities`, `sessions`, `password_reset_tokens`, `auth_attempts`)와 함수 2개가 생긴다. 모든 테이블은 RLS가 켜져 있고 정책이 없어 service role 키로만 접근된다.

### 3) 환경변수

`.env.example`을 `.env`로 복사해 채운다. Vercel에는 같은 값을 프로젝트 환경변수로 넣는다.

| 이름 | 설명 |
|---|---|
| `SUPABASE_URL` | Supabase 프로젝트 URL |
| `SUPABASE_SERVICE_ROLE_KEY` | service role 키. 백엔드 전용이다. `VITE_` 접두사를 붙이지 않는다 |
| `APP_URL` | 사이트 주소. 로컬은 `http://localhost:5173`, 운영은 `https://example.com`. Origin 검증과 메일 링크에 쓴다. `https`면 쿠키에 `Secure`가 붙는다 |
| `MAIL_PROVIDER` | `console`(개발용, 메일 내용을 서버 로그에 출력) 또는 `resend` |
| `MAIL_FROM` | 보내는 주소. `resend`일 때 필수 |
| `RESEND_API_KEY` | `resend`일 때 필수 |

필수 값이 없으면 서버가 어떤 값이 없는지 알려 주고 종료한다. `.env`가 `.gitignore`에 있는지 확인한다.

운영에서는 `MAIL_PROVIDER=resend`로 둔다. `console`은 재설정 링크를 로그에 남긴다.

### 4) `auth.config.ts` 수정

| 항목 | 설명 |
|---|---|
| `serviceName` | 화면 제목과 메일에 쓰는 서비스명 |
| `afterLoginPath` | 로그인·가입 후 기본 이동 경로 |
| `afterLogoutPath` | 로그아웃·탈퇴 후 이동 경로 |
| `sessionCookieName`, `sessionDays` | 세션 쿠키 이름과 유효기간(기본 30일) |
| `resetTokenMinutes` | 재설정 링크 유효시간(기본 30분) |
| `rateLimits` | 요청 횟수 한도 |
| `onBeforeDeleteUser` | 탈퇴 직전에 호출되는 훅. 서비스 데이터 정리에 쓴다. 인자로 받은 `supabase` 클라이언트를 쓰고, 이 파일에서 `server/` 코드를 import하지 않는다(프론트도 이 파일을 읽는다) |

### 프로젝트에 연결하기 (기존 파일 3곳)

파일을 복사한 뒤 프로젝트의 기존 파일에 아래를 덧붙인다.

**라우터** (`src/main.tsx` 등): `authRoutes`를 펼쳐 넣고 `QueryClientProvider`로 감싼다.

```tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { authRoutes } from './features/auth/index.ts'

const queryClient = new QueryClient()
const router = createBrowserRouter([{ path: '/', Component: App }, ...authRoutes])

<QueryClientProvider client={queryClient}>
  <RouterProvider router={router} />
</QueryClientProvider>
```

**Vite 설정** (`vite.config.ts`): Tailwind 플러그인과 `/api` 프록시를 추가한다.

```ts
import tailwindcss from '@tailwindcss/vite'

plugins: [react(), tailwindcss()],
server: { proxy: { '/api': { target: 'http://127.0.0.1:8787', xfwd: true } } },
```

**`package.json` 스크립트와 `tsconfig.json`**

```json
"dev": "concurrently -k -n web,api -c auto \"npm:dev:web\" \"npm:dev:api\"",
"dev:web": "vite",
"dev:api": "tsx watch server/dev.ts",
"test": "vitest run",
"auth:reset-password": "tsx server/auth/scripts/reset-password.ts"
```

`tsconfig.json`의 `references`에 `{ "path": "./tsconfig.server.json" }`을 추가한다.

이미 API 서버(Express)가 있는 프로젝트는 `server/app.ts` 대신 기존 앱에 두 줄을 넣는다.

```ts
import { authErrorHandler, authRouter } from './auth/index.js'

app.use('/api/auth', authRouter)
// ... 다른 라우트 ...
app.use(authErrorHandler) // 마지막에 등록
```

### 확인

```bash
npm run dev      # 프론트(5173)와 API(8787)를 함께 실행
npm test         # 인증 규칙 테스트
npm run build    # 타입 검사와 빌드
```

`http://localhost:5173/signup`에서 가입 → `/account`에서 로그아웃·탈퇴까지 해 본다.
`MAIL_PROVIDER=console`이면 재설정 메일 내용이 API 서버 로그에 출력된다.

### 화면 목록

| 경로 | 화면 |
|---|---|
| `/login`, `/signup` | 로그인, 회원가입 |
| `/forgot-password`, `/reset-password?token=` | 재설정 요청, 새 비밀번호 설정 |
| `/account` | 내 계정(로그아웃, 탈퇴) |
| `/terms`, `/privacy` | 약관. 자리만 있다. 공개 전에 `pages/LegalPages.tsx`의 문구를 교체한다 |
| `/app` | 보호 화면 예시. 실제 화면으로 교체한다 |

### 스타일

인증 화면의 스타일은 `src/features/auth/auth.css` 하나에 있고 `.auth-scope` 안에서만 동작한다. 전역 리셋을 넣지 않으므로 프로젝트의 기존 화면에 영향을 주지 않는다. 색은 이 파일의 `--auth-*` 변수로 바꾼다. 화면의 가로 폭이나 글자 크기 기준(`html`의 `font-size`)은 프로젝트의 전역 스타일을 따른다.

## 2. 프론트에서 인증 쓰는 법

`src/features/auth/index.ts`에서만 가져다 쓴다.

```tsx
import { ProtectedRoute, useAuth } from './features/auth/index.ts'

// 로그인해야 보이는 화면: 라우트로 감싼다
{ Component: ProtectedRoute, children: [{ path: '/orders', Component: OrdersPage }] }

// 로그인한 회원 정보
const { user, isLoading, logout } = useAuth()
```

비로그인 상태로 보호 화면에 가면 `/login`으로 보내고, 로그인하면 원래 경로로 돌아온다.

## 3. 다른 API에서 인증 쓰는 법

`server/auth/index.ts`에서 `requireAuth`와 `requireRole`만 가져다 쓴다.

```ts
import { requireAuth, requireRole } from './auth/index.js'

// 로그인 필요: 세션을 확인하고 req.user(id, loginId, email, role)를 넣는다. 없으면 401
app.get('/api/orders', requireAuth, async (req, res) => {
  res.json({ userId: req.user?.id })
})

// 역할 확인: requireAuth 뒤에 쓴다. 역할이 다르면 403
app.post('/api/admin/notice', requireAuth, requireRole('admin'), express.json(), handler)
```

`requireAuth`는 상태를 바꾸는 요청(GET·HEAD·OPTIONS 외)에 대해 `Content-Type: application/json`과 `Origin`(= `APP_URL`)도 확인한다. 로그인이 필요 없는 상태 변경 API를 새로 만들 때는 같은 확인이 빠지지 않게 한다.

오류 응답은 `{ "error": { "code": "...", "message": "..." } }` 형식이다. 입력 오류에는 `fields`(필드별 문구), 429에는 `retryAt`(다시 시도할 수 있는 시각)이 함께 온다.

## 4. 역할 변경

역할 관리 화면은 없다. Supabase SQL 편집기에서 직접 바꾼다. 기본값은 `user`다.

```sql
-- 로그인 ID로 관리자 지정
update public.users
set role = 'admin'
where id = (
  select user_id from public.auth_identities
  where provider = 'local' and provider_user_id = 'alice'
);

-- 이메일로 지정
update public.users set role = 'admin' where email = 'alice@example.com';
```

바뀐 역할은 다음 요청부터 적용된다. 다시 로그인할 필요가 없다.

## 5. 운영자용 비밀번호 수동 초기화

메일을 받을 수 없는 회원의 비밀번호를 운영자가 초기화한다. `.env`(또는 셸 환경변수)에 운영 DB 값이 있어야 한다.

```bash
npm run auth:reset-password -- alice
```

- 임시 비밀번호를 만들어 터미널에 한 번 출력한다. 다시 볼 수 없다.
- 해당 회원의 모든 세션을 폐기하고 로그인 실패 기록을 지운다.
- 임시 비밀번호는 안전한 경로로 전달하고, 회원이 로그인한 뒤 "아이디·비밀번호 찾기"로 직접 바꾸게 한다(비밀번호 변경 화면은 이 템플릿에 없다).

## 6. 소셜 로그인 추가 가이드

이번 범위에는 구현하지 않았다. 테이블은 회원 본체(`users`)와 로그인 수단(`auth_identities`)이 분리되어 있어 구조 변경 없이 추가할 수 있다. 제공자 1개(예: 카카오)를 추가할 때 할 일은 다음과 같다.

1. **제공자 콘솔에 앱 등록**: 클라이언트 ID·시크릿을 발급받고, Redirect URI에 `{APP_URL}/api/auth/oauth/kakao/callback`을 등록한다. 이메일 제공 동의 항목을 켠다.
2. **환경변수 추가**: `KAKAO_CLIENT_ID`, `KAKAO_CLIENT_SECRET`을 `server/auth/env.ts`와 `.env.example`에 추가한다.
3. **시작 API** `GET /api/auth/oauth/kakao`: 무작위 `state`를 만들어 짧은 수명의 HttpOnly 쿠키에 넣고 제공자 인증 화면으로 보낸다.
4. **콜백 API** `GET /api/auth/oauth/kakao/callback`:
   - `state`가 쿠키 값과 같은지 확인한다(CSRF 방어).
   - `code`를 토큰으로 바꾸고 제공자의 회원 ID와 이메일을 조회한다.
   - `auth_identities`에서 `(provider = 'kakao', provider_user_id = 제공자 회원 ID)`를 찾는다.
   - 있으면 그 회원으로 로그인한다. 없으면 `users` 행과 `auth_identities` 행(`password_hash`는 null)을 함께 만든다. `auth_create_local_user`와 같은 방식의 SQL 함수를 하나 추가해 원자적으로 처리한다.
   - 기존 세션 발급 함수 `issueSession(userId)`(`server/auth/index.ts`에서 export)을 그대로 쓰고, 로그인 API와 같은 옵션으로 세션 쿠키를 설정한 뒤 `afterLoginPath`로 보낸다.
5. **저장소 계층**: `AuthRepository`에 `findIdentity(provider, providerUserId)`와 `createSocialUser(...)`를 추가하고 Supabase·메모리 구현체에 반영한다.
6. **약관 동의**: 소셜로 처음 가입하는 회원도 약관 동의가 필요하다(`users.agreed_at`은 NOT NULL). 콜백에서 바로 가입시키지 말고 동의 화면을 한 번 거친다.
7. **로그인 화면 버튼**: `pages/LoginPage.tsx`에 "카카오로 로그인" 링크(`/api/auth/oauth/kakao`)를 추가한다.
8. **소셜 전용 회원 처리**: 이 회원은 `loginId`가 null이고 비밀번호가 없다. 지금 코드는 이 경우 재설정 메일을 보내지 않고 탈퇴를 막는다(403). 탈퇴 확인 방식을 비밀번호 대신 제공자 재인증 등으로 정해 `service.withdraw`를 고친다.

### 같은 이메일의 기존 회원이 있을 때

`users.email`은 UNIQUE라 같은 이메일로 회원을 하나 더 만들 수 없다. 선택지는 셋이다.

| 방식 | 내용 | 평가 |
|---|---|---|
| A. 자동 연결 | 제공자가 준 이메일이 기존 회원과 같으면 그 회원에 로그인 수단을 붙인다 | 편하지만, 이 템플릿은 가입 시 이메일 인증을 하지 않는다. 남의 이메일로 먼저 가입해 둔 사람이 그 계정의 ID·비밀번호를 계속 쥐고 있게 되어 계정 탈취로 이어진다 |
| B. 거부 후 안내 | "이미 가입된 이메일입니다. 아이디로 로그인한 뒤 내 계정에서 연결해 주세요"라고 안내한다 | 안전하다. 연결 화면이 하나 더 필요하다 |
| C. 별도 회원 | 이메일 UNIQUE를 풀고 따로 만든다 | 재설정 메일 대상이 모호해진다. 권장하지 않는다 |

**권장: B.** 기존 회원이 ID·비밀번호로 로그인한 상태에서만 소셜 계정을 연결하게 한다(로그인 상태에서 시작한 OAuth 콜백이면 새 회원을 만들지 않고 `req.user`에 `auth_identities` 행을 추가). 가입 시 이메일 인증을 도입하고 제공자가 이메일을 "인증됨"으로 표시해 줄 때만 A를 검토한다.

## 7. 알려진 제한

- **가입 시 이메일 인증을 하지 않는다.** 그래서 남의 이메일 주소로 가입할 수 있다. 그 주소의 실제 주인은 같은 이메일로 가입하지 못하고, 재설정 메일을 받아 그 계정을 가져갈 수 있다. 막으려면 다음을 추가한다.
  - `users.email_verified_at` 컬럼과 `email_verification_tokens` 테이블(구조는 `password_reset_tokens`와 같다)
  - 가입 직후 확인 메일 발송, 링크를 처리하는 API와 화면
  - 미인증 회원의 로그인 또는 주요 기능 제한, 일정 기간 미인증 계정 정리
- **가입 화면에서 이메일 가입 여부가 드러난다.** 이메일 중복을 허용하지 않아 "이미 가입된 이메일" 오류를 피할 수 없다. 재설정 요청 응답은 가입 여부와 무관하게 같다.
- **로그인 실패 한도는 ID 기준이다.** 누군가 남의 ID로 일부러 5회 틀리면 그 ID는 15분간 로그인할 수 없다. 비밀번호 재설정을 마치면 바로 풀린다.
- **IP는 `x-forwarded-for`의 첫 값을 쓴다.** Vercel처럼 이 헤더를 프록시가 덮어쓰는 환경을 전제한다. 그렇지 않은 환경에 배포하면 클라이언트가 값을 꾸며 IP 기준 한도를 피할 수 있다.
- **만료된 세션·기록 정리에 예약 작업이 없다.** 만료된 세션은 그 회원이 다시 접속하거나 로그인할 때, 요청 제한 기록은 같은 종류의 요청이 올 때 지워진다. 돌아오지 않는 회원의 만료 세션 행은 남는다. 필요하면 `delete from sessions where expires_at < now()`를 주기적으로 실행한다.
- **없는 기능**: 프로필·이메일·비밀번호 변경 화면, 아이디 찾기 전용 화면(재설정 메일에 아이디를 함께 적는다), 2단계 인증, 다른 기기 세션 목록.
