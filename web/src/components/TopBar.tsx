import { navigate } from '../router'

const LINKS = [
  { path: '/', label: '注册' },
  { path: '/login', label: '登录' },
  { path: '/console', label: '控制台' },
  { path: '/admin', label: '管理端' },
]

interface TopBarProps {
  route: string
}

export function TopBar({ route }: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar__inner">
        <a
          className="brandmark"
          href="#/"
          onClick={(event) => {
            event.preventDefault()
            navigate('/')
          }}
          aria-label="入戏 · 账号中心首页"
        >
          <span className="brandmark__seal" aria-hidden="true">
            入
          </span>
          <span className="brandmark__text">
            <strong>入戏</strong>
            <span>账号中心</span>
          </span>
        </a>

        <nav className="topbar__nav" aria-label="主导航">
          {LINKS.map((link) => {
            const active = route === link.path
            return (
              <a
                key={link.path}
                className={active ? 'navlink navlink--active' : 'navlink'}
                href={`#${link.path}`}
                aria-current={active ? 'page' : undefined}
                onClick={(event) => {
                  event.preventDefault()
                  navigate(link.path)
                }}
              >
                {link.label}
              </a>
            )
          })}
        </nav>
      </div>
    </header>
  )
}
