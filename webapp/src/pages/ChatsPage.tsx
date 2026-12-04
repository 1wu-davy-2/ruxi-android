import { useEffect, useMemo, useRef, useState } from 'react'
import { MessageSquarePlus, Pencil, Search, Trash2, X } from 'lucide-react'
import { AppBar, Avatar, Dialog, Empty, Page, Sheet } from '../components/ui'
import { useApp } from '../store/AppStore'
import { messagesFor } from '../lib/db'
import { navigate } from '../lib/router'
import { dayLabel, formatTime, preview } from '../lib/format'
import type { Chat, Message } from '../lib/types'

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 6) return '还没睡'
  if (hour < 12) return '早上好'
  if (hour < 18) return '下午好'
  return '晚上好'
}

export function ChatsPage() {
  const { chats, presets, settings, session, deleteChat, renameChat, showToast } = useApp()
  const [lastMessages, setLastMessages] = useState<Record<string, Message | undefined>>({})
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const [menuTarget, setMenuTarget] = useState<Chat | null>(null)
  const [renameTarget, setRenameTarget] = useState<Chat | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<Chat | null>(null)

  // 移动端没有右键，用 520ms 长按打开同一份操作菜单。
  const pressTimer = useRef<number | null>(null)
  const pressStart = useRef<{ x: number; y: number } | null>(null)
  // 长按触发后要吞掉紧随其后的 click，否则会顺带进入对话。
  const longPressed = useRef(false)

  function clearPress() {
    if (pressTimer.current) window.clearTimeout(pressTimer.current)
    pressTimer.current = null
    pressStart.current = null
  }

  function startPress(chat: Chat, event: React.PointerEvent) {
    longPressed.current = false
    pressStart.current = { x: event.clientX, y: event.clientY }
    pressTimer.current = window.setTimeout(() => {
      longPressed.current = true
      clearPress()
      setMenuTarget(chat)
    }, 520)
  }

  function movePress(event: React.PointerEvent) {
    const start = pressStart.current
    if (!start) return
    if (Math.abs(event.clientX - start.x) > 8 || Math.abs(event.clientY - start.y) > 8) {
      clearPress()
    }
  }

  function handleRowClick(chat: Chat) {
    if (longPressed.current) {
      longPressed.current = false
      return
    }
    navigate({ name: 'chat', id: chat.id })
  }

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

  async function handleRename() {
    if (!renameTarget) return
    const title = renameDraft.trim()
    if (!title) {
      showToast('标题不能为空')
      return
    }
    await renameChat(renameTarget.id, title)
    setRenameTarget(null)
    showToast('已重命名')
  }

  async function handleDelete() {
    if (!deleteTarget) return
    await deleteChat(deleteTarget.id)
    setDeleteTarget(null)
    showToast('对话已删除')
  }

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
          <div className="stack" style={{ marginBottom: 20 }}>
            <p className="eyebrow">RUXI · 对话</p>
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
                    onClick={() => handleRowClick(chat)}
                    onPointerDown={(event) => startPress(chat, event)}
                    onPointerMove={movePress}
                    onPointerUp={clearPress}
                    onPointerLeave={clearPress}
                    onPointerCancel={clearPress}
                    onContextMenu={(event) => {
                      event.preventDefault()
                      clearPress()
                      setMenuTarget(chat)
                    }}
                  >
                    <Avatar name={preset?.name ?? chat.title} />
                    <span className="grow">
                      <span className="between">
                        <span className="h3">{chat.title || preset?.name}</span>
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
      </Page>

      <Sheet
        open={Boolean(menuTarget)}
        title={menuTarget?.title || '对话操作'}
        onClose={() => setMenuTarget(null)}
      >
        <div className="list">
          <button
            type="button"
            className="list-row"
            onClick={() => {
              if (!menuTarget) return
              setRenameDraft(menuTarget.title)
              setRenameTarget(menuTarget)
              setMenuTarget(null)
            }}
          >
            <span className="list-row__icon"><Pencil size={20} /></span>
            <span className="grow">
              <span className="h3">重命名</span>
              <span className="meta" style={{ display: 'block', marginTop: 2 }}>
                只改标题，不影响对话内容
              </span>
            </span>
          </button>
          <button
            type="button"
            className="list-row"
            onClick={() => {
              if (!menuTarget) return
              setDeleteTarget(menuTarget)
              setMenuTarget(null)
            }}
          >
            <span className="list-row__icon" style={{ color: 'var(--danger)' }}>
              <Trash2 size={20} />
            </span>
            <span className="grow">
              <span className="h3" style={{ color: 'var(--danger)' }}>删除对话</span>
              <span className="meta" style={{ display: 'block', marginTop: 2 }}>
                消息一起删除，无法恢复
              </span>
            </span>
          </button>
        </div>
      </Sheet>

      <Dialog
        open={Boolean(renameTarget)}
        title="重命名对话"
        onClose={() => setRenameTarget(null)}
        footer={
          <>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setRenameTarget(null)}
            >
              取消
            </button>
            <button type="button" className="btn btn--primary btn--sm" onClick={handleRename}>
              保存
            </button>
          </>
        }
      >
        <input
          className="input"
          value={renameDraft}
          onChange={(event) => setRenameDraft(event.target.value)}
          placeholder="给这段对话起个名字"
          maxLength={40}
          autoFocus
        />
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        title="删除这段对话？"
        description="消息会一并删除，无法恢复。角色卡本身不受影响。"
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setDeleteTarget(null)}
            >
              取消
            </button>
            <button type="button" className="btn btn--danger btn--sm" onClick={handleDelete}>
              删除
            </button>
          </>
        }
      />
    </div>
  )
}
