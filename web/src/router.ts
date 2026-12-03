import { useSyncExternalStore } from 'react'

/** 极简 hash 路由：#/  #/login  #/console  #/admin */

export const ROUTES = ['/', '/login', '/console', '/admin'] as const
export type RoutePath = (typeof ROUTES)[number]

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
