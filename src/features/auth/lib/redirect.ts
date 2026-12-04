/**
 * 로그인 후 돌아갈 경로를 검증한다. 같은 사이트의 상대 경로만 허용한다(오픈 리다이렉트 방지).
 * 허용하면 정리된 경로를, 아니면 null을 반환한다.
 */
export function safeRedirectPath(raw: string | null | undefined, origin: string): string | null {
  if (!raw) return null
  // '/'로 시작하는 경로만. '//host', '/\host'는 다른 사이트로 해석될 수 있다.
  if (!raw.startsWith('/') || raw.startsWith('//')) return null
  if (raw.includes('\\')) return null
  // 제어 문자(탭, 줄바꿈 등)는 브라우저가 URL에서 제거해 검사를 우회시킬 수 있다.
  for (const char of raw) {
    const code = char.charCodeAt(0)
    if (code < 0x20 || code === 0x7f) return null
  }
  try {
    const url = new URL(raw, origin)
    if (url.origin !== origin) return null
    return url.pathname + url.search + url.hash
  } catch {
    return null
  }
}
