import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  DEFAULT_SETTINGS,
  type Chat,
  type CloudModelConfig,
  type OfficialModel,
  type Preset,
  type Session,
  type Settings,
} from '../lib/types'
import {
  getAll,
  loadChats,
  loadPresets,
  messagesFor,
  put,
  remove,
  uid,
} from '../lib/db'
import * as api from '../lib/api'

const SETTINGS_KEY = 'ruxi.react.settings'

type Toast = { id: number; message: string }

/**
 * 当前生效的模型。以前界面直接读 settings.llmModel，
 * 但那个字段从来没有被写入过，所以「我的」页永远显示「未配置」。
 * 现在统一由 activeModelId 解析出真实模型，界面只读这里。
 */
export type ActiveModel = {
  label: string
  model: string
  contextLength: number | null
  official: boolean
  keyHint?: string
}

type AppValue = {
  ready: boolean
  settings: Settings
  patchSettings: (patch: Partial<Settings>) => void
  presets: Preset[]
  chats: Chat[]
  officialModels: OfficialModel[]
  modelConfigs: CloudModelConfig[]
  activeModel: ActiveModel | null
  session: Session
  quota: { used: number; total: number; remaining: number; plan: string } | null
  savePreset: (input: Partial<Preset> & { name: string }) => Promise<Preset>
  deletePreset: (id: string) => Promise<void>
  createChat: (preset: Preset) => Promise<Chat>
  deleteChat: (id: string) => Promise<void>
  renameChat: (id: string, title: string) => Promise<void>
  refreshChats: () => Promise<void>
  signInCloud: (identifier: string, password: string) => Promise<void>
  signInDemo: () => Promise<void>
  signOut: () => Promise<void>
  loadModelCatalog: (base?: string) => Promise<void>
  saveModelConfig: (payload: {
    provider: string
    baseUrl: string
    model: string
    apiKey: string
    contextLength?: number | null
    active?: boolean
  }) => Promise<void>
  removeModelConfig: (id: string) => Promise<void>
  activateModelConfig: (id: string) => Promise<void>
  selectOfficialModel: (id: string) => void
  setQuota: (quota: { used: number; total: number; remaining: number; plan: string }) => void
  toast: Toast | null
  showToast: (message: string) => void
}

const AppContext = createContext<AppValue | null>(null)

function readSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return DEFAULT_SETTINGS
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [settings, setSettings] = useState<Settings>(readSettings)
  const [presets, setPresets] = useState<Preset[]>([])
  const [chats, setChats] = useState<Chat[]>([])
  const [officialModels, setOfficialModels] = useState<OfficialModel[]>([])
  const [modelConfigs, setModelConfigs] = useState<CloudModelConfig[]>([])
  const [session, setSession] = useState<Session>({ mode: 'guest' })
  const [toast, setToast] = useState<Toast | null>(null)
  const toastTimer = useRef<number | null>(null)

  const showToast = useCallback((message: string) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    setToast({ id: Date.now(), message })
    toastTimer.current = window.setTimeout(() => setToast(null), 2600)
  }, [])

  const patchSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch }
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next))
      return next
    })
  }, [])

  const loadModelCatalog = useCallback(
    async (base?: string) => {
      const url = (base ?? readSettings().apiBase).replace(/\/+$/, '')
      try {
        const [official, configs, preference] = await Promise.all([
          api.listOfficialModels(url),
          api.listModelConfigs(url),
          api.getModelPreference(url).catch(() => ({ activeModelId: '' })),
        ])
        setOfficialModels(official.items)
        setModelConfigs(configs.items)

        const preferred = preference.activeModelId || ''
        const preferredValid = preferred.startsWith('official:')
          ? official.items.some((item) => `official:${item.id}` === preferred)
          : configs.items.some((item) => item.id === preferred)

        const fallback =
          configs.items.find((item) => item.active)?.id ??
          (official.items[0] ? `official:${official.items[0].id}` : '')
        const next = preferredValid ? preferred : fallback
        const stored = readSettings()

        if (next !== stored.activeModelId) {
          patchSettings({ activeModelId: next })
        }
        if (!preferredValid && next && next !== preferred) {
          // 本机/云端的旧选择已失效，把回落结果写回云端。
          void api.setModelPreference(url, next).catch(() => {})
        }
      } catch {
        // 未登录、离线或服务端未配置官方模型时保持空列表
      }
    },
    [patchSettings],
  )

  const saveModelConfig = useCallback(
    async (payload: {
      provider: string
      baseUrl: string
      model: string
      apiKey: string
      contextLength?: number | null
      active?: boolean
    }) => {
      const result = await api.upsertModelConfig(settings.apiBase, payload)
      await loadModelCatalog(settings.apiBase)
      if (payload.active) patchSettings({ activeModelId: result.key.id })
    },
    [settings.apiBase, loadModelCatalog, patchSettings],
  )

  const removeModelConfig = useCallback(
    async (id: string) => {
      await api.deleteModelConfig(settings.apiBase, id)
      await loadModelCatalog(settings.apiBase)
    },
    [settings.apiBase, loadModelCatalog],
  )

  const activateModelConfig = useCallback(
    async (id: string) => {
      await api.activateModelConfig(settings.apiBase, id)
      await loadModelCatalog(settings.apiBase)
      patchSettings({ activeModelId: id })
    },
    [settings.apiBase, loadModelCatalog, patchSettings],
  )

  const selectOfficialModel = useCallback(
    (id: string) => {
      const next = `official:${id}`
      patchSettings({ activeModelId: next })
      void api.setModelPreference(settings.apiBase, next).catch(() => {})
    },
    [settings.apiBase, patchSettings],
  )

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [loadedPresets, loadedChats] = await Promise.all([loadPresets(), loadChats()])
        if (cancelled) return
        setPresets(loadedPresets)
        setChats(loadedChats)

        const base = readSettings().apiBase
        if (api.hasToken()) {
          try {
            const data = await api.me(base)
            if (!cancelled) {
              setSession({ mode: 'cloud', user: data.user, token: 'cookie' })
              void loadModelCatalog(base)
            }
          } catch {
            api.setToken(null)
          }
        }
      } catch (error) {
        console.error('本地数据初始化失败', error)
      } finally {
        if (!cancelled) setReady(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')

    const apply = () => {
      const theme =
        settings.theme === 'system' ? (media.matches ? 'dark' : 'light') : settings.theme
      root.dataset.theme = theme
      root.dataset.contrast = settings.contrast
      root.dataset.font = settings.font
      root.dataset.motion = settings.motion
      const meta = document.querySelector('meta[name="theme-color"]')
      meta?.setAttribute('content', theme === 'dark' ? '#08070B' : '#F6F1F4')
    }

    apply()
    if (settings.theme === 'system') {
      media.addEventListener('change', apply)
      return () => media.removeEventListener('change', apply)
    }
  }, [settings])

  const refreshChats = useCallback(async () => {
    setChats(await loadChats())
  }, [])

  const savePreset = useCallback(async (input: Partial<Preset> & { name: string }) => {
    const now = Date.now()
    const existing = input.id ? (await getAll<Preset>('presets')).find((p) => p.id === input.id) : null
    const preset: Preset = {
      id: existing?.id ?? uid(),
      name: input.name.trim(),
      tagline: input.tagline?.trim() ?? existing?.tagline ?? '',
      description: input.description?.trim() ?? existing?.description ?? '',
      personality: input.personality?.trim() ?? existing?.personality ?? '',
      speechStyle: input.speechStyle?.trim() ?? existing?.speechStyle ?? '',
      boundaries: input.boundaries?.trim() ?? existing?.boundaries ?? '',
      safeword: input.safeword?.trim() || existing?.safeword || '红灯',
      greeting: input.greeting?.trim() ?? existing?.greeting ?? '',
      source: input.source ?? existing?.source ?? '自建',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    await put('presets', preset)
    setPresets((current) => {
      const next = current.filter((item) => item.id !== preset.id)
      return [preset, ...next]
    })
    return preset
  }, [])

  const deletePreset = useCallback(async (id: string) => {
    const related = (await loadChats()).filter((chat) => chat.presetId === id)
    for (const chat of related) {
      const messages = await messagesFor(chat.id)
      for (const message of messages) await remove('messages', message.id)
      await remove('chats', chat.id)
    }
    await remove('presets', id)
    setPresets((current) => current.filter((item) => item.id !== id))
    setChats((current) => current.filter((chat) => chat.presetId !== id))
  }, [])

  const deleteChat = useCallback(async (id: string) => {
    const messages = await messagesFor(id)
    for (const message of messages) await remove('messages', message.id)
    await remove('chats', id)
    setChats((current) => current.filter((chat) => chat.id !== id))
  }, [])

  const renameChat = useCallback(async (id: string, title: string) => {
    const existing = (await loadChats()).find((chat) => chat.id === id)
    if (!existing) return
    await put('chats', { ...existing, title: title.trim() || existing.title, updatedAt: Date.now() })
    setChats(await loadChats())
  }, [])

  const createChat = useCallback(async (preset: Preset) => {
    const existing = (await loadChats()).find((chat) => chat.presetId === preset.id)
    if (existing) return existing
    const now = Date.now()
    const chat: Chat = {
      id: uid(),
      presetId: preset.id,
      title: preset.name,
      createdAt: now,
      updatedAt: now,
    }
    await put('chats', chat)
    if (preset.greeting) {
      await put('messages', {
        id: uid(),
        chatId: chat.id,
        role: 'assistant',
        content: preset.greeting,
        createdAt: now,
      })
    }
    setChats((current) => [chat, ...current])
    return chat
  }, [])

  const signInCloud = useCallback(
    async (identifier: string, password: string) => {
      const data = await api.login(settings.apiBase, identifier, password)
      setSession({ mode: 'cloud', user: data.user, token: data.accessToken })
      await loadModelCatalog(settings.apiBase)
    },
    [settings.apiBase, loadModelCatalog],
  )

  const signInDemo = useCallback(async () => {
    setSession({ mode: 'demo' })
  }, [])

  const signOut = useCallback(async () => {
    if (session.mode === 'cloud') await api.logout(settings.apiBase)
    setSession({ mode: 'guest' })
  }, [session.mode, settings.apiBase])

  const setQuota = useCallback((quota: { used: number; total: number; remaining: number; plan: string }) => {
    setSession((current) => {
      if (current.mode !== 'cloud') return current
      return {
        ...current,
        user: {
          ...current.user,
          plan: quota.plan,
          quotaTotal: quota.total,
          quotaUsed: quota.used,
          quotaRemaining: quota.remaining,
        },
      }
    })
  }, [])

  const quota = useMemo(() => {
    if (session.mode !== 'cloud') return null
    return {
      used: session.user.quotaUsed,
      total: session.user.quotaTotal,
      remaining: session.user.quotaRemaining,
      plan: session.user.plan,
    }
  }, [session])

  const activeModel = useMemo<ActiveModel | null>(() => {
    const activeId = settings.activeModelId
    if (!activeId) return null

    const official = officialModels.find((item) => `official:${item.id}` === activeId)
    if (official) {
      return {
        label: official.label,
        model: official.model,
        contextLength: official.contextLength ?? null,
        official: true,
      }
    }

    const config = modelConfigs.find((item) => item.id === activeId)
    if (config) {
      return {
        label: config.provider,
        model: config.model,
        contextLength: config.contextLength ?? null,
        official: false,
        keyHint: config.keyHint,
      }
    }

    return null
  }, [settings.activeModelId, officialModels, modelConfigs])

  const value: AppValue = {
    ready,
    settings,
    patchSettings,
    presets,
    chats,
    officialModels,
    modelConfigs,
    activeModel,
    session,
    quota,
    savePreset,
    deletePreset,
    createChat,
    deleteChat,
    renameChat,
    refreshChats,
    signInCloud,
    signInDemo,
    signOut,
    loadModelCatalog,
    saveModelConfig,
    removeModelConfig,
    activateModelConfig,
    selectOfficialModel,
    setQuota,
    toast,
    showToast,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppValue {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp must be used inside AppProvider')
  return context
}
