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

export function getToken(): string | null {
  return token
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


export async function listModelConfigs(baseUrl: string) {
  return request<{ items: import('./types').CloudModelConfig[] }>(baseUrl, '/api/keys')
}

export async function upsertModelConfig(
  baseUrl: string,
  payload: {
    provider: string
    baseUrl: string
    model: string
    apiKey: string
    contextLength?: number | null
    active?: boolean
  },
) {
  return request<{ key: import('./types').CloudModelConfig }>(baseUrl, '/api/keys', {
    method: 'PUT',
    body: payload,
  })
}

export async function activateModelConfig(baseUrl: string, id: string) {
  return request<{ key: import('./types').CloudModelConfig }>(
    baseUrl,
    `/api/keys/${id}/activate`,
    { method: 'POST' },
  )
}

export async function deleteModelConfig(baseUrl: string, id: string) {
  return request<{ ok: boolean }>(baseUrl, `/api/keys/${id}`, { method: 'DELETE' })
}

export async function listOfficialModels(baseUrl: string) {
  return request<{ items: import('./types').OfficialModel[] }>(baseUrl, '/api/llm/models')
}

type StreamPayload = {
  apiBase: string
  token: string | null
  model: string
  configId?: string | null
  idempotencyKey?: string
  conversationId?: string | null
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[]
  signal?: AbortSignal
  onDelta: (text: string) => void
}

/** 所有云端对话都走服务端代理：官方模型用服务端密钥，自有配置用加密保存的个人密钥。 */
export async function streamServerChat(payload: StreamPayload): Promise<void> {
  const base = payload.apiBase.replace(/\/+$/, '')
  let response: Response
  try {
    response = await fetch(`${base}/api/llm/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(payload.token ? { Authorization: `Bearer ${payload.token}` } : {}),
      },
      body: JSON.stringify({
        model: payload.model,
        configId: payload.configId ?? null,
        idempotencyKey: payload.idempotencyKey ?? null,
        conversationId: payload.conversationId ?? null,
        messages: payload.messages,
        stream: true,
      }),
      signal: payload.signal,
    })
  } catch (error) {
    if ((error as Error).name === 'AbortError') return
    throw new Error('连不上云端模型服务')
  }

  if (!response.ok || !response.body) {
    const text = await response.text().catch(() => '')
    let message = text.slice(0, 200)
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string } }
      message = parsed.error?.message || message
    } catch {
      // 保留原文
    }
    throw new Error(message || `模型请求失败（HTTP ${response.status}）`)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const raw of lines) {
      const line = raw.trim()
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (!data || data === '[DONE]') continue
      try {
        const parsed = JSON.parse(data) as {
          choices?: { delta?: { content?: string } }[]
        }
        const piece = parsed.choices?.[0]?.delta?.content
        if (piece) payload.onDelta(piece)
      } catch {
        // 忽略心跳
      }
    }
  }
}


export async function getModelPreference(baseUrl: string) {
  return request<{ activeModelId: string }>(baseUrl, '/api/model-preference')
}

export async function setModelPreference(baseUrl: string, activeModelId: string) {
  return request<{ activeModelId: string }>(baseUrl, '/api/model-preference', {
    method: 'PUT',
    body: { activeModelId },
  })
}
