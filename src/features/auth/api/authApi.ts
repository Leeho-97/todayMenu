import {
  checkIdResponseSchema,
  messageResponseSchema,
  userResponseSchema,
  type AuthUser,
  type ForgotPasswordRequest,
  type LoginRequest,
  type ResetPasswordRequest,
  type SignupRequest,
  type WithdrawRequest,
} from '../../../../shared/auth/schemas.js'
import { ApiError, apiRequest } from './client.ts'

export const authApi = {
  /** 로그인 상태면 회원을, 아니면 null을 반환한다. */
  async me(): Promise<AuthUser | null> {
    try {
      return (await apiRequest(userResponseSchema, '/api/auth/me')).user
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null
      throw error
    }
  },
  async signup(body: SignupRequest): Promise<AuthUser> {
    const data = await apiRequest(userResponseSchema, '/api/auth/signup', { method: 'POST', body })
    return data.user
  },
  async login(body: LoginRequest): Promise<AuthUser> {
    const data = await apiRequest(userResponseSchema, '/api/auth/login', { method: 'POST', body })
    return data.user
  },
  async checkLoginId(loginId: string): Promise<boolean> {
    const query = new URLSearchParams({ loginId })
    const data = await apiRequest(checkIdResponseSchema, `/api/auth/check-id?${query}`)
    return data.available
  },
  logout: () => apiRequest(messageResponseSchema, '/api/auth/logout', { method: 'POST' }),
  forgotPassword: (body: ForgotPasswordRequest) =>
    apiRequest(messageResponseSchema, '/api/auth/password/forgot', { method: 'POST', body }),
  resetPassword: (body: ResetPasswordRequest) =>
    apiRequest(messageResponseSchema, '/api/auth/password/reset', { method: 'POST', body }),
  withdraw: (body: WithdrawRequest) =>
    apiRequest(messageResponseSchema, '/api/auth/withdraw', { method: 'POST', body }),
}
