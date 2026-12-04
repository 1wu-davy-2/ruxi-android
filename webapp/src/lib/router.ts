import { useEffect, useState } from 'react'

export type Route =
  | { name: 'chats' }
  | { name: 'chat'; id: string }
  | { name: 'presets' }
  | { name: 'preset-new' }
  | { name: 'preset-edit'; id: string }
  | { name: 'import' }
  | { name: 'me' }
  | { name: 'settings' }
  | { name: 'auth'; mode: 'login' | 'register' | 'forgot' }
  | { name: 'onboarding' }

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '').replace(/^\/+/, '')
  const parts = path.split('/').filter(Boolean)

  if (parts.length === 0) return { name: 'chats' }
  if (parts[0] === 'chat' && parts[1]) return { name: 'chat', id: parts[1] }
  if (parts[0] === 'presets') {
    if (parts[1] === 'new') return { name: 'preset-new' }
    if (parts[1] && parts[2] === 'edit') return { name: 'preset-edit', id: parts[1] }
    return { name: 'presets' }
  }
  if (parts[0] === 'import') return { name: 'import' }
  if (parts[0] === 'me') return { name: 'me' }
  if (parts[0] === 'settings') return { name: 'settings' }
  if (parts[0] === 'onboarding') return { name: 'onboarding' }
  if (parts[0] === 'auth') {
    const mode = parts[1]
    if (mode === 'register' || mode === 'forgot') return { name: 'auth', mode }
    return { name: 'auth', mode: 'login' }
  }
  return { name: 'chats' }
}

export function routeHash(route: Route): string {
  switch (route.name) {
    case 'chats':
      return '#/chats'
    case 'chat':
      return `#/chat/${route.id}`
    case 'presets':
      return '#/presets'
    case 'preset-new':
      return '#/presets/new'
    case 'preset-edit':
      return `#/presets/${route.id}/edit`
    case 'import':
      return '#/import'
    case 'me':
      return '#/me'
    case 'settings':
      return '#/settings'
    case 'auth':
      return `#/auth/${route.mode}`
    case 'onboarding':
      return '#/onboarding'
    default:
      return '#/chats'
  }
}

export function navigate(route: Route, options: { replace?: boolean } = {}) {
  const hash = routeHash(route)
  if (window.location.hash === hash) return
  if (options.replace) {
    window.history.replaceState({ ruxi: true }, '', hash)
    window.dispatchEvent(new PopStateEvent('popstate'))
  } else {
    window.history.pushState({ ruxi: true }, '', hash)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }
}

export function goBack(fallback: Route = { name: 'chats' }) {
  if (window.history.length > 1) {
    window.history.back()
  } else {
    navigate(fallback, { replace: true })
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash))

  useEffect(() => {
    let lastHash = window.location.hash
    const sync = () => {
      if (window.location.hash === lastHash) return
      lastHash = window.location.hash
      setRoute(parseRoute(lastHash))
    }
    window.addEventListener('popstate', sync)
    window.addEventListener('hashchange', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('hashchange', sync)
    }
  }, [])

  return route
}
