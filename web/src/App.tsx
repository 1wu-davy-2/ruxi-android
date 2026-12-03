import { useEffect } from 'react'
import { EmptyBlock } from './components/States'
import { TopBar } from './components/TopBar'
import { AdminPage } from './pages/Admin'
import { ConsolePage } from './pages/Console'
import { HomePage } from './pages/Home'
import { LoginPage } from './pages/Login'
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
    if (!window.location.hash) navigate('/', true)
  }, [])

  return (
    <div className="app">
      <TopBar route={route} />
      <main className="shell">
        {route === '/' ? <HomePage /> : null}
        {route === '/login' ? <LoginPage /> : null}
        {route === '/console' ? <ConsolePage /> : null}
        {route === '/admin' ? <AdminPage /> : null}
        {route !== '/' && route !== '/login' && route !== '/console' && route !== '/admin' ? (
          <div className="page">
            <EmptyBlock
              title="这页还不存在"
              description="地址可能输错了，回到首页重新开始。"
              action={
                <button type="button" className="btn btn--primary btn--sm" onClick={() => navigate('/')}>
                  回到首页
                </button>
              }
            />
          </div>
        ) : null}
      </main>
      <footer className="sitefoot">
        <p>入戏 · 云端账号中心</p>
        <p>仅面向 18 岁以上用户 · 登录凭证不落盘</p>
      </footer>
    </div>
  )
}
