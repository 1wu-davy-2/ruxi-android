import { useState, type FormEvent } from 'react'
import { api, describeError, type Gender } from '../api'
import { Alert } from '../components/Alert'
import { BrandPanel } from '../components/BrandPanel'
import { Field } from '../components/Field'
import { useVerificationCode } from '../hooks/useVerificationCode'
import { navigate } from '../router'
import { useSession } from '../session'
import { EMAIL_RE, PHONE_RE, isAdult, todayISO } from '../utils'

type FieldKey = 'username' | 'phone' | 'email' | 'gender' | 'birthDate' | 'code'
type Errors = Partial<Record<FieldKey, string>>

const GENDER_OPTIONS: Array<{ value: Gender; label: string }> = [
  { value: 'MALE', label: '男' },
  { value: 'FEMALE', label: '女' },
  { value: 'OTHER', label: '其他' },
]

const EMPTY_FORM = {
  username: '',
  phone: '',
  email: '',
  gender: 'OTHER' as Gender,
  birthDate: '',
  code: '',
}

type FormState = typeof EMPTY_FORM

export function HomePage() {
  const { signIn } = useSession()
  const { seconds, sending, devCode, notice, send, canSend } = useVerificationCode()
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [errors, setErrors] = useState<Errors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  function update(patch: Partial<FormState>) {
    setForm((prev) => ({ ...prev, ...patch }))
    setErrors((prev) => {
      const next: Errors = { ...prev }
      for (const key of Object.keys(patch)) delete next[key as FieldKey]
      return next
    })
  }

  function validateIdentity(): Errors {
    const next: Errors = {}
    if (!EMAIL_RE.test(form.email.trim())) next.email = '请输入有效的邮箱地址。'
    if (!form.birthDate) next.birthDate = '请选择出生日期，我们需要确认你已满 18 周岁。'
    else if (!isAdult(form.birthDate)) next.birthDate = '未满 18 周岁，无法注册。'
    return next
  }

  async function handleSendCode() {
    setFormError(null)
    const next = validateIdentity()
    setErrors((prev) => ({ ...prev, ...next }))
    if (Object.keys(next).length > 0) return

    const result = await send({
      email: form.email.trim(),
      birthDate: form.birthDate,
      purpose: 'REGISTER',
    })
    if (!result.ok) setFormError(result.message ?? '验证码发送失败，请稍后再试。')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    const next: Errors = validateIdentity()
    if (form.username.trim().length < 2 || form.username.trim().length > 20) {
      next.username = '用户名需为 2–20 个字符。'
    }
    if (!PHONE_RE.test(form.phone.trim())) next.phone = '请输入 11 位手机号。'
    if (!/^\d{8}$/.test(form.code.trim())) next.code = '请输入 8 位验证码。'

    setErrors(next)
    if (Object.keys(next).length > 0) return

    setSubmitting(true)
    try {
      const payload = await api.register({
        username: form.username.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        gender: form.gender,
        birthDate: form.birthDate,
        code: form.code.trim(),
      })
      signIn(payload)
      navigate('/console')
    } catch (error) {
      setFormError(describeError(error, '注册失败，请检查填写内容后重试。'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="landing">
      <BrandPanel />

      <section className="card card--form" aria-labelledby="register-title">
        <header className="card__head">
          <p className="eyebrow eyebrow--sm">创建账号</p>
          <h2 className="card__title" id="register-title">
            注册入戏
          </h2>
          <p className="card__sub">一次填写，长期有效。邮箱用于接收验证码，手机号仅作账号资料。</p>
        </header>

        <form className="form" onSubmit={handleSubmit} noValidate>
          <Field label="用户名" htmlFor="reg-username" error={errors.username}>
            <input
              id="reg-username"
              name="username"
              className="input"
              type="text"
              autoComplete="username"
              placeholder="2–20 个字符"
              maxLength={20}
              value={form.username}
              onChange={(event) => update({ username: event.target.value })}
              aria-invalid={Boolean(errors.username)}
            />
          </Field>

          <div className="form__row">
            <Field label="手机号" htmlFor="reg-phone" error={errors.phone}>
              <input
                id="reg-phone"
                name="phone"
                className="input"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="11 位手机号"
                maxLength={11}
                value={form.phone}
                onChange={(event) => update({ phone: event.target.value.replace(/\s/g, '') })}
                aria-invalid={Boolean(errors.phone)}
              />
            </Field>

            <Field label="邮箱" htmlFor="reg-email" error={errors.email}>
              <input
                id="reg-email"
                name="email"
                className="input"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={form.email}
                onChange={(event) => update({ email: event.target.value })}
                aria-invalid={Boolean(errors.email)}
              />
            </Field>
          </div>

          <Field label="性别" hint="用于角色体验">
            <div className="segmented" role="radiogroup" aria-label="性别">
              {GENDER_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={form.gender === option.value}
                  className={
                    form.gender === option.value ? 'segmented__item is-active' : 'segmented__item'
                  }
                  onClick={() => update({ gender: option.value })}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </Field>

          <Field
            label="出生日期"
            htmlFor="reg-birth"
            hint="需满 18 周岁"
            error={errors.birthDate}
          >
            <input
              id="reg-birth"
              name="birthDate"
              className="input"
              type="date"
              autoComplete="bday"
              max={todayISO()}
              value={form.birthDate}
              onChange={(event) => update({ birthDate: event.target.value })}
              aria-invalid={Boolean(errors.birthDate)}
            />
          </Field>

          <Field
            label="验证码"
            htmlFor="reg-code"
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
                id="reg-code"
                name="code"
                className="input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="8 位验证码"
                maxLength={6}
                value={form.code}
                onChange={(event) => update({ code: event.target.value.replace(/\D/g, '') })}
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
            {submitting ? '正在创建账号…' : '完成注册'}
          </button>

          <p className="legal">
            继续即表示你已年满 18 周岁。账号仅限本人使用，请勿与他人共享登录凭证。
          </p>
        </form>

        <p className="card__foot">
          已经有账号？
          <a
            className="textlink"
            href="#/login"
            onClick={(event) => {
              event.preventDefault()
              navigate('/login')
            }}
          >
            去登录
          </a>
        </p>
      </section>
    </div>
  )
}
