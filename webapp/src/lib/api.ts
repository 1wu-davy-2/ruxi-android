import type { CloudUser } from './types'

const TOKEN_KEY = 'ruxi.react.token'

export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

let token: string | null = localStorage.getItem(TOKEN_KEY)

export function setToken(next: string | null) {
  token = next
  if (next) localStorage.setItem(TOKEN_KEY, next)
  else localStorage.removeItem(TOKEN_KEY)
}

export function hasToken(): boolean {
  return Boolean(token)
}

type Options = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  auth?: boolean
  retry?: boolean
}

async function request<T>(baseUrl: string, path: string, options: Options = {}): Promise<T> {
  const base = baseUrl.replace(/\/+$/, '')
  const method = options.method ?? (options.body === undefined ? 'GET' : 'POST')
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (options.auth !== false && token) headers.Authorization = `Bearer ${token}`

  let response: Response
  try {
    response = await fetch(`${base}${path}`, {
      method,
      headers,
      credentials: 'include',
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', '连不上云端服务，请检查网络后重试')
  }

  if (response.status === 401 && options.auth !== false && options.retry !== false) {
    const refreshed = await refresh(baseUrl)
    if (refreshed) {
      return request<T>(baseUrl, path, { ...options, retry: false })
    }
  }

  let payload: unknown = null
  const text = await response.text()
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = null
    }
  }

  if (!response.ok) {
    const detail = (payload as { error?: { code?: string; message?: string } } | null)?.error
    throw new ApiError(
      response.status,
      detail?.code ?? `HTTP_${response.status}`,
      detail?.message || '云端请求失败，请稍后再试',
    )
  }

  return payload as T
}

export async function login(baseUrl: string, identifier: string, password: string) {
  const data = await request<{ accessToken: string; user: CloudUser }>(baseUrl, '/api/auth/login', {
    body: { identifier, password },
    auth: false,
  })
  setToken(data.accessToken)
  return data
}

export async function sendCode(
  baseUrl: string,
  email: string,
  purpose: 'REGISTER' | 'LOGIN' | 'RESET',
) {
  return request<{ ok: boolean; expiresIn: number; devCode?: string | null }>(
    baseUrl,
    '/api/auth/code',
    { body: { email, purpose }, auth: false },
  )
}

export type RegisterPayload = {
  username: string
  phone: string
  email: string
  password: string
  code: string
  adultConfirmed: boolean
}

export async function register(baseUrl: string, payload: RegisterPayload) {
  const data = await request<{ accessToken: string; user: CloudUser }>(
    baseUrl,
    '/api/auth/register',
    { body: payload, auth: false },
  )
  setToken(data.accessToken)
  return data
}

export async function resetPassword(
  baseUrl: string,
  email: string,
  code: string,
  password: string,
) {
  const data = await request<{ accessToken: string; user: CloudUser }>(
    baseUrl,
    '/api/auth/reset-password',
    { body: { email, code, password }, auth: false },
  )
  setToken(data.accessToken)
  return data
}

export async function me(baseUrl: string) {
  return request<{ user: CloudUser }>(baseUrl, '/api/auth/me')
}

export async function refresh(baseUrl: string): Promise<boolean> {
  try {
    const data = await request<{ accessToken: string; user: CloudUser }>(
      baseUrl,
      '/api/auth/refresh',
      { auth: false, method: 'POST', retry: false },
    )
    setToken(data.accessToken)
    return true
  } catch {
    setToken(null)
    return false
  }
}

export async function logout(baseUrl: string) {
  try {
    await request(baseUrl, '/api/auth/logout', { method: 'POST', retry: false })
  } catch {
    // 本地仍然清理
  }
  setToken(null)
}

export async function consumeQuota(
  baseUrl: string,
  idempotencyKey: string,
  conversationId: string | null,
  kind: 'CHAT' | 'AGENT_EXTRACT' | 'COMPACT' = 'CHAT',
) {
  return request<{
    ok: boolean
    idempotent: boolean
    plan: string
    quotaTotal: number
    quotaUsed: number
    quotaRemaining: number
  }>(baseUrl, '/api/usage/consume', {
    body: { idempotencyKey, conversationId, kind },
  })
}
