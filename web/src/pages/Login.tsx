import { useEffect, useState, type FormEvent } from 'react'
import { api, describeError } from '../api'
import { Alert } from '../components/Alert'
import { BrandPanel } from '../components/BrandPanel'
import { Field } from '../components/Field'
import { useVerificationCode } from '../hooks/useVerificationCode'
import { navigate } from '../router'
import { useSession } from '../session'
import { EMAIL_RE } from '../utils'

export function LoginPage() {
  const { user, loading, signIn } = useSession()
  const { seconds, sending, devCode, notice, send, canSend } = useVerificationCode()
  const [identifier, setIdentifier] = useState('')
  const [code, setCode] = useState('')
  const [errors, setErrors] = useState<{ identifier?: string; code?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!loading && user) navigate('/console', true)
  }, [loading, user])

  function validateIdentifier(): string | undefined {
    const value = identifier.trim()
    if (!value) return '请输入邮箱。'
    if (!EMAIL_RE.test(value)) return '请输入有效的邮箱地址。'
    return undefined
  }

  async function handleSendCode() {
    setFormError(null)
    const message = validateIdentifier()
    setErrors({ identifier: message })
    if (message) return

    const result = await send({
      email: identifier.trim(),
      birthDate: '',
      purpose: 'LOGIN',
    })
    if (!result.ok) setFormError(result.message ?? '验证码发送失败，请稍后再试。')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    const next: { identifier?: string; code?: string } = { identifier: validateIdentifier() }
    if (!/^\d{6}$/.test(code.trim())) next.code = '请输入 6 位验证码。'
    setErrors(next)
    if (next.identifier || next.code) return

    setSubmitting(true)
    try {
      const payload = await api.login({ identifier: identifier.trim(), code: code.trim() })
      signIn(payload)
      navigate('/console')
    } catch (error) {
      setFormError(describeError(error, '登录失败，请检查验证码后重试。'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="landing landing--login">
      <BrandPanel />

      <section className="card card--form" aria-labelledby="login-title">
        <header className="card__head">
          <p className="eyebrow eyebrow--sm">欢迎回来</p>
          <h2 className="card__title" id="login-title">
            登录入戏
          </h2>
          <p className="card__sub">用注册时的邮箱，收取一次性验证码即可进入。</p>
        </header>

        <form className="form" onSubmit={handleSubmit} noValidate>
          <Field
            label="邮箱"
            htmlFor="login-identifier"
            error={errors.identifier}
          >
            <input
              id="login-identifier"
              name="identifier"
              className="input"
              type="text"
              inputMode="email"
              autoComplete="username"
              placeholder="you@example.com"
              value={identifier}
              onChange={(event) => {
                setIdentifier(event.target.value)
                setErrors((prev) => ({ ...prev, identifier: undefined }))
              }}
              aria-invalid={Boolean(errors.identifier)}
            />
          </Field>

          <Field
            label="验证码"
            htmlFor="login-code"
            error={errors.code}
            note={
              notice || devCode ? (
                <>
                  {notice ? <span className="field__ok">{notice}</span> : null}
                  {devCode ? (
                    <span className="devcode">
                      开发模式验证码：<code>{devCode}</code>
                    </span>
                  ) : null}
                </>
              ) : null
            }
          >
            <div className="code-row">
              <input
                id="login-code"
                name="code"
                className="input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="6 位验证码"
                maxLength={6}
                value={code}
                onChange={(event) => {
                  setCode(event.target.value.replace(/\D/g, ''))
                  setErrors((prev) => ({ ...prev, code: undefined }))
                }}
                aria-invalid={Boolean(errors.code)}
              />
              <button
                type="button"
                className="btn btn--ghost btn--code"
                onClick={handleSendCode}
                disabled={!canSend}
              >
                {sending ? '发送中…' : seconds > 0 ? `${seconds}s 后重发` : '发送验证码'}
              </button>
            </div>
          </Field>

          {formError ? <Alert>{formError}</Alert> : null}

          <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
            {submitting ? '正在验证…' : '登录'}
          </button>
        </form>

        <p className="card__foot">
          还没有账号？
          <a
            className="textlink"
            href="#/"
            onClick={(event) => {
              event.preventDefault()
              navigate('/')
            }}
          >
            去注册
          </a>
        </p>
      </section>
    </div>
  )
}
