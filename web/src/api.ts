/**
 * 与后端约定的唯一出入通道。
 * 约定：同源请求、JSON、错误体 { error: { code, message } }。
 * 用户 access token 只保存在模块内存里；管理端 token 按「记住登录」落在 localStorage。
 */

export type Gender = 'MALE' | 'FEMALE' | 'OTHER'
export type UserStatus = 'ACTIVE' | 'BANNED'
export type CodePurpose = 'REGISTER' | 'LOGIN' | 'RESET'

export interface User {
  id: string
  username: string
  email: string
  phone: string
  gender: Gender
  birthDate: string
  status: UserStatus
  createdAt: string
}

export type Plan = 'FREE' | 'PRO' | 'VIP' | 'ADMIN'

export interface AdminUser extends User {
  banReason: string | null
  mustSetPassword: boolean
  plan: Plan
  quotaTotal: number
  quotaUsed: number
  quotaRemaining: number
}

export interface Admin {
  id: string
  username: string
  role: string
}

export interface AuditItem {
  id: string
  action: string
  targetType: string
  targetId: string | null
  /** 后端存的是结构化 detail，可能是对象、字符串或 null */
  detail: unknown
  createdAt: string
}

export interface AdminKeyInput {
  userId: string
  provider: string
  baseUrl: string
  model: string
  apiKey: string
  contextLength?: number | null
}

export interface AdminKey {
  id: string
  userId: string
  username: string
  provider: string
  baseUrl: string
  model: string
  keyHint: string
  disabled: boolean
  updatedAt: string
}

export interface AdminConversation {
  id: string
  userId: string
  username: string
  roleName: string
  title: string
  model: string
  updatedAt: string
}

export interface AdminMessage {
  id: string
  role: string
  content: string
  createdAt: string
}

export interface SessionPayload {
  accessToken: string
  user: User
}

export interface CodeResult {
  ok: boolean
  expiresIn: number
  devCode: string | null
}

export type Scope = 'user' | 'admin'

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

/* ------------------------------------------------------------------ */
/* token：用户仅内存，管理端记住登录                                   */
/* ------------------------------------------------------------------ */

const ADMIN_TOKEN_KEY = 'ruxi.admin.token'
const ADMIN_INFO_KEY = 'ruxi.admin.info'

function readAdminToken(): string | null {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY)
  } catch {
    return null
  }
}

function readAdminInfo(): Admin | null {
  try {
    const raw = localStorage.getItem(ADMIN_INFO_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Admin
    return parsed && typeof parsed.id === 'string' && typeof parsed.username === 'string'
      ? parsed
      : null
  } catch {
    return null
  }
}

let userToken: string | null = null
let adminToken: string | null = readAdminToken()
let adminInfo: Admin | null = readAdminInfo()

type AdminExpiredListener = () => void
let adminExpiredListener: AdminExpiredListener | null = null

/** 管理端 token 过期/失效时通知 UI 回到登录页 */
export function onAdminSessionExpired(listener: AdminExpiredListener): () => void {
  adminExpiredListener = listener
  return () => {
    if (adminExpiredListener === listener) adminExpiredListener = null
  }
}

export function setUserToken(token: string | null): void {
  userToken = token
}

export function clearUserToken(): void {
  userToken = null
}

export function getAdminInfo(): Admin | null {
  return adminInfo
}

export function setAdminSession(token: string, admin: Admin): void {
  adminToken = token
  adminInfo = admin
  try {
    localStorage.setItem(ADMIN_TOKEN_KEY, token)
    localStorage.setItem(ADMIN_INFO_KEY, JSON.stringify(admin))
  } catch {
    // 隐私模式下写不进去：仍能登录，只是刷新后需要重新登录
  }
}

export function clearAdminSession(): void {
  adminToken = null
  adminInfo = null
  try {
    localStorage.removeItem(ADMIN_TOKEN_KEY)
    localStorage.removeItem(ADMIN_INFO_KEY)
  } catch {
    // 忽略
  }
}

function expireAdminSession(): void {
  clearAdminSession()
  adminExpiredListener?.()
}

/* ------------------------------------------------------------------ */
/* 请求核心                                                            */
/* ------------------------------------------------------------------ */

interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE'
  body?: unknown
  scope?: Scope
  /** 401 时不尝试 refresh（refresh / 登录 / 注册自身用） */
  noRetry?: boolean
}

const FALLBACK_MESSAGE: Record<number, string> = {
  400: '填写内容有误，请检查后重试。',
  401: '凭证无效或已过期，请重新验证。',
  403: '没有权限执行该操作。',
  404: '请求的资源不存在。',
  409: '账号已存在，或状态发生冲突。',
  422: '填写内容未通过校验。',
  429: '操作过于频繁，请稍后再试。',
}

function defaultMessage(status: number): string {
  if (status >= 500) return '服务暂时不可用，请稍后再试。'
  return FALLBACK_MESSAGE[status] ?? '操作失败，请稍后再试。'
}

async function send(path: string, options: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  const token = options.scope === 'admin' ? adminToken : userToken
  if (token) headers.Authorization = `Bearer ${token}`

  const method = options.method ?? (options.body === undefined ? 'GET' : 'POST')
  return fetch(path, {
    method,
    headers,
    credentials: 'same-origin',
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
}

async function toApiError(response: Response): Promise<ApiError> {
  let code = `HTTP_${response.status}`
  let message = ''
  try {
    const data = (await response.json()) as { error?: { code?: string; message?: string } }
    if (data?.error?.code) code = data.error.code
    if (data?.error?.message) message = data.error.message
  } catch {
    // 非 JSON 错误体，沿用状态码兜底文案
  }
  const fallback = defaultMessage(response.status)
  // 后端返回中文时直接展示，英文/空串时换成更友好的中文兜底
  const text = message && /[\u4e00-\u9fa5]/.test(message) ? message : fallback
  return new ApiError(response.status, code, text)
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response: Response
  try {
    response = await send(path, options)
    if (response.status === 401 && options.scope !== 'admin' && !options.noRetry) {
      const refreshed = await refreshSession()
      if (refreshed) response = await send(path, options)
    }
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', '无法连接服务器，请检查网络后重试。')
  }

  if (!response.ok) {
    if (response.status === 401 && options.scope === 'admin' && !options.noRetry) {
      expireAdminSession()
    }
    throw await toApiError(response)
  }

  if (response.status === 204) return undefined as T
  const text = await response.text()
  if (!text) return undefined as T
  try {
    return JSON.parse(text) as T
  } catch {
    throw new ApiError(response.status, 'BAD_RESPONSE', '服务器返回了无法解析的数据。')
  }
}

/* ------------------------------------------------------------------ */
/* 会话恢复                                                            */
/* ------------------------------------------------------------------ */

type SessionListener = (payload: SessionPayload) => void

let sessionListener: SessionListener | null = null

/** 401 自动续期成功后，让 UI 同步拿到最新用户信息 */
export function onSessionRefreshed(listener: SessionListener): () => void {
  sessionListener = listener
  return () => {
    if (sessionListener === listener) sessionListener = null
  }
}

let refreshInFlight: Promise<SessionPayload | null> | null = null

export function refreshSession(): Promise<SessionPayload | null> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const response = await fetch('/api/auth/refresh', {
          method: 'POST',
          headers: { Accept: 'application/json' },
          credentials: 'same-origin',
        })
        if (!response.ok) {
          userToken = null
          return null
        }
        const data = (await response.json()) as SessionPayload
        if (!data?.accessToken || !data.user) {
          userToken = null
          return null
        }
        userToken = data.accessToken
        sessionListener?.(data)
        return data
      } catch {
        userToken = null
        return null
      } finally {
        // 稍后清空，保证同一 tick 内的并发调用共享同一个 promise
        window.setTimeout(() => {
          refreshInFlight = null
        }, 0)
      }
    })()
  }
  return refreshInFlight
}

/* ------------------------------------------------------------------ */
/* 具体接口                                                            */
/* ------------------------------------------------------------------ */

export interface SendCodeBody {
  email: string
  birthDate: string
  purpose: CodePurpose
}

export interface RegisterBody {
  username: string
  phone: string
  email: string
  gender: Gender
  birthDate: string
  code: string
}

export interface LoginBody {
  identifier: string
  code: string
}

export const api = {
  sendCode(body: SendCodeBody) {
    return request<CodeResult>('/api/auth/code', { body, noRetry: true })
  },

  register(body: RegisterBody) {
    return request<SessionPayload>('/api/auth/register', { body, noRetry: true })
  },

  login(body: LoginBody) {
    return request<SessionPayload>('/api/auth/login', { body, noRetry: true })
  },

  logout() {
    return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST', noRetry: true })
  },

  me() {
    return request<{ user: User }>('/api/me')
  },

  adminLogin(body: { username: string; password: string }) {
    return request<{ accessToken: string; admin: Admin }>('/api/admin/login', {
      body,
      scope: 'admin',
      noRetry: true,
    })
  },

  adminUsers(query: string, limit = 50) {
    const search = new URLSearchParams({ q: query, limit: String(limit) })
    return request<{ items: AdminUser[] }>(`/api/admin/users?${search.toString()}`, {
      scope: 'admin',
    })
  },

  banUser(id: string, reason: string) {
    return request<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}/ban`, {
      body: { reason },
      scope: 'admin',
    })
  },

  updateUserQuota(id: string, plan: Plan, quotaTotal: number) {
    return request<{
      ok: boolean
      plan: Plan
      quotaTotal: number
      quotaUsed: number
      quotaRemaining: number
    }>(`/api/admin/users/${encodeURIComponent(id)}/quota`, {
      body: { plan, quotaTotal },
      scope: 'admin',
    })
  },

  unbanUser(id: string) {
    return request<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}/unban`, {
      method: 'POST',
      scope: 'admin',
    })
  },

  audit(limit = 50) {
    return request<{ items: AuditItem[] }>(`/api/admin/audit?limit=${limit}`, { scope: 'admin' })
  },

  adminConversations(limit = 50) {
    return request<{ items: AdminConversation[] }>(`/api/admin/conversations?limit=${limit}`, {
      scope: 'admin',
    })
  },

  adminMessages(id: string, limit = 200) {
    return request<{ conversation: { roleName: string; username?: string }; items: AdminMessage[] }>(
      `/api/admin/conversations/${encodeURIComponent(id)}/messages?limit=${limit}`,
      { scope: 'admin' },
    )
  },

  adminKeys(limit = 100) {
    return request<{ items: AdminKey[] }>(`/api/admin/keys?limit=${limit}`, { scope: 'admin' })
  },

  createAdminKey(payload: AdminKeyInput) {
    return request<AdminKey>('/api/admin/keys', {
      method: 'POST',
      body: payload,
      scope: 'admin',
    })
  },

  deleteAdminKey(id: string) {
    return request<{ ok: boolean }>(`/api/admin/keys/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      scope: 'admin',
    })
  },
}

/** 统一把异常转成可展示的中文文案 */
export function describeError(error: unknown, fallback = '操作失败，请稍后再试。'): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error && error.message) return fallback
  return fallback
}
