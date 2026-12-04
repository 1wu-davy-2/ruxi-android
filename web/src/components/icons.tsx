/**
 * 管理端内联图标集。
 * 不引入图标库依赖：管理端只有 6 个图标，内联 SVG 比多一个运行时依赖更划算。
 * 统一 20×20 视框、1.6 描边、currentColor 继承，随文字颜色走。
 */

type IconProps = {
  size?: number
  className?: string
}

function base(size: number, className?: string) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 20 20',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true,
  }
}

export function IconUsers({ size = 20, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="8" cy="6.5" r="2.8" />
      <path d="M2.8 16c0-2.6 2.3-4.4 5.2-4.4s5.2 1.8 5.2 4.4" />
      <path d="M14 4.2a2.6 2.6 0 0 1 0 5" />
      <path d="M15.2 11.8c1.4.5 2.4 1.7 2.4 3.2" />
    </svg>
  )
}

export function IconChat({ size = 20, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M3 8.4A4.4 4.4 0 0 1 7.4 4h5.2A4.4 4.4 0 0 1 17 8.4v1.8a4.4 4.4 0 0 1-4.4 4.4H8.6L4.4 17.2V14.1A4.4 4.4 0 0 1 3 10.9z" />
      <path d="M7.4 9.4h5.2" />
    </svg>
  )
}

export function IconKey({ size = 20, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="7" cy="12.6" r="3.4" />
      <path d="M9.6 10.4 16 4" />
      <path d="M13.4 6.6 15.4 8.6" />
      <path d="M15.2 4.8 17.2 6.8" />
    </svg>
  )
}

export function IconAudit({ size = 20, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M5 2.8h7.2L16 6.6V17a.8.8 0 0 1-.8.8H5a.8.8 0 0 1-.8-.8V3.6A.8.8 0 0 1 5 2.8z" />
      <path d="M12 2.9v3.9h3.9" />
      <path d="M7 11h6" />
      <path d="M7 13.9h4" />
    </svg>
  )
}

export function IconSearch({ size = 20, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="8.6" cy="8.6" r="4.8" />
      <path d="M12.2 12.2 16.4 16.4" />
    </svg>
  )
}

export function IconPlus({ size = 20, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M10 4.4v11.2" />
      <path d="M4.4 10h11.2" />
    </svg>
  )
}

export function IconSignOut({ size = 20, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M7.4 3.4H4.6a1.2 1.2 0 0 0-1.2 1.2v10.8a1.2 1.2 0 0 0 1.2 1.2h2.8" />
      <path d="M12.4 6.6 15.8 10l-3.4 3.4" />
      <path d="M15.8 10H7.6" />
    </svg>
  )
}

export function IconRefresh({ size = 20, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M16.2 8.4A6.4 6.4 0 1 0 16 12" />
      <path d="M16.4 3.6v4.8h-4.8" />
    </svg>
  )
}
