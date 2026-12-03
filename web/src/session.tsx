import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  api,
  clearUserToken,
  onSessionRefreshed,
  refreshSession,
  setUserToken,
  type SessionPayload,
  type User,
} from './api'

interface SessionContextValue {
  user: User | null
  /** 首次进入页面时正在尝试用 refresh cookie 恢复会话 */
  loading: boolean
  signIn: (payload: SessionPayload) => void
  signOut: () => Promise<void>
  replaceUser: (user: User) => void
}

const SessionContext = createContext<SessionContextValue | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    void refreshSession().then((payload) => {
      if (!alive) return
      if (payload) setUser(payload.user)
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [])

  // 请求中途 401 自动续期成功时，把最新用户信息同步回来
  useEffect(() => onSessionRefreshed((payload) => setUser(payload.user)), [])

  const signIn = useCallback((payload: SessionPayload) => {
    setUserToken(payload.accessToken)
    setUser(payload.user)
  }, [])

  const signOut = useCallback(async () => {
    try {
      await api.logout()
    } catch {
      // 服务端登出失败也要清掉本地会话
    }
    clearUserToken()
    setUser(null)
  }, [])

  const replaceUser = useCallback((next: User) => setUser(next), [])

  const value = useMemo<SessionContextValue>(
    () => ({ user, loading, signIn, signOut, replaceUser }),
    [user, loading, signIn, signOut, replaceUser],
  )

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession 必须在 SessionProvider 内使用')
  return ctx
}
