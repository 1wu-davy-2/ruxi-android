import { navigate } from '../router'

/**
 * 顶栏只保留品牌与「管理端」标识。
 * 之前右侧还有一个「管理端」导航按钮，与左栏品牌区重复，已移除；
 * 现在所有分区切换都在左侧菜单完成。
 */
export function TopBar() {
  return (
    <header className="topbar">
      <div className="topbar__inner">
        <a
          className="brandmark"
          href="#/admin/users"
          onClick={(event) => {
            event.preventDefault()
            navigate('/admin/users')
          }}
          aria-label="入戏 · 云端管理"
        >
          <span className="brandmark__seal" aria-hidden="true">
            入
          </span>
          <span className="brandmark__text">
            <strong>入戏</strong>
            <span>云端管理</span>
          </span>
        </a>

        <span className="topbar__badge" aria-label="当前位于管理端">
          管理端
        </span>
      </div>
    </header>
  )
}
