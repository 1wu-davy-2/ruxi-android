import { useSyncExternalStore } from 'react'

/**
 * 极简 hash 路由。
 * 管理端四个分区各自有独立 URL：/admin/users · /admin/conversations · /admin/keys · /admin/audit
 * 刷新、分享链接、浏览器后退都能回到正确分区。
 */

export const ADMIN_TABS = ['users', 'conversations', 'keys', 'audit'] as const
export type AdminTab = (typeof ADMIN_TABS)[number]

export const DEFAULT_ADMIN_TAB: AdminTab = 'users'

const listeners = new Set<() => void>()

function notify(): void {
  listeners.forEach((listener) => listener())
}

function readPath(): string {
  const raw = window.location.hash.replace(/^#/, '')
  if (!raw) return '/'
  const path = raw.split('?')[0] ?? '/'
  return path === '' ? '/' : path
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback)
  window.addEventListener('hashchange', callback)
  return () => {
    listeners.delete(callback)
    window.removeEventListener('hashchange', callback)
  }
}

export function useRoute(): string {
  return useSyncExternalStore(subscribe, readPath, () => '/')
}

export function navigate(to: string, replace = false): void {
  const target = `#${to}`
  if (window.location.hash === target) {
    notify()
    return
  }
  if (replace) {
    window.history.replaceState(null, '', target)
    notify()
  } else {
    window.location.hash = to
  }
}

/** 从任意路径解析管理端分区，非管理端路径返回默认分区 */
export function parseAdminTab(path: string): AdminTab {
  if (!path.startsWith('/admin')) return DEFAULT_ADMIN_TAB
  const segment = path.replace(/^\/admin\/?/, '').split('/')[0] ?? ''
  return (ADMIN_TABS as readonly string[]).includes(segment)
    ? (segment as AdminTab)
    : DEFAULT_ADMIN_TAB
}

export function adminPath(tab: AdminTab): string {
  return `/admin/${tab}`
}
