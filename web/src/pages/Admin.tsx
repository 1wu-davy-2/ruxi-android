import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  ApiError,
  api,
  clearAdminSession,
  describeError,
  getAdminInfo,
  onAdminSessionExpired,
  setAdminSession,
  type Admin,
  type Plan,
  type AdminConversation,
  type AdminKey,
  type AdminKeyInput,
  type AdminMessage,
  type AdminUser,
  type AuditItem,
} from '../api'
import { Alert } from '../components/Alert'
import { Modal } from '../components/Modal'
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../components/States'
import { STATUS_LABEL, actionLabel, detailText, formatDateTime, maskPhone } from '../utils'

export function AdminPage() {
  const [admin, setAdmin] = useState<Admin | null>(() => getAdminInfo())

  useEffect(() => onAdminSessionExpired(() => setAdmin(null)), [])

  function handleSignedIn(token: string, info: Admin) {
    setAdminSession(token, info)
    setAdmin(info)
  }

  function handleSignOut() {
    clearAdminSession()
    setAdmin(null)
  }

  if (!admin) return <AdminLogin onSignedIn={handleSignedIn} />
  return <AdminWorkspace admin={admin} onSignOut={handleSignOut} />
}

/* ------------------------------------------------------------------ */
/* 登录                                                                */
/* ------------------------------------------------------------------ */

function AdminLogin({ onSignedIn }: { onSignedIn: (token: string, admin: Admin) => void }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<{ username?: string; password?: string }>({})
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    const next: { username?: string; password?: string } = {}
    if (!username.trim()) next.username = '请输入管理员用户名。'
    if (!password) next.password = '请输入密码。'
    setFieldErrors(next)
    if (Object.keys(next).length > 0) return

    setSubmitting(true)
    try {
      const result = await api.adminLogin({ username: username.trim(), password })
      onSignedIn(result.accessToken, result.admin)
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setError('该账号没有管理员权限，无法进入管理端。')
      } else {
        setError(describeError(err, '登录失败，请检查用户名与密码。'))
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="solo">
      <div className="solo__intro">
        <p className="eyebrow">管理端</p>
        <h1 className="page__title">后台入口</h1>
        <p className="page__sub">
          只接受管理员账号。普通用户的登录凭证无法访问这里的任何接口。
        </p>
      </div>

      <section className="card card--form" aria-labelledby="admin-login-title">
        <header className="card__head">
          <h2 className="card__title" id="admin-login-title">
            管理员登录
          </h2>
          <p className="card__sub">凭证只保存在本页内存中，刷新后需重新登录。</p>
        </header>

        <form className="form" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label className="field__label" htmlFor="admin-username">
              用户名
            </label>
            <input
              id="admin-username"
              className="input"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(event) => {
                setUsername(event.target.value)
                setFieldErrors((prev) => ({ ...prev, username: undefined }))
              }}
              aria-invalid={Boolean(fieldErrors.username)}
            />
            {fieldErrors.username ? (
              <p className="field__error" role="alert">
                {fieldErrors.username}
              </p>
            ) : null}
          </div>

          <div className="field">
            <label className="field__label" htmlFor="admin-password">
              密码
            </label>
            <input
              id="admin-password"
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value)
                setFieldErrors((prev) => ({ ...prev, password: undefined }))
              }}
              aria-invalid={Boolean(fieldErrors.password)}
            />
            {fieldErrors.password ? (
              <p className="field__error" role="alert">
                {fieldErrors.password}
              </p>
            ) : null}
          </div>

          {error ? <Alert>{error}</Alert> : null}

          <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
            {submitting ? '正在验证…' : '进入管理端'}
          </button>
        </form>
      </section>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 工作台                                                              */
/* ------------------------------------------------------------------ */

function AdminWorkspace({ admin, onSignOut }: { admin: Admin; onSignOut: () => void }) {
  const [query, setQuery] = useState('')
  const [appliedQuery, setAppliedQuery] = useState('')
  const [users, setUsers] = useState<AdminUser[] | null>(null)
  const [audit, setAudit] = useState<AuditItem[] | null>(null)
  const [loadingUsers, setLoadingUsers] = useState(true)
  const [loadingAudit, setLoadingAudit] = useState(true)
  const [listError, setListError] = useState<string | null>(null)
  const [auditError, setAuditError] = useState<string | null>(null)
  const [denied, setDenied] = useState(false)
  const [banTarget, setBanTarget] = useState<AdminUser | null>(null)
  const [quotaTarget, setQuotaTarget] = useState<AdminUser | null>(null)
  const [acting, setActing] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [conversations, setConversations] = useState<AdminConversation[] | null>(null)
  const [keys, setKeys] = useState<AdminKey[] | null>(null)
  const [openedMessages, setOpenedMessages] = useState<{ id: string; items: AdminMessage[] } | null>(null)
  const [loadingExtra, setLoadingExtra] = useState(true)
  const [extraError, setExtraError] = useState<string | null>(null)
  const [active, setActive] = useState<'users' | 'conversations' | 'keys' | 'audit'>('users')
  const [keyCreateOpen, setKeyCreateOpen] = useState(false)

  const tabs = [
    { id: 'users' as const, label: '用户', title: '用户管理', sub: '检索、封禁与额度调整' },
    { id: 'conversations' as const, label: '会话', title: '会话记录', sub: '查看用户与角色的对话内容' },
    { id: 'keys' as const, label: 'API', title: 'API 与模型', sub: '用户上传的中转站密钥' },
    { id: 'audit' as const, label: '审计', title: '审计日志', sub: '管理动作与登录记录' },
  ]
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0]

  const isPermissionError = (error: unknown): boolean =>
    error instanceof ApiError && (error.status === 401 || error.status === 403)

  const loadUsers = useCallback(async (search: string) => {
    setLoadingUsers(true)
    try {
      const result = await api.adminUsers(search)
      setUsers(result.items)
      setListError(null)
      setDenied(false)
    } catch (error) {
      setUsers(null)
      if (isPermissionError(error)) {
        setDenied(true)
      } else {
        setListError(describeError(error, '用户列表加载失败，请稍后再试。'))
      }
    } finally {
      setLoadingUsers(false)
    }
  }, [])

  const loadAudit = useCallback(async () => {
    setLoadingAudit(true)
    try {
      const result = await api.audit()
      setAudit(result.items)
      setAuditError(null)
    } catch (error) {
      setAudit(null)
      setAuditError(describeError(error, '审计日志加载失败，请稍后再试。'))
    } finally {
      setLoadingAudit(false)
    }
  }, [])

  const loadExtra = useCallback(async () => {
    setLoadingExtra(true)
    try {
      const [conversationResult, keyResult] = await Promise.all([
        api.adminConversations(),
        api.adminKeys(),
      ])
      setConversations(conversationResult.items)
      setKeys(keyResult.items)
      setExtraError(null)
    } catch (error) {
      setExtraError(describeError(error, '会话与密钥加载失败，请稍后再试。'))
    } finally {
      setLoadingExtra(false)
    }
  }, [])

  async function openConversation(id: string) {
    try {
      const result = await api.adminMessages(id)
      setOpenedMessages({ id, items: result.items })
    } catch (error) {
      setExtraError(describeError(error, '会话内容读取失败。'))
    }
  }

  async function removeKey(id: string) {
    try {
      await api.deleteAdminKey(id)
      setNotice('已删除该用户的云端密钥。')
      await loadExtra()
    } catch (error) {
      setExtraError(describeError(error, '删除失败。'))
    }
  }

  useEffect(() => {
    void loadUsers('')
    void loadAudit()
    void loadExtra()
  }, [loadUsers, loadAudit, loadExtra])

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = query.trim()
    setAppliedQuery(next)
    setNotice(null)
    void loadUsers(next)
  }

  async function handleUnban(user: AdminUser) {
    setActing(user.id)
    setNotice(null)
    try {
      await api.unbanUser(user.id)
      setNotice(`已解封 ${user.username}。`)
      await Promise.all([loadUsers(appliedQuery), loadAudit()])
    } catch (error) {
      setListError(describeError(error, '解封失败，请稍后再试。'))
    } finally {
      setActing(null)
    }
  }

  async function handleConfirmBan(reason: string) {
    if (!banTarget) return
    const target = banTarget
    await api.banUser(target.id, reason)
    setBanTarget(null)
    setNotice(`已封禁 ${target.username}。`)
    await Promise.all([loadUsers(appliedQuery), loadAudit()])
  }

  async function handleConfirmQuota(plan: Plan, quotaTotal: number) {
    if (!quotaTarget) return
    const target = quotaTarget
    await api.updateUserQuota(target.id, plan, quotaTotal)
    setQuotaTarget(null)
    setNotice(`已更新 ${target.username} 的额度：${plan} / ${quotaTotal} 次。`)
    await Promise.all([loadUsers(appliedQuery), loadAudit()])
  }

  if (denied) {
    return (
      <div className="solo">
        <div className="solo__intro">
          <p className="eyebrow">管理端</p>
          <h1 className="page__title">无权限</h1>
        </div>
        <Alert tone="warn" title="当前凭证没有管理员权限">
          请使用管理员账号重新登录。普通用户的登录凭证不能用于管理接口（服务端返回 403）。
        </Alert>
        <button type="button" className="btn btn--primary btn--block" onClick={onSignOut}>
          使用管理员账号登录
        </button>
      </div>
    )
  }

  return (
    <div className="admin-shell">
      <aside className="admin-side" aria-label="管理菜单">
        <div className="admin-side__brand">
          <span className="brandmark__seal" aria-hidden="true">入</span>
          <span>
            <strong>入戏</strong>
            <em>云端管理</em>
          </span>
        </div>

        <nav className="admin-side__nav">
          {tabs.map((tab) => {
            return (
              <button
                key={tab.id}
                type="button"
                className={active === tab.id ? 'is-active' : undefined}
                aria-current={active === tab.id ? 'page' : undefined}
                onClick={() => setActive(tab.id)}
              >
                <span className="admin-side__dot" aria-hidden="true" />
                {tab.label}
              </button>
            )
          })}
        </nav>

        <div className="admin-side__foot">
          <span className="admin-side__user">{admin.username}</span>
          <span className="admin-side__role">{admin.role}</span>
          <button type="button" className="btn btn--ghost btn--sm btn--block" onClick={onSignOut}>
            退出管理端
          </button>
        </div>
      </aside>

      <div className={`page admin-page admin-page--${active}`}>
        <header className="page__head">
          <div>
            <p className="eyebrow">管理端</p>
            <h1 className="page__title">{current.title}</h1>
            <p className="page__sub">{current.sub}</p>
          </div>
        </header>

      {notice ? <Alert tone="ok">{notice}</Alert> : null}
      {listError ? <Alert>{listError}</Alert> : null}

      <section className="card" id="admin-users" aria-labelledby="users-title">
        <header className="card__head card__head--row">
          <div>
            <h2 className="card__title card__title--sm" id="users-title">
              用户列表
            </h2>
            <p className="card__sub">
              {loadingUsers
                ? '正在读取…'
                : users
                  ? `共 ${users.length} 条${appliedQuery ? `（关键词：${appliedQuery}）` : ''}`
                  : '—'}
            </p>
          </div>
          <form className="search" onSubmit={handleSearch} role="search">
            <input
              className="input input--search"
              type="search"
              name="q"
              placeholder="搜索用户名 / 邮箱 / 手机号"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="搜索用户"
            />
            <button type="submit" className="btn btn--ghost btn--sm">
              搜索
            </button>
          </form>
        </header>

        {loadingUsers ? (
          <LoadingBlock label="正在加载用户…" />
        ) : users && users.length > 0 ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">用户名</th>
                  <th scope="col">邮箱</th>
                  <th scope="col">手机</th>
                  <th scope="col">状态</th>
                  <th scope="col">额度</th>
                  <th scope="col">注册时间</th>
                  <th scope="col" className="table__action-head">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => {
                  const banned = user.status === 'BANNED'
                  return (
                    <tr key={user.id}>
                      <td>
                        <span className="table__name">{user.username}</span>
                      </td>
                      <td className="table__muted">{user.email}</td>
                      <td className="table__muted">{maskPhone(user.phone)}</td>
                      <td>
                        <span className={banned ? 'status status--banned' : 'status status--active'}>
                          <span className="status__dot" aria-hidden="true" />
                          {STATUS_LABEL[user.status] ?? user.status}
                        </span>
                        {banned && user.banReason ? (
                          <span className="table__reason" title={user.banReason}>
                            {user.banReason}
                          </span>
                        ) : null}
                        {user.mustSetPassword ? (
                          <span className="table__reason" title="旧账号，用验证码登录后需设置密码">
                            未设密码
                          </span>
                        ) : null}
                      </td>
                      <td className="table__muted">
                        <span className="table__name">
                          {user.plan} · {user.quotaUsed}/{user.quotaTotal}
                        </span>
                        {user.quotaRemaining === 0 ? (
                          <span className="table__reason">次数已用完</span>
                        ) : null}
                      </td>
                      <td className="table__muted">{formatDateTime(user.createdAt)}</td>
                      <td className="table__action">
                        <button
                          type="button"
                          className="btn btn--ghost btn--xs"
                          onClick={() => {
                            setNotice(null)
                            setQuotaTarget(user)
                          }}
                        >
                          额度
                        </button>
                        {banned ? (
                          <button
                            type="button"
                            className="btn btn--ghost btn--xs"
                            onClick={() => handleUnban(user)}
                            disabled={acting === user.id}
                          >
                            {acting === user.id ? '处理中…' : '解封'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn--danger btn--xs"
                            onClick={() => {
                              setNotice(null)
                              setBanTarget(user)
                            }}
                          >
                            封禁
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : listError ? (
          <ErrorBlock message={listError} onRetry={() => loadUsers(appliedQuery)} />
        ) : (
          <EmptyBlock
            title={appliedQuery ? '没有匹配的用户' : '还没有用户'}
            description={
              appliedQuery ? '换个关键词再试，或清空搜索查看全部。' : '新注册的账号会出现在这里。'
            }
            action={
              appliedQuery ? (
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => {
                    setQuery('')
                    setAppliedQuery('')
                    void loadUsers('')
                  }}
                >
                  清空搜索
                </button>
              ) : undefined
            }
          />
        )}
      </section>

      <section className="card" id="admin-audit" aria-labelledby="audit-title">
        <header className="card__head">
          <h2 className="card__title card__title--sm" id="audit-title">
            最近审计日志
          </h2>
          <p className="card__sub">最近 50 条管理动作，按时间倒序。</p>
        </header>

        {loadingAudit ? (
          <LoadingBlock label="正在加载日志…" />
        ) : audit && audit.length > 0 ? (
          <ul className="audit">
            {audit.map((item) => (
              <li className="audit__item" key={item.id}>
                <span className="audit__action">{actionLabel(item.action)}</span>
                <span className="audit__target" title={detailText(item.detail)}>
                  {item.targetType}
                  {item.targetId ? <span className="audit__id"> · {item.targetId}</span> : null}
                </span>
                <time className="audit__time" dateTime={item.createdAt}>
                  {formatDateTime(item.createdAt)}
                </time>
              </li>
            ))}
          </ul>
        ) : auditError ? (
          <ErrorBlock message={auditError} onRetry={loadAudit} />
        ) : (
          <EmptyBlock title="暂时没有审计记录" description="封禁、解封等操作会记录在这里。" />
        )}
      </section>

      <section className="card" id="admin-conversations" aria-labelledby="conv-title">
        <header className="card__head">
          <h2 className="card__title card__title--sm" id="conv-title">
            会话管理
          </h2>
          <p className="card__sub">来自 App 的定时同步；点击展开消息（按既定方案为明文存储）。</p>
        </header>
        {loadingExtra ? (
          <LoadingBlock label="正在加载会话…" />
        ) : conversations && conversations.length > 0 ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">角色</th>
                  <th scope="col">用户</th>
                  <th scope="col">标题</th>
                  <th scope="col">最近更新</th>
                  <th scope="col" className="table__action-head">操作</th>
                </tr>
              </thead>
              <tbody>
                {conversations.map((item) => (
                  <tr key={item.id}>
                    <td className="table__name">{item.roleName}</td>
                    <td className="table__muted">{item.username || item.userId}</td>
                    <td className="table__muted">{item.title || '—'}</td>
                    <td className="table__muted">{formatDateTime(item.updatedAt)}</td>
                    <td className="table__action">
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => void openConversation(item.id)}>
                        查看
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyBlock title="还没有云端会话" description="App 每 15 分钟同步一次，登录账号后才会上传。" />
        )}
        {openedMessages ? (
          <ul className="audit">
            {openedMessages.items.map((message) => (
              <li className="audit__item" key={message.id}>
                <span className="audit__action">{message.role === 'USER' ? '用户' : '角色'}</span>
                <span className="audit__target">{message.content}</span>
                <time className="audit__time">{formatDateTime(message.createdAt)}</time>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="card" id="admin-keys" aria-labelledby="keys-title">
        <header className="card__head card__head--row">
          <div>
            <h2 className="card__title card__title--sm" id="keys-title">
              API Key 管理
            </h2>
            <p className="card__sub">用户可在 App 内上传，管理员也可以直接为某个用户新增。</p>
          </div>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => setKeyCreateOpen(true)}>
            新增 API Key
          </button>
        </header>
        {extraError ? <ErrorBlock message={extraError} onRetry={loadExtra} /> : null}
        {keys && keys.length > 0 ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">用户</th>
                  <th scope="col">中转站</th>
                  <th scope="col">模型</th>
                  <th scope="col">尾号</th>
                  <th scope="col" className="table__action-head">操作</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((key) => (
                  <tr key={key.id}>
                    <td className="table__name">{key.username || key.userId}</td>
                    <td className="table__muted">{key.baseUrl}</td>
                    <td className="table__muted">{key.model}</td>
                    <td className="table__muted">••••{key.keyHint}</td>
                    <td className="table__action">
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => void removeKey(key.id)}>
                        删除
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyBlock title="还没有云端密钥" description="用户在 App 设置页上传后会出现在这里。" />
        )}
      </section>

      {banTarget ? (
        <BanDialog
          user={banTarget}
          onClose={() => setBanTarget(null)}
          onConfirm={handleConfirmBan}
        />
      ) : null}
      {quotaTarget ? (
        <QuotaDialog
          user={quotaTarget}
          onClose={() => setQuotaTarget(null)}
          onConfirm={handleConfirmQuota}
        />
      ) : null}
      {keyCreateOpen ? (
        <KeyCreateDialog
          users={users ?? []}
          onClose={() => setKeyCreateOpen(false)}
          onSaved={async (name) => {
            setKeyCreateOpen(false)
            setNotice(`已为 ${name} 新增 API Key。`)
            await loadExtra()
          }}
        />
      ) : null}
      </div>
    </div>
  )
}

function KeyCreateDialog({
  users,
  onClose,
  onSaved,
}: {
  users: AdminUser[]
  onClose: () => void
  onSaved: (username: string) => Promise<void>
}) {
  const [form, setForm] = useState<AdminKeyInput>({
    userId: users[0]?.id ?? '',
    provider: '',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-flash',
    apiKey: '',
    contextLength: 1_000_000,
  })
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function submit() {
    if (!form.userId) {
      setError('请选择用户')
      return
    }
    if (!form.provider.trim()) {
      setError('给这套配置起个名字')
      return
    }
    if (!form.baseUrl.trim().startsWith('http')) {
      setError('Base URL 需要以 http:// 或 https:// 开头')
      return
    }
    if (!form.model.trim()) {
      setError('请填写模型名')
      return
    }
    if (form.apiKey.trim().length < 8) {
      setError('请填写有效的 API Key')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const target = users.find((user) => user.id === form.userId)
      await api.createAdminKey({
        ...form,
        provider: form.provider.trim(),
        baseUrl: form.baseUrl.trim(),
        model: form.model.trim(),
        apiKey: form.apiKey.trim(),
      })
      await onSaved(target?.username ?? form.userId)
    } catch (err) {
      setError(describeError(err, '新增失败，请稍后再试。'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title="新增 API Key"
      description="密钥会加密写入该用户的云端配置，App 里只显示尾号。"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn btn--primary btn--sm" onClick={submit} disabled={saving}>
            {saving ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <div className="form">
        <div className="field">
          <label className="field__label" htmlFor="key-user">用户</label>
          <select
            id="key-user"
            className="input"
            value={form.userId}
            onChange={(event) => setForm({ ...form, userId: event.target.value })}
          >
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.username} · {user.email}
              </option>
            ))}
          </select>
        </div>
        <div className="form__row">
          <div className="field">
            <label className="field__label" htmlFor="key-provider">配置名称</label>
            <input
              id="key-provider"
              className="input"
              value={form.provider}
              onChange={(event) => setForm({ ...form, provider: event.target.value })}
              placeholder="我的 DeepSeek"
              maxLength={32}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="key-model">模型</label>
            <input
              id="key-model"
              className="input"
              value={form.model}
              onChange={(event) => setForm({ ...form, model: event.target.value })}
              placeholder="deepseek-flash"
            />
          </div>
        </div>
        <div className="field">
          <label className="field__label" htmlFor="key-base">Base URL</label>
          <input
            id="key-base"
            className="input"
            value={form.baseUrl}
            onChange={(event) => setForm({ ...form, baseUrl: event.target.value })}
            placeholder="https://api.deepseek.com/v1"
          />
        </div>
        <div className="form__row">
          <div className="field">
            <label className="field__label" htmlFor="key-secret">API Key</label>
            <input
              id="key-secret"
              className="input"
              type="password"
              value={form.apiKey}
              onChange={(event) => setForm({ ...form, apiKey: event.target.value })}
              placeholder="sk-…"
              autoComplete="off"
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="key-context">上下文长度</label>
            <input
              id="key-context"
              className="input"
              inputMode="numeric"
              value={form.contextLength ?? ''}
              onChange={(event) =>
                setForm({ ...form, contextLength: Number(event.target.value) || null })
              }
              placeholder="1000000"
            />
          </div>
        </div>
        {error ? <p className="field__error" role="alert">{error}</p> : null}
      </div>
    </Modal>
  )
}

function QuotaDialog({
  user,
  onClose,
  onConfirm,
}: {
  user: AdminUser
  onClose: () => void
  onConfirm: (plan: Plan, quotaTotal: number) => Promise<void>
}) {
  const [plan, setPlan] = useState<Plan>(user.plan)
  const [quotaTotal, setQuotaTotal] = useState(String(user.quotaTotal))
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleConfirm() {
    const total = Number(quotaTotal)
    if (!Number.isInteger(total) || total < 0 || total > 1_000_000) {
      setError('请输入 0 到 1000000 之间的整数。')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      await onConfirm(plan, total)
    } catch (err) {
      setError(describeError(err, '额度更新失败，请稍后再试。'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title={`调整 ${user.username} 的额度`}
      description="额度每月自动重置一次；已用次数会保留到周期结束。"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="button" className="btn btn--primary" onClick={handleConfirm} disabled={submitting}>
            {submitting ? '正在保存…' : '保存额度'}
          </button>
        </>
      }
    >
      <label className="field__label" htmlFor="quota-plan">
        会员等级
      </label>
      <select
        id="quota-plan"
        className="input"
        value={plan}
        onChange={(event) => setPlan(event.target.value as Plan)}
      >
        <option value="FREE">FREE · 免费</option>
        <option value="PRO">PRO · 高级</option>
        <option value="VIP">VIP · 贵宾</option>
        <option value="ADMIN">ADMIN · 管理</option>
      </select>
      <div style={{ height: 12 }} />
      <label className="field__label" htmlFor="quota-total">
        每月聊天次数
      </label>
      <input
        id="quota-total"
        className="input"
        type="number"
        min={0}
        max={1_000_000}
        step={1}
        value={quotaTotal}
        onChange={(event) => {
          setQuotaTotal(event.target.value)
          setError(null)
        }}
      />
      <p className="field__meta">
        当前已用 {user.quotaUsed} 次，剩余 {user.quotaRemaining} 次
      </p>
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
    </Modal>
  )
}

function BanDialog({
  user,
  onClose,
  onConfirm,
}: {
  user: AdminUser
  onClose: () => void
  onConfirm: (reason: string) => Promise<void>
}) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleConfirm() {
    const trimmed = reason.trim()
    if (!trimmed) {
      setError('请填写封禁原因后再提交。')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      await onConfirm(trimmed)
    } catch (err) {
      setError(describeError(err, '封禁失败，请稍后再试。'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title={`封禁 ${user.username}`}
      description="封禁后该账号将无法使用云端服务，原因会记入审计日志。"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            type="button"
            className="btn btn--danger"
            onClick={handleConfirm}
            disabled={submitting}
          >
            {submitting ? '正在封禁…' : '确认封禁'}
          </button>
        </>
      }
    >
      <label className="field__label" htmlFor="ban-reason">
        封禁原因<span className="field__hint">必填</span>
      </label>
      <textarea
        id="ban-reason"
        className="input input--area"
        rows={4}
        maxLength={200}
        placeholder="例如：多次发布违规内容"
        value={reason}
        onChange={(event) => {
          setReason(event.target.value)
          setError(null)
        }}
        aria-invalid={Boolean(error)}
      />
      <div className="field__meta">
        <span>{reason.trim().length} / 200</span>
      </div>
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
    </Modal>
  )
}
