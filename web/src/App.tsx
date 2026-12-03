import { useEffect } from 'react'
import { EmptyBlock } from './components/States'
import { TopBar } from './components/TopBar'
import { AdminPage } from './pages/Admin'
import { navigate, useRoute } from './router'
import { SessionProvider } from './session'

export default function App() {
  return (
    <SessionProvider>
      <AppShell />
    </SessionProvider>
  )
}

function AppShell() {
  const route = useRoute()

  useEffect(() => {
    if (window.location.hash !== '#/admin') navigate('/admin', true)
  }, [])

  return (
    <div className="app">
      <TopBar route={route} />
      <main className="shell">
        {route === '/admin' || route === '/' ? <AdminPage /> : null}
        {route !== '/admin' && route !== '/' ? (
          <div className="page">
            <EmptyBlock
              title="只有管理端"
              description="用户端已迁移到 App，这里仅保留管理功能。"
              action={
                <button type="button" className="btn btn--primary btn--sm" onClick={() => navigate('/admin')}>
                  前往管理端
                </button>
              }
            />
          </div>
        ) : null}
      </main>
      <footer className="sitefoot">
        <p>入戏 · 云端管理端</p>
        <p>仅管理员可访问 · 会话与密钥按既定方案明文/加密分级存储</p>
      </footer>
    </div>
  )
}
