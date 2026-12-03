import type { Gender, UserStatus } from './api'

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
export const PHONE_RE = /^1[3-9]\d{9}$/

export const GENDER_LABEL: Record<Gender, string> = {
  MALE: '男',
  FEMALE: '女',
  OTHER: '其他',
}

export const STATUS_LABEL: Record<UserStatus, string> = {
  ACTIVE: '正常',
  BANNED: '已封禁',
}

export const ACTION_LABEL: Record<string, string> = {
  USER_BAN: '封禁用户',
  USER_UNBAN: '解封用户',
  BAN_USER: '封禁用户',
  UNBAN_USER: '解封用户',
  ADMIN_LOGIN: '管理员登录',
  ADMIN_LOGOUT: '管理员登出',
  ADMIN_PASSWORD_CHANGED: '修改管理员密码',
  USER_REGISTER: '用户注册',
  USER_LOGIN: '用户登录',
}

/** 审计 detail 可能是对象，压成一行可读文本用于悬浮提示 */
export function detailText(detail: unknown): string | undefined {
  if (detail === null || detail === undefined || detail === '') return undefined
  if (typeof detail === 'string') return detail
  if (typeof detail === 'number' || typeof detail === 'boolean') return String(detail)
  if (typeof detail === 'object') {
    const entries = Object.entries(detail as Record<string, unknown>).filter(
      ([, value]) => value !== null && value !== undefined && value !== '',
    )
    if (entries.length === 0) return undefined
    return entries
      .map(([key, value]) => `${key}：${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
      .join(' · ')
  }
  return undefined
}

export function actionLabel(action: string): string {
  return ACTION_LABEL[action] ?? action
}

/** 计算是否已满 18 周岁（按本地时区的自然日比较） */
export function isAdult(birthDate: string, reference: Date = new Date()): boolean {
  if (!birthDate) return false
  const born = new Date(`${birthDate}T00:00:00`)
  if (Number.isNaN(born.getTime())) return false
  let age = reference.getFullYear() - born.getFullYear()
  const monthDiff = reference.getMonth() - born.getMonth()
  if (monthDiff < 0 || (monthDiff === 0 && reference.getDate() < born.getDate())) {
    age -= 1
  }
  return age >= 18
}

export function todayISO(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

function parseDate(value: string): Date | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatDate(value: string): string {
  const date = parseDate(value)
  if (!date) return value || '—'
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function formatDateTime(value: string): string {
  const date = parseDate(value)
  if (!date) return value || '—'
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hour = String(date.getHours()).padStart(2, '0')
  const minute = String(date.getMinutes()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day} ${hour}:${minute}`
}

export function maskPhone(phone: string): string {
  return phone.length === 11 ? `${phone.slice(0, 3)}****${phone.slice(7)}` : phone
}
