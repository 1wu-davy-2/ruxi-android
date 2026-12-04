import { useState } from 'react'
import { MessageCircle, UserRound, Users } from 'lucide-react'
import { useApp } from './store/AppStore'
import { navigate, useRoute, type Route } from './lib/router'
import { AuthPage } from './pages/AuthPage'
import { OnboardingPage } from './pages/OnboardingPage'
import { ChatsPage } from './pages/ChatsPage'
import { ChatPage } from './pages/ChatPage'
import { PresetsPage } from './pages/PresetsPage'
import { PresetEditorPage } from './pages/PresetEditorPage'
import { ImportPage } from './pages/ImportPage'
import { MePage } from './pages/MePage'
import { SettingsPage } from './pages/SettingsPage'

const TABS: { name: 'chats' | 'presets' | 'me'; label: string; icon: typeof MessageCircle }[] = [
  { name: 'chats', label: '聊天', icon: MessageCircle },
  { name: 'presets', label: '预设', icon: Users },
  { name: 'me', label: '我的', icon: UserRound },
]

function TabBar({ route }: { route: Route }) {
  return (
    <nav className="tabbar" aria-label="主导航">
      {TABS.map((tab) => {
        const Icon = tab.icon
        const active = route.name === tab.name
        return (
          <button
            key={tab.name}
            type="button"
            aria-current={active ? 'page' : undefined}
            onClick={() => navigate({ name: tab.name }, { replace: true })}
          >
            <Icon size={22} strokeWidth={active ? 2.4 : 1.9} />
            <span>{tab.label}</span>
            <span className="tabbar__dot" />
          </button>
        )
      })}
    </nav>
  )
}

function Splash() {
  return (
    <div className="app-shell">
      <div className="screen center" style={{ flexDirection: 'column', gap: 14 }}>
        <span
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 38,
            letterSpacing: '0.5em',
            color: 'var(--text)',
            paddingLeft: '0.5em',
          }}
        >
          入戏
        </span>
        <span className="meta">正在读取本地数据…</span>
      </div>
    </div>
  )
}

function renderPage(route: Route) {
  switch (route.name) {
    case 'chats':
      return <ChatsPage />
    case 'chat':
      return <ChatPage id={route.id} />
    case 'presets':
      return <PresetsPage />
    case 'preset-new':
      return <PresetEditorPage />
    case 'preset-edit':
      return <PresetEditorPage id={route.id} />
    case 'import':
      return <ImportPage />
    case 'me':
      return <MePage />
    case 'settings':
      return <SettingsPage />
    case 'onboarding':
      return <OnboardingPage />
    case 'auth':
      return <AuthPage mode={route.mode} />
    default:
      return <ChatsPage />
  }
}

export default function App() {
  const route = useRoute()
  const { ready, session, toast } = useApp()
  const [introDone, setIntroDone] = useState(false)

  if (!ready) return <Splash />

  const isTab = route.name === 'chats' || route.name === 'presets' || route.name === 'me'
  const needsIntro =
    !introDone &&
    session.mode !== 'guest' &&
    route.name === 'chats' &&
    !localStorage.getItem('ruxi.react.intro')

  let content
  if (session.mode === 'guest' && route.name !== 'auth') {
    content = <AuthPage mode="login" />
  } else if (needsIntro) {
    content = <OnboardingPage onDone={() => setIntroDone(true)} />
  } else {
    content = renderPage(route)
  }

  return (
    <div className="app-shell">
      {content}
      {isTab && session.mode !== 'guest' && !needsIntro ? <TabBar route={route} /> : null}
      {toast ? (
        <div key={toast.id} className="toast" role="status">
          {toast.message}
        </div>
      ) : null}
    </div>
  )
}
