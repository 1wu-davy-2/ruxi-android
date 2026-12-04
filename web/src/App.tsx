import { useEffect } from 'react'
import { EmptyBlock } from './components/States'
import { TopBar } from './components/TopBar'
import { AdminPage } from './pages/Admin'
import { adminPath, navigate, parseAdminTab, useRoute } from './router'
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
  const isAdmin = route === '/' || route.startsWith('/admin')

  // 空 hash 与根路径都归一到默认分区，且只在进入时补一次，
  // 之后的分区切换由 AdminPage 自己写 URL。
  useEffect(() => {
    if (route === '/') {
      navigate(adminPath(parseAdminTab(route)), true)
    }
  }, [route])

  return (
    <div className="app">
      <TopBar />
      <main className="shell">
        {isAdmin ? <AdminPage tab={parseAdminTab(route)} /> : null}
        {!isAdmin ? (
          <div className="page">
            <EmptyBlock
              title="只有管理端"
              description="用户端已迁移到 App，这里仅保留管理功能。"
              action={
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => navigate(adminPath(parseAdminTab(route)))}
                >
                  前往管理端
                </button>
              }
            />
          </div>
        ) : null}
      </main>
      <footer className="sitefoot">
        <p>入戏 · 云端管理端</p>
        <p>仅管理员可访问</p>
      </footer>
    </div>
  )
}
