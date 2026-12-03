import type { ReactNode } from 'react'

type Tone = 'error' | 'warn' | 'ok'

interface AlertProps {
  tone?: Tone
  title?: string
  children?: ReactNode
  className?: string
}

export function Alert({ tone = 'error', title, children, className }: AlertProps) {
  const classes = ['alert', `alert--${tone}`, className].filter(Boolean).join(' ')
  return (
    <div className={classes} role={tone === 'error' ? 'alert' : 'status'}>
      <span className="alert__mark" aria-hidden="true" />
      <div className="alert__body">
        {title ? <strong className="alert__title">{title}</strong> : null}
        {children ? <div className="alert__text">{children}</div> : null}
      </div>
    </div>
  )
}
