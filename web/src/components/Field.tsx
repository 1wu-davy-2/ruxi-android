import type { ReactNode } from 'react'

interface FieldProps {
  label: string
  htmlFor?: string
  /** 标签右侧的补充说明，如「需满 18 周岁」 */
  hint?: string
  error?: string
  /** 字段级提示，如「开发模式验证码：123456」 */
  note?: ReactNode
  className?: string
  children: ReactNode
}

export function Field({ label, htmlFor, hint, error, note, className, children }: FieldProps) {
  const classes = ['field', className].filter(Boolean).join(' ')
  const labelContent = (
    <>
      <span>{label}</span>
      {hint ? <span className="field__hint">{hint}</span> : null}
    </>
  )

  return (
    <div className={classes}>
      {htmlFor ? (
        <label className="field__label" htmlFor={htmlFor}>
          {labelContent}
        </label>
      ) : (
        <span className="field__label">{labelContent}</span>
      )}
      {children}
      {note ? <div className="field__note">{note}</div> : null}
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
