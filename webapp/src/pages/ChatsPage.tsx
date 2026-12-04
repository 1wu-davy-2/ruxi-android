import { useEffect, useMemo, useState } from 'react'
import { MessageSquarePlus, Search, X } from 'lucide-react'
import { AppBar, Avatar, Empty, Page } from '../components/ui'
import { useApp } from '../store/AppStore'
import { messagesFor } from '../lib/db'
import { navigate } from '../lib/router'
import { dayLabel, formatTime, preview } from '../lib/format'
import type { Message } from '../lib/types'

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 6) return '还没睡'
  if (hour < 12) return '早上好'
  if (hour < 18) return '下午好'
  return '晚上好'
}

export function ChatsPage() {
  const { chats, presets, settings, session } = useApp()
  const [lastMessages, setLastMessages] = useState<Record<string, Message | undefined>>({})
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const entries = await Promise.all(
        chats.map(async (chat) => {
          const messages = await messagesFor(chat.id)
          return [chat.id, messages[messages.length - 1]] as const
        }),
      )
      if (!cancelled) setLastMessages(Object.fromEntries(entries))
    })()
    return () => {
      cancelled = true
    }
  }, [chats])

  const presetById = useMemo(
    () => new Map(presets.map((preset) => [preset.id, preset])),
    [presets],
  )

  const visible = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return chats
    return chats.filter((chat) => {
      const preset = presetById.get(chat.presetId)
      const last = lastMessages[chat.id]?.content ?? ''
      return (
        chat.title.toLowerCase().includes(keyword) ||
        (preset?.tagline ?? '').toLowerCase().includes(keyword) ||
        last.toLowerCase().includes(keyword)
      )
    })
  }, [chats, query, presetById, lastMessages])

  const name =
    settings.userName ||
    (session.mode === 'cloud' ? session.user.username : session.mode === 'demo' ? '访客' : '')

  return (
    <div className="screen">
      <AppBar
        title="聊天"
        actions={
          <>
            <button
              type="button"
              className="icon-btn"
              aria-label={searching ? '关闭搜索' : '搜索'}
              onClick={() => {
                setSearching((value) => !value)
                setQuery('')
              }}
            >
              {searching ? <X size={22} /> : <Search size={22} />}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="新建对话"
              onClick={() => navigate({ name: 'presets' }, { replace: true })}
            >
              <MessageSquarePlus size={22} />
            </button>
          </>
        }
      />

      <Page>
        {searching ? (
          <input
            className="input"
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索角色或消息"
            aria-label="搜索对话"
          />
        ) : null}

        {!searching ? (
          <div className="stack" style={{ marginBottom: 22 }}>
            <p className="eyebrow">{session.mode === 'demo' ? '本地体验' : '云端已同步'}</p>
            <h1 className="h1">
              {greeting()}
              {name ? `，${name}` : ''}
            </h1>
            <p className="small" style={{ maxWidth: 320 }}>
              挑一段关系继续，或者去预设里找一张新卡。
            </p>
          </div>
        ) : null}

        {visible.length === 0 ? (
          <Empty
            icon={<MessageSquarePlus size={26} />}
            title={query ? '没有匹配的对话' : '还没有对话'}
            body={query ? '换个关键词试试。' : '去预设里挑一个角色，点开就能说第一句话。'}
            action={
              query ? null : (
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => navigate({ name: 'presets' })}
                >
                  去预设看看
                </button>
              )
            }
          />
        ) : (
          <div className="list stagger">
            {visible.map((chat, index) => {
              const preset = presetById.get(chat.presetId)
              const last = lastMessages[chat.id]
              const showDay =
                index === 0 || dayLabel(visible[index - 1].updatedAt) !== dayLabel(chat.updatedAt)

              return (
                <div key={chat.id}>
                  {showDay ? (
                    <div className="meta" style={{ padding: '6px 2px 8px', fontWeight: 600 }}>
                      {dayLabel(chat.updatedAt)}
                    </div>
                  ) : null}
                  <button
                    type="button"
                    className="list-row"
                    onClick={() => navigate({ name: 'chat', id: chat.id })}
                  >
                    <Avatar name={preset?.name ?? chat.title} />
                    <span className="grow">
                      <span className="between">
                        <span className="h3">{preset?.name ?? chat.title}</span>
                        <span className="meta mono">{formatTime(chat.updatedAt)}</span>
                      </span>
                      <span
                        className="small clamp-2"
                        style={{ display: 'block', marginTop: 3, color: 'var(--text-2)' }}
                      >
                        {last
                          ? `${last.role === 'user' ? '我：' : ''}${preview(last.content, 52)}`
                          : preset?.tagline || '还没有消息'}
                      </span>
                    </span>
                  </button>
                </div>
              )
            })}
          </div>
        )}

        {session.mode === 'demo' ? (
          <div className="card card--soft" style={{ marginTop: 22 }}>
            <div className="between">
              <div>
                <div className="h3">本地体验模式</div>
                <p className="meta" style={{ marginTop: 4 }}>
                  不会连接云端，也不消耗额度
                </p>
              </div>
              <button
                type="button"
                className="text-btn"
                onClick={() => navigate({ name: 'auth', mode: 'login' }, { replace: true })}
              >
                连接账号
              </button>
            </div>
          </div>
        ) : null}
      </Page>
    </div>
  )
}
