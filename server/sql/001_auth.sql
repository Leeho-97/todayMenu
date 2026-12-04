-- 공통 인증 템플릿 마이그레이션
-- Supabase SQL 편집기에 전체를 붙여 한 번 실행한다. 다시 실행해도 안전하다.
-- 모든 테이블은 RLS를 켜고 정책을 만들지 않는다. 백엔드의 service role 키로만 접근한다.

-- 1. 테이블 ------------------------------------------------------------------

create table if not exists public.users (
  id          uuid primary key default gen_random_uuid(),
  email       text not null,
  role        text not null default 'user',
  agreed_at   timestamptz not null,
  created_at  timestamptz not null default now(),
  constraint users_email_key unique (email)
);

-- 회원 1명에 로그인 수단 여러 개. 지금은 provider = 'local'만 쓴다.
create table if not exists public.auth_identities (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.users (id) on delete cascade,
  provider          text not null,
  provider_user_id  text not null,           -- local이면 소문자 로그인 ID
  password_hash     text null,               -- local만 값이 있다
  created_at        timestamptz not null default now(),
  constraint auth_identities_provider_key unique (provider, provider_user_id)
);
create index if not exists auth_identities_user_id_idx on public.auth_identities (user_id);

create table if not exists public.sessions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users (id) on delete cascade,
  token_hash  text not null,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now(),
  constraint sessions_token_hash_key unique (token_hash)
);
create index if not exists sessions_user_id_idx on public.sessions (user_id);

create table if not exists public.password_reset_tokens (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users (id) on delete cascade,
  token_hash  text not null,
  expires_at  timestamptz not null,
  used_at     timestamptz null,
  constraint password_reset_tokens_token_hash_key unique (token_hash)
);
create index if not exists password_reset_tokens_user_id_idx on public.password_reset_tokens (user_id);

-- 요청 횟수 제한 기록
create table if not exists public.auth_attempts (
  id          bigserial primary key,
  kind        text not null,
  key         text not null,
  created_at  timestamptz not null default now()
);
create index if not exists auth_attempts_kind_key_created_at_idx
  on public.auth_attempts (kind, key, created_at);

-- 2. RLS ---------------------------------------------------------------------

alter table public.users                 enable row level security;
alter table public.auth_identities       enable row level security;
alter table public.sessions              enable row level security;
alter table public.password_reset_tokens enable row level security;
alter table public.auth_attempts         enable row level security;

revoke all on table
  public.users,
  public.auth_identities,
  public.sessions,
  public.password_reset_tokens,
  public.auth_attempts
from anon, authenticated;

-- 백엔드(service role)에는 권한을 명시적으로 준다.
-- 최근 Supabase 프로젝트는 public 테이블 권한을 자동으로 주지 않아, 없으면 "permission denied"가 난다.
grant usage on schema public to service_role;
grant select, insert, update, delete on table
  public.users,
  public.auth_identities,
  public.sessions,
  public.password_reset_tokens,
  public.auth_attempts
to service_role;
grant usage, select on sequence public.auth_attempts_id_seq to service_role;

-- 3. 함수 --------------------------------------------------------------------

-- 가입: users와 auth_identities를 한 번에 만든다. 하나만 남는 상태가 없다.
-- 중복이면 'AUTH_LOGIN_ID_TAKEN' 또는 'AUTH_EMAIL_TAKEN' 예외를 던진다.
create or replace function public.auth_create_local_user(
  p_email         text,
  p_login_id      text,
  p_password_hash text,
  p_agreed_at     timestamptz
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id    uuid;
  v_constraint text;
begin
  if exists (
    select 1 from public.auth_identities
    where provider = 'local' and provider_user_id = p_login_id
  ) then
    raise exception 'AUTH_LOGIN_ID_TAKEN';
  end if;

  insert into public.users (email, agreed_at)
  values (p_email, p_agreed_at)
  returning id into v_user_id;

  insert into public.auth_identities (user_id, provider, provider_user_id, password_hash)
  values (v_user_id, 'local', p_login_id, p_password_hash);

  return v_user_id;
exception
  when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'users_email_key' then
      raise exception 'AUTH_EMAIL_TAKEN';
    else
      raise exception 'AUTH_LOGIN_ID_TAKEN';
    end if;
end;
$$;

-- 비밀번호 재설정: 토큰 1회 사용 처리, 비밀번호 교체, 모든 세션 폐기를 한 번에 한다.
-- 토큰이 이미 쓰였거나 만료됐으면 아무것도 바꾸지 않고 false를 반환한다.
create or replace function public.auth_reset_password(
  p_token_id      uuid,
  p_password_hash text,
  p_now           timestamptz
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  update public.password_reset_tokens
  set used_at = p_now
  where id = p_token_id and used_at is null and expires_at > p_now
  returning user_id into v_user_id;

  if v_user_id is null then
    return false;
  end if;

  update public.auth_identities
  set password_hash = p_password_hash
  where user_id = v_user_id and provider = 'local';

  delete from public.sessions where user_id = v_user_id;

  return true;
end;
$$;

revoke execute on function public.auth_create_local_user(text, text, text, timestamptz)
  from public, anon, authenticated;
revoke execute on function public.auth_reset_password(uuid, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.auth_create_local_user(text, text, text, timestamptz)
  to service_role;
grant execute on function public.auth_reset_password(uuid, text, timestamptz)
  to service_role;
