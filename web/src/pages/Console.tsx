import { useEffect, useState } from 'react'
import { api, describeError, type User } from '../api'
import { Alert } from '../components/Alert'
import { LoadingBlock } from '../components/States'
import { navigate } from '../router'
import { useSession } from '../session'
import { GENDER_LABEL, STATUS_LABEL, formatDate } from '../utils'

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 6) return '夜深了'
  if (hour < 12) return '早上好'
  if (hour < 18) return '下午好'
  return '晚上好'
}

export function ConsolePage() {
  const { user, loading, signOut, replaceUser } = useSession()
  const [fresh, setFresh] = useState<User | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [signingOut, setSigningOut] = useState(false)

  useEffect(() => {
    if (!loading && !user) navigate('/login', true)
  }, [loading, user])

  useEffect(() => {
    if (!user) return
    let alive = true
    api
      .me()
      .then((result) => {
        if (!alive) return
        setFresh(result.user)
        replaceUser(result.user)
        setError(null)
      })
      .catch((err) => {
        if (alive) setError(describeError(err, '账号信息刷新失败，以下为最近一次结果。'))
      })
    return () => {
      alive = false
    }
  }, [user?.id, replaceUser])

  if (loading) return <LoadingBlock label="正在恢复会话…" />
  if (!user) return null

  const account = fresh ?? user
  const banned = account.status === 'BANNED'

  async function handleSignOut() {
    setSigningOut(true)
    await signOut()
    navigate('/login', true)
  }

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <p className="eyebrow">控制台</p>
          <h1 className="page__title">
            {greeting()}，<span className="page__title-accent">{account.username}</span>
          </h1>
          <p className="page__sub">账号信息只在这里展示，不会出现在其它页面。</p>
        </div>
        <div className="page__actions">
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => navigate('/admin')}
          >
            管理端
          </button>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={handleSignOut}
            disabled={signingOut}
          >
            {signingOut ? '正在退出…' : '退出登录'}
          </button>
        </div>
      </header>

      {banned ? (
        <Alert tone="error" title="账号已被封禁">
          该账号目前处于封禁状态，无法使用云端服务。如需申诉，请联系管理员处理。
        </Alert>
      ) : null}

      {error ? <Alert tone="warn">{error}</Alert> : null}

      <section className="card" aria-labelledby="account-title">
        <header className="card__head card__head--row">
          <div>
            <h2 className="card__title card__title--sm" id="account-title">
              账号档案
            </h2>
            <p className="card__sub">注册于 {formatDate(account.createdAt)}</p>
          </div>
          <span className={banned ? 'status status--banned' : 'status status--active'}>
            <span className="status__dot" aria-hidden="true" />
            {STATUS_LABEL[account.status]}
          </span>
        </header>

        <dl className="kv-grid">
          <div className="kv">
            <dt>用户名</dt>
            <dd>{account.username}</dd>
          </div>
          <div className="kv">
            <dt>邮箱</dt>
            <dd>{account.email}</dd>
          </div>
          <div className="kv">
            <dt>手机号</dt>
            <dd>{account.phone}</dd>
          </div>
          <div className="kv">
            <dt>性别</dt>
            <dd>{GENDER_LABEL[account.gender] ?? account.gender}</dd>
          </div>
          <div className="kv">
            <dt>出生日期</dt>
            <dd>{formatDate(account.birthDate)}</dd>
          </div>
          <div className="kv">
            <dt>账号状态</dt>
            <dd>{STATUS_LABEL[account.status] ?? account.status}</dd>
          </div>
        </dl>

        <p className="card__note">
          登录凭证只保存在当前页面的内存里，关闭标签页或刷新后会自动重新核验。
        </p>
      </section>
    </div>
  )
}
