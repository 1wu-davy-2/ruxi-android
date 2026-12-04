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

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  contrast: 'normal',
  font: 'normal',
  motion: 'on',
  userName: '',
  apiBase: 'http://101.43.75.72:8000',
  llmBase: '',
  llmModel: '',
  llmKey: '',
  contextLimit: 1_000_000,
  compactRatio: 0.5,
  autoCompact: true,
  agentEnabled: false,
}
