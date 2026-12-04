import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Eye, EyeOff, Sparkles } from 'lucide-react'
import { AppBar, Page } from '../components/ui'
import { useApp } from '../store/AppStore'
import { navigate } from '../lib/router'
import * as api from '../lib/api'

type Mode = 'login' | 'register' | 'forgot'

export function AuthPage({ mode }: { mode: Mode }) {
  const { settings, signInCloud, signInDemo, showToast, patchSettings } = useApp()
  const [tab, setTab] = useState<Mode>(mode)
  const [nickname, setNickname] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [adult, setAdult] = useState(false)
  const [visible, setVisible] = useState(false)
  const [sending, setSending] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setTab(mode)
    setError(null)
  }, [mode])

  useEffect(() => {
    if (seconds <= 0) return
    const timer = window.setTimeout(() => setSeconds((value) => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [seconds])

  const title = useMemo(() => {
    if (tab === 'register') return '创建账号'
    if (tab === 'forgot') return '重设密码'
    return '欢迎回来'
  }, [tab])

  function switchTab(next: Mode) {
    setTab(next)
    setError(null)
    navigate({ name: 'auth', mode: next }, { replace: true })
  }

  async function handleSendCode() {
    if (!email.includes('@')) {
      setError('先填写邮箱，再获取验证码')
      return
    }
    setSending(true)
    setError(null)
    try {
      const result = await api.sendCode(
        settings.apiBase,
        email.trim(),
        tab === 'register' ? 'REGISTER' : tab === 'forgot' ? 'RESET' : 'LOGIN',
      )
      setSeconds(60)
      showToast(result.devCode ? `验证码（调试）：${result.devCode}` : '验证码已发送，请查收邮箱')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSending(false)
    }
  }

  function validate(): string | null {
    if (tab === 'register') {
      if (!adult) return '请先确认你已经成年'
      if (!nickname.trim()) return '请填写昵称'
      if (!phone.trim()) return '请填写手机号'
      if (password.length < 8 || password.length > 20) return '密码需为 8–20 位'
      if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) return '密码需同时包含字母和数字'
      if (password !== confirm) return '两次输入的密码不一致'
      if (!email.includes('@')) return '请填写邮箱'
      if (!/^\d{8}$/.test(code)) return '请输入 8 位验证码'
      return null
    }
    if (tab === 'forgot') {
      if (!email.includes('@')) return '请填写注册邮箱'
      if (!/^\d{8}$/.test(code)) return '请输入 8 位验证码'
      if (password.length < 8) return '新密码至少 8 位'
      if (password !== confirm) return '两次输入的密码不一致'
      return null
    }
    if (!email.trim()) return '请填写邮箱或手机号'
    if (!password) return '请填写密码'
    return null
  }

  async function handleSubmit() {
    const problem = validate()
    if (problem) {
      setError(problem)
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      if (tab === 'register') {
        await api.register(settings.apiBase, {
          username: nickname.trim(),
          phone: phone.trim(),
          email: email.trim(),
          password,
          code,
          adultConfirmed: adult,
        })
        const data = await api.login(settings.apiBase, email.trim(), password)
        patchSettings({ userName: data.user.username })
      } else if (tab === 'forgot') {
        await api.resetPassword(settings.apiBase, email.trim(), code, password)
      } else {
        await signInCloud(email.trim(), password)
      }
      showToast('已登录')
      navigate({ name: 'chats' }, { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDemo() {
    await signInDemo()
    navigate({ name: 'chats' }, { replace: true })
  }

  const emailField = (
    <label className="field">
      <span className="field__label">{tab === 'login' ? '邮箱或手机号' : '邮箱'}</span>
      <input
        className="input"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder="you@example.com"
        inputMode={tab === 'login' ? 'text' : 'email'}
        autoComplete="email"
      />
    </label>
  )

  return (
    <div className="screen">
      <AppBar />
      <Page>
        <div style={{ paddingTop: 22 }}>
          <p className="eyebrow">RUXI</p>
          <h1 className="display">入戏</h1>
          <p className="body" style={{ marginTop: 10, maxWidth: 300 }}>
            一步入戏，慢慢来。你的预设、对话和偏好都留在这台设备上。
          </p>
        </div>

        <div className="segmented" style={{ marginTop: 26 }} role="tablist" aria-label="账号操作">
          {(['login', 'register', 'forgot'] as Mode[]).map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={tab === item}
              onClick={() => switchTab(item)}
            >
              {item === 'login' ? '登录' : item === 'register' ? '注册' : '找回密码'}
            </button>
          ))}
        </div>

        <div className="card" style={{ marginTop: 16 }}>
          <h2 className="h2">{title}</h2>
          <p className="meta" style={{ marginTop: 6 }}>
            {tab === 'register'
              ? '按顺序填写，验证码为 8 位数字'
              : tab === 'forgot'
                ? '通过注册邮箱重设密码'
                : '使用邮箱或手机号登录'}
          </p>

          <form
            className="stack stack-3"
            style={{ marginTop: 18 }}
            onSubmit={(event) => {
              event.preventDefault()
              void handleSubmit()
            }}
          >
            {tab === 'login' ? emailField : null}

            {tab === 'register' ? (
              <label className="field">
                <span className="field__label">昵称</span>
                <input
                  className="input"
                  value={nickname}
                  onChange={(event) => setNickname(event.target.value)}
                  placeholder="你想被怎么称呼"
                  autoComplete="nickname"
                  maxLength={24}
                />
              </label>
            ) : null}

            {tab === 'register' ? (
              <label className="field">
                <span className="field__label">手机号</span>
                <input
                  className="input"
                  inputMode="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="13800000000"
                  autoComplete="tel"
                  maxLength={32}
                />
              </label>
            ) : null}

            {tab !== 'forgot' ? (
              <label className="field">
                <span className="field__label">密码</span>
                <div style={{ position: 'relative' }}>
                  <input
                    className="input"
                    type={visible ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={tab === 'register' ? '8–20 位，含字母和数字' : '输入密码'}
                    autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
                    maxLength={20}
                    style={{ paddingRight: 52 }}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ position: 'absolute', right: 4, top: 3 }}
                    onClick={() => setVisible((value) => !value)}
                    aria-label={visible ? '隐藏密码' : '显示密码'}
                  >
                    {visible ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </div>
              </label>
            ) : null}

            {tab === 'register' || tab === 'forgot' ? (
              <label className="field">
                <span className="field__label">确认密码</span>
                <input
                  className="input"
                  type={visible ? 'text' : 'password'}
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  placeholder="再输入一次"
                  autoComplete="new-password"
                  maxLength={20}
                />
              </label>
            ) : null}

            {tab !== 'login' ? emailField : null}

            {tab !== 'login' ? (
              <div className="field">
                <span className="field__label">验证码</span>
                <div className="row">
                  <input
                    className="input grow mono"
                    inputMode="numeric"
                    value={code}
                    onChange={(event) =>
                      setCode(event.target.value.replace(/\D/g, '').slice(0, 8))
                    }
                    placeholder="8 位数字"
                    style={{ letterSpacing: code ? '0.28em' : 'normal' }}
                  />
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={handleSendCode}
                    disabled={sending || seconds > 0}
                    style={{ flex: 'none', minWidth: 118 }}
                  >
                    {sending ? '发送中…' : seconds > 0 ? `${seconds}s 后重发` : '获取验证码'}
                  </button>
                </div>
              </div>
            ) : null}

            {tab === 'register' ? (
              <label
                className="row"
                style={{ alignItems: 'flex-start', gap: 10, cursor: 'pointer', paddingTop: 2 }}
              >
                <input
                  type="checkbox"
                  checked={adult}
                  onChange={(event) => setAdult(event.target.checked)}
                  style={{ width: 22, height: 22, marginTop: 1, accentColor: 'var(--rose)' }}
                />
                <span className="small" style={{ color: 'var(--text-2)' }}>
                  我已确认年满 18 周岁，并阅读过使用边界与安全词说明
                </span>
              </label>
            ) : null}

            {error ? (
              <p className="field__error" role="alert">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              className="btn btn--primary btn--block"
              disabled={submitting}
              style={{ marginTop: 4 }}
            >
              {submitting ? '请稍候…' : tab === 'register' ? '创建账号' : tab === 'forgot' ? '重设并登录' : '登录'}
              <ArrowRight size={18} />
            </button>
          </form>
        </div>

        <div style={{ marginTop: 18 }}>
          <button type="button" className="btn btn--ghost btn--block" onClick={handleDemo}>
            <Sparkles size={18} />
            先看看界面（本地体验）
          </button>
          <p className="meta" style={{ textAlign: 'center', marginTop: 10 }}>
            本地体验不会连接云端，数据只保存在这台设备
          </p>
        </div>
      </Page>
    </div>
  )
}
