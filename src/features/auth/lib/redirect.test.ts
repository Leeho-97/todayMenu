import { describe, expect, it } from 'vitest'
import { safeRedirectPath } from './redirect.ts'

const ORIGIN = 'https://example.com'

describe('safeRedirectPath', () => {
  it.each([
    ['/app', '/app'],
    ['/app/orders?tab=1#top', '/app/orders?tab=1#top'],
    ['/', '/'],
  ])('같은 사이트의 상대 경로 %s 허용', (input, expected) => {
    expect(safeRedirectPath(input, ORIGIN)).toBe(expected)
  })

  it.each([
    'https://evil.example',
    'http://evil.example/app',
    '//evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    'javascript:alert(1)',
    'evil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    '',
  ])('외부 주소나 잘못된 값 %j 거부', (input) => {
    expect(safeRedirectPath(input, ORIGIN)).toBeNull()
  })

  it('null과 undefined는 null', () => {
    expect(safeRedirectPath(null, ORIGIN)).toBeNull()
    expect(safeRedirectPath(undefined, ORIGIN)).toBeNull()
  })
})
