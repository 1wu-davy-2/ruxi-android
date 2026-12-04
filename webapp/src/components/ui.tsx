import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react'
import { ChevronLeft, X } from 'lucide-react'
import { formatTokens, percent } from '../lib/format'

export function AppBar({
  title,
  subtitle,
  onBack,
  actions,
  bordered = false,
}: {
  title?: string
  subtitle?: string
  onBack?: () => void
  actions?: ReactNode
  bordered?: boolean
}) {
  return (
    <header className={`appbar${bordered ? ' appbar--bordered' : ''}`}>
      <div className="appbar__side appbar__side--left">
        {onBack ? (
          <button type="button" className="icon-btn" onClick={onBack} aria-label="返回">
            <ChevronLeft size={24} strokeWidth={2} />
          </button>
        ) : null}
      </div>
      <div>
        {title ? <h1 className="appbar__title">{title}</h1> : null}
        {subtitle ? <span className="appbar__sub">{subtitle}</span> : null}
      </div>
      <div className="appbar__side">{actions}</div>
    </header>
  )
}

export function Page({
  children,
  flush = false,
  className = '',
}: {
  children: ReactNode
  flush?: boolean
  className?: string
}) {
  return (
    <div className={`page page-enter${flush ? ' page--flush' : ''} ${className}`.trim()}>
      {children}
    </div>
  )
}

export function Avatar({
  name,
  size = 'md',
}: {
  name: string
  size?: 'sm' | 'md' | 'lg'
}) {
  const cls = size === 'sm' ? ' avatar--sm' : size === 'lg' ? ' avatar--lg' : ''
  const first = Array.from(name.trim())[0] ?? '·'
  return (
    <span className={`avatar${cls}`} aria-hidden="true">
      {first}
    </span>
  )
}

export function Meter({
  used,
  limit,
  threshold,
  compact = false,
}: {
  used: number
  limit: number
  threshold: number
  compact?: boolean
}) {
  const ratio = percent(used, limit)
  const level = ratio >= threshold ? 'danger' : ratio >= threshold * 0.8 ? 'warn' : 'normal'
  const fillClass =
    level === 'danger' ? ' meter__fill--danger' : level === 'warn' ? ' meter__fill--warn' : ''

  return (
    <div className="meter">
      <div className="between">
        <span className="meta mono">
          ctx ~{Math.round(ratio * 100)}%{level !== 'normal' ? ' · 接近阈值' : ''}
        </span>
        <span className="meta mono">
          {formatTokens(used)} / {formatTokens(limit)}
        </span>
      </div>
      <div
        className="meter__track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={used}
        aria-label="上下文使用量"
      >
        <div
          className={`meter__fill${fillClass}`}
          style={{ width: `${Math.max(1.5, ratio * 100)}%` }}
        />
      </div>
      {compact ? null : (
        <span className="meta">
          {ratio >= threshold
            ? `已达到 ${(threshold * 100).toFixed(0)}% 阈值，可以压缩`
            : `阈值 ${(threshold * 100).toFixed(0)}% · 当前无需压缩`}
        </span>
      )}
    </div>
  )
}

export function SwitchRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string
  description?: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <div className="between" style={{ padding: '10px 0' }}>
      <div className="grow">
        <div className="h3">{label}</div>
        {description ? <div className="meta" style={{ marginTop: 2 }}>{description}</div> : null}
      </div>
      <button
        type="button"
        className="switch"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
      >
        <span className="switch__thumb" />
      </button>
    </div>
  )
}

export function Empty({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode
  title: string
  body: string
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <div className="empty__icon">{icon}</div>
      <div className="h2">{title}</div>
      <p className="small" style={{ maxWidth: 280 }}>{body}</p>
      {action}
    </div>
  )
}

export function Sheet({
  open,
  title,
  description,
  onClose,
  children,
  footer,
}: {
  open: boolean
  title: string
  description?: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}) {
  const [dragY, setDragY] = useState(0)
  const startY = useRef<number | null>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => {
    if (!open) setDragY(0)
  }, [open])

  if (!open) return null

  return (
    <>
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <section
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{
          transform: dragY ? `translateY(${dragY}px)` : undefined,
          transition: startY.current === null ? 'transform 220ms cubic-bezier(0,0,0.2,1)' : 'none',
        }}
      >
        <div
          className="sheet__handle"
          onPointerDown={(event) => {
            startY.current = event.clientY
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={(event) => {
            if (startY.current === null) return
            setDragY(Math.max(0, event.clientY - startY.current))
          }}
          onPointerUp={() => {
            if (dragY > 90) onClose()
            else setDragY(0)
            startY.current = null
          }}
          onPointerCancel={() => {
            setDragY(0)
            startY.current = null
          }}
        />
        <div className="between" style={{ marginBottom: 8 }}>
          <div className="grow">
            <h2 className="h2">{title}</h2>
            {description ? <p className="meta" style={{ marginTop: 4 }}>{description}</p> : null}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={22} />
          </button>
        </div>
        <div className="sheet__body">{children}</div>
        {footer ? <div style={{ paddingTop: 12 }}>{footer}</div> : null}
      </section>
    </>
  )
}

export function Dialog({
  open,
  title,
  description,
  onClose,
  children,
  footer,
}: {
  open: boolean
  title: string
  description?: string
  onClose: () => void
  children?: ReactNode
  footer?: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <>
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <h2 className="h2">{title}</h2>
        {description ? <p className="small" style={{ marginTop: 8 }}>{description}</p> : null}
        {children ? <div style={{ marginTop: 14 }}>{children}</div> : null}
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
          {footer}
        </div>
      </div>
    </>
  )
}

export function PrimaryButton({
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="btn btn--primary btn--block" {...props}>
      {children}
    </button>
  )
}
