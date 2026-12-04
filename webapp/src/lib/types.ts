export type Preset = {
  id: string
  name: string
  tagline: string
  description: string
  personality: string
  speechStyle: string
  boundaries: string
  safeword: string
  greeting: string
  source?: string
  createdAt: number
  updatedAt: number
}

export type Chat = {
  id: string
  presetId: string
  title: string
  createdAt: number
  updatedAt: number
  summary?: string
}

export type Message = {
  id: string
  chatId: string
  role: 'user' | 'assistant'
  content: string
  createdAt: number
}

export type ThemeMode = 'dark' | 'light' | 'system'

export type Settings = {
  theme: ThemeMode
  contrast: 'normal' | 'high'
  font: 'normal' | 'large'
  motion: 'on' | 'off'
  userName: string
  apiBase: string
  llmBase: string
  llmModel: string
  llmKey: string
  contextLimit: number
  compactRatio: number
  autoCompact: boolean
  agentEnabled: boolean
  activeModelId: string
}

export type CloudUser = {
  id: string
  username: string
  email: string
  phone: string
  plan: string
  quotaTotal: number
  quotaUsed: number
  quotaRemaining: number
}

export type Session =
  | { mode: 'guest' }
  | { mode: 'demo' }
  | { mode: 'cloud'; user: CloudUser; token: string }

export type OfficialModel = {
  id: string
  label: string
  model: string
  contextLength?: number | null
  official: true
}

export type CloudModelConfig = {
  id: string
  provider: string
  baseUrl: string
  model: string
  contextLength?: number | null
  keyHint: string
  active: boolean
}

export type Memory = {
  id: string
  content: string
  createdAt: number
}

export type ImportChunk = { kind: string; title: string; content: string }

export type ImportReport = {
  source: string
  fileName: string
  fields: { field: string; status: 'complete' | 'degraded' | 'skipped'; note: string }[]
  charCount: number
  chunks: ImportChunk[]
  preset: Omit<Preset, 'id' | 'createdAt' | 'updatedAt'>
}

function defaultApiBase(): string {
  if (typeof window === 'undefined') return 'http://101.43.75.72:8000'
  const { protocol, origin, port } = window.location
  if (!/^https?:$/.test(protocol)) return 'http://101.43.75.72:8000'
  // 本地 Vite 开发/预览时连远端；部署到服务器后走同源，避免 HTTPS 混合内容与 CORS。
  if (port === '5178' || port === '4173') return 'http://101.43.75.72:8000'
  return origin
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  contrast: 'normal',
  font: 'normal',
  motion: 'on',
  userName: '',
  apiBase: defaultApiBase(),
  llmBase: '',
  llmModel: '',
  llmKey: '',
  contextLimit: 1_000_000,
  compactRatio: 0.5,
  autoCompact: true,
  agentEnabled: false,
  activeModelId: '',
}
