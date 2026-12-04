import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  Bot,
  Check,
  CheckCircle2,
  Eraser,
  MoreHorizontal,
  Pencil,
  ShieldAlert,
  Square,
  Waves,
  Wrench,
  XCircle,
} from 'lucide-react'
import { AppBar, Avatar, Dialog, Meter, Page, Sheet } from '../components/ui'
import { useApp } from '../store/AppStore'
import { navigate, goBack } from '../lib/router'
import { messagesFor, put, remove, uid } from '../lib/db'
import { estimateTokens, selectHistory, streamCompletion, type LlmMessage } from '../lib/llm'
import { runAgent, type AgentEvent } from '../lib/agent/loop'
import { getToken, streamServerChat } from '../lib/api'
import { formatTime, percent } from '../lib/format'
import type { Message, Preset } from '../lib/types'

function systemPrompt(preset: Preset, userName: string): string {
  return [
    `你现在是「${preset.name}」，正在与${userName || '对方'}进行一场私密、成人向的角色扮演对话。`,
    preset.description ? `【人物】\n${preset.description}` : '',
    preset.personality ? `【性格】\n${preset.personality}` : '',
    preset.speechStyle ? `【说话方式】\n${preset.speechStyle}` : '',
    preset.boundaries ? `【底线】\n${preset.boundaries}` : '',
    preset.safeword
      ? `【安全词】${preset.safeword}。对方一旦说出安全词，立即停止剧情，用平实的语气确认是否继续。`
      : '',
    [
      '【规则】',
      `1. 始终以「${preset.name}」的身份、口吻和句长说话，不要跳出角色，不要以 AI 助手口吻解释或总结。`,
      `2. 不要替${userName || '对方'}说话，不要描写对方的动作和心理，只写你自己的反应。`,
      '3. 不涉及未成年人；不描写违法或造成真实伤害的内容。',
      '4. 回复以对话和细节动作为主，控制在 80–200 字。',
    ].join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n')
}

const KEEP_TAIL = 4

function AgentStep({ event }: { event: AgentEvent }) {
  if (event.type === 'thought') {
    return (
      <div className="agent-step agent-step--thought">
        <Bot size={13} />
        <span>{event.text}</span>
      </div>
    )
  }

  if (event.type === 'tool') {
    return (
      <div className="agent-step">
        <Wrench size={14} color="var(--rose)" />
        <div className="grow">
          <span className="agent-step__name">{event.name}</span>
          <span className="agent-step__input mono">
            {JSON.stringify(event.input).slice(0, 120)}
          </span>
        </div>
      </div>
    )
  }

  if (event.type === 'tool_result') {
    return (
      <div className={`agent-step agent-step--result${event.ok ? '' : ' agent-step--error'}`}>
        {event.ok ? (
          <CheckCircle2 size={14} color="var(--success)" />
        ) : (
          <XCircle size={14} color="var(--danger)" />
        )}
        <div className="grow">
          <span className="agent-step__name">{event.name} 返回</span>
          <span className="agent-step__output clamp-3">{event.output}</span>
        </div>
      </div>
    )
  }

  return null
}

export function ChatPage({ id }: { id: string }) {
  const {
    chats,
    presets,
    settings,
    session,
    quota,
    refreshChats,
    showToast,
    patchSettings,
    officialModels,
    modelConfigs,
  } = useApp()
  const chat = chats.find((item) => item.id === id)
  const preset = presets.find((item) => item.id === chat?.presetId)

  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [streamText, setStreamText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [meterOpen, setMeterOpen] = useState(false)
  const [compactOpen, setCompactOpen] = useState(false)
  const [compactReason, setCompactReason] = useState('')
  const [clearOpen, setClearOpen] = useState(false)
  const [quotaOpen, setQuotaOpen] = useState(false)
  const [safetyOpen, setSafetyOpen] = useState(false)
  const [summary, setSummary] = useState(chat?.summary ?? '')
  const [agentEvents, setAgentEvents] = useState<AgentEvent[]>([])
  const [agentFinalId, setAgentFinalId] = useState<string | null>(null)
  const [agentRunning, setAgentRunning] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const messagesRef = useRef<Message[]>([])
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const promptedRef = useRef(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const loaded = await messagesFor(id)
      if (!cancelled) {
        messagesRef.current = loaded
        setMessages(loaded)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id])

  useEffect(() => {
    setSummary(chat?.summary ?? '')
    promptedRef.current = false
  }, [chat?.id, chat?.summary])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: streaming ? 'auto' : 'smooth', block: 'end' })
  }, [messages.length, streamText, streaming])

  const userName =
    settings.userName ||
    (session.mode === 'cloud' ? session.user.username : session.mode === 'demo' ? '访客' : '')

  const system = useMemo(
    () => (preset ? systemPrompt(preset, userName) : ''),
    [preset, userName],
  )

  const target = useMemo(() => {
    const activeId = settings.activeModelId
    const official = officialModels.find((item) => `official:${item.id}` === activeId)
    if (official) {
      return {
        official: true,
        model: official.model,
        configId: null as string | null,
        contextLimit: official.contextLength || settings.contextLimit,
      }
    }
    const config = modelConfigs.find((item) => item.id === activeId)
    if (config) {
      return {
        official: false,
        model: config.model,
        configId: config.id,
        contextLimit: config.contextLength || settings.contextLimit,
      }
    }
    return null
  }, [settings.activeModelId, settings.contextLimit, officialModels, modelConfigs])

  const contextUsed = useMemo(() => {
    const history = messages.reduce((sum, message) => sum + estimateTokens(message.content), 0)
    return estimateTokens(system) + estimateTokens(summary) + history + estimateTokens(input)
  }, [messages, system, summary, input])

  const ratio = percent(contextUsed, settings.contextLimit)
  const lastMessage = messages[messages.length - 1]

  async function append(role: Message['role'], content: string) {
    const message: Message = {
      id: uid(),
      chatId: id,
      role,
      content,
      createdAt: Date.now(),
    }
    await put('messages', message)
    messagesRef.current = [...messagesRef.current, message]
    setMessages(messagesRef.current)
    return message
  }

  async function persistChat(patch: Partial<typeof chat>) {
    if (!chat) return
    await put('chats', {
      ...chat,
      summary,
      ...patch,
      updatedAt: Date.now(),
    })
    await refreshChats()
  }

  async function send() {
    const text = input.trim()
    if (!text || streaming || !chat || !preset) return

    if (preset.safeword && text.includes(preset.safeword)) {
      setSafetyOpen(true)
      return
    }

    setError(null)
    if (session.mode === 'cloud' && !target) {
      setError('先去设置里选择一个模型：官方模型或你自己的配置')
      return
    }
    const quotaKey = `chat-${uid()}`
    const controller = new AbortController()
    abortRef.current = controller
    setInput('')
    setStreaming(true)
    setStreamText('')

    await append('user', text)
    await persistChat({})

    // 1M 窗口不应该只带 14 条；按 token 预算把能装下的历史都带上。
    const recent = selectHistory(messages, settings.contextLimit)
    const agentSystem = summary ? `${system}\n\n【此前对话纪要】\n${summary}` : system
    setAgentEvents([])
    setAgentFinalId(null)

    const demoReply = `${preset.greeting ? '' : ''}${
      ['那就先这样坐一会儿。', '我在。你慢慢说。', '茶还热着，别急。'][
        Math.floor(Math.random() * 3)
      ]
    }`

    let buffer = ''
    try {
      if (settings.agentEnabled) {
        setAgentRunning(true)
        const result = await runAgent({
          baseUrl: `${settings.apiBase.replace(/\/+$/, '')}/api/llm`,
          model: target?.model ?? '',
          apiKey: getToken() ?? '',
          configId: target?.configId ?? null,
          system: agentSystem,
          history: recent,
          input: text,
          context: { presets, chats, currentChatId: chat.id, summary },
          idempotencyKey: quotaKey,
          conversationId: chat.id,
          signal: controller.signal,
          demo: session.mode === 'demo' || !target,
          onEvent: (event) => setAgentEvents((current) => [...current, event]),
        })
        buffer = result.final
      } else {
        const payload: LlmMessage[] = [
          { role: 'system', content: system },
          ...(summary ? [{ role: 'system' as const, content: `【此前对话纪要】\n${summary}` }] : []),
          ...recent,
          { role: 'user', content: text },
        ]
        if (target && session.mode === 'cloud') {
          await streamServerChat({
            apiBase: settings.apiBase,
            token: getToken(),
            model: target.model,
            configId: target.configId,
            idempotencyKey: quotaKey,
            conversationId: chat.id,
            messages: payload,
            signal: controller.signal,
            onDelta: (piece) => {
              buffer += piece
              setStreamText(buffer)
            },
          })
        } else {
          await streamCompletion({
            baseUrl: '',
            model: '',
            apiKey: '',
            messages: payload,
            signal: controller.signal,
            demoReply,
            onDelta: (piece) => {
              buffer += piece
              setStreamText(buffer)
            },
          })
        }
      }
      if (buffer.trim()) {
        const saved = await append('assistant', buffer.trim())
        if (settings.agentEnabled) setAgentFinalId(saved.id)
      }
      await persistChat({})
      const nextUsed = contextUsed + estimateTokens(buffer)
      if (!promptedRef.current && percent(nextUsed, settings.contextLimit) >= settings.compactRatio) {
        promptedRef.current = true
        setCompactReason(
          `上下文已用到 ${Math.round(percent(nextUsed, settings.contextLimit) * 100)}%`,
        )
        if (settings.autoCompact) void compact()
        else setCompactOpen(true)
      }
    } catch (err) {
      const message = (err as Error).message
      if ((err as Error).name !== 'AbortError') {
        if (message.includes('次数已用完')) setQuotaOpen(true)
        else setError(message)
      }
      if (buffer.trim()) await append('assistant', buffer.trim())
    } finally {
      setStreaming(false)
      setAgentRunning(false)
      setStreamText('')
      abortRef.current = null
    }
  }

  function stop() {
    abortRef.current?.abort()
    abortRef.current = null
    setStreaming(false)
  }

  async function compact() {
    const live = messagesRef.current
    if (live.length <= KEEP_TAIL) {
      showToast('当前没有可压缩的历史')
      return
    }
    const older = live.slice(0, -KEEP_TAIL)
    const digest = older
      .map((message) => `${message.role === 'user' ? '我' : '对方'}：${message.content}`)
      .join('\n')
      .slice(0, 1600)
    const nextSummary = `此前对话要点：\n${digest}`
    setSummary(nextSummary)
    for (const message of older) {
      await remove('messages', message.id)
    }
    await persistChat({ summary: nextSummary })
    messagesRef.current = live.slice(-KEEP_TAIL)
    setMessages(messagesRef.current)
    setCompactOpen(false)
    showToast(`已压缩 ${older.length} 条较早消息，原文不再发送`)
  }

  async function clearChat() {
    for (const message of messagesRef.current) await remove('messages', message.id)
    messagesRef.current = []
    setMessages([])
    setSummary('')
    await persistChat({ summary: '' })
    setClearOpen(false)
    showToast('对话已清空')
  }

  if (!chat || !preset) {
    return (
      <div className="screen">
        <AppBar title="对话" onBack={() => goBack()} />
        <Page>
          <p className="body">这段对话不存在，可能已被删除。</p>
          <button
            type="button"
            className="btn btn--primary"
            style={{ marginTop: 16 }}
            onClick={() => navigate({ name: 'chats' }, { replace: true })}
          >
            回到聊天
          </button>
        </Page>
      </div>
    )
  }

  return (
    <div className="screen">
      <AppBar
        title={preset.name}
        subtitle={preset.tagline || '对话'}
        onBack={() => goBack({ name: 'chats' })}
        actions={
          <button
            type="button"
            className="icon-btn"
            aria-label="更多操作"
            onClick={() => setMenuOpen(true)}
          >
            <MoreHorizontal size={22} />
          </button>
        }
        bordered
      />

      {/* 上下文用量是开发者指标，默认收起为一行小字，点开才展开完整进度条 */}
      <button
        type="button"
        onClick={() => setMeterOpen((value) => !value)}
        className={meterOpen ? 'ctxbar ctxbar--open' : 'ctxbar'}
        aria-expanded={meterOpen}
        aria-label={meterOpen ? '收起上下文用量' : '展开上下文用量'}
      >
        {meterOpen ? (
          <Meter
            used={contextUsed}
            limit={settings.contextLimit}
            threshold={settings.compactRatio}
          />
        ) : (
          <span className="ctxbar__collapsed">
            <span className="ctxbar__dot" data-level={ratio >= settings.compactRatio ? 'warn' : 'ok'} />
            上下文 {Math.round(ratio * 100)}%
          </span>
        )}
      </button>


      <div className="page" style={{ paddingInline: 0, display: 'flex', flexDirection: 'column' }}>
        <div className="thread grow">
          {summary ? (
            <div className="card card--soft" style={{ padding: 12 }}>
              <div className="row" style={{ gap: 8 }}>
                <Waves size={16} color="var(--rose)" />
                <span className="meta" style={{ color: 'var(--text-2)' }}>
                  较早的消息已压缩为纪要，原文仍保留在本机
                </span>
              </div>
            </div>
          ) : null}

          {messages.map((message, index) => (
            <div key={message.id} style={{ display: 'contents' }}>
              {message.id === agentFinalId
                ? agentEvents.map((event, eventIndex) => (
                    <AgentStep key={`${event.type}-${eventIndex}`} event={event} />
                  ))
                : null}
              {index === 0 || formatTime(messages[index - 1].createdAt) !== formatTime(message.createdAt) ? (
                <div className="meta" style={{ textAlign: 'center', padding: '4px 0' }}>
                  {formatTime(message.createdAt)}
                </div>
              ) : null}
              <div className={`bubble bubble--${message.role === 'user' ? 'me' : 'them'}`}>
                {message.content}
              </div>
            </div>
          ))}

          {agentEvents.length > 0 && !agentFinalId
            ? agentEvents.map((event, index) => (
                <AgentStep key={`${event.type}-${index}`} event={event} />
              ))
            : null}

          {streaming && !streamText ? (
            <div className="bubble bubble--them">
              <span className="row" style={{ gap: 10 }}>
                <span className="typing" aria-label="正在输入">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="meta">
                  {settings.agentEnabled ? 'Agent 正在调用工具…' : '正在输入…'}
                </span>
              </span>
            </div>
          ) : null}

          {streamText ? <div className="bubble bubble--them">{streamText}</div> : null}

          {error ? (
            <div className="card" style={{ borderColor: 'var(--danger)' }}>
              <p className="small" style={{ color: 'var(--danger)' }} role="alert">
                {error}
              </p>
            </div>
          ) : null}

          <div ref={bottomRef} />
        </div>
      </div>

      <div className="composer">
        <textarea
          ref={textareaRef}
          className="textarea grow"
          value={input}
          rows={1}
          onChange={(event) => {
            setInput(event.target.value)
            const element = event.target
            element.style.height = 'auto'
            element.style.height = `${Math.min(132, element.scrollHeight)}px`
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              void send()
            }
          }}
          placeholder={`对${preset.name}说点什么…`}
          aria-label="消息输入"
        />
        {streaming ? (
          <button type="button" className="composer__send" onClick={stop} aria-label="停止生成">
            <Square size={18} />
          </button>
        ) : (
          <button
            type="button"
            className="composer__send"
            onClick={() => void send()}
            disabled={!input.trim()}
            aria-label="发送"
          >
            <ArrowUp size={20} />
          </button>
        )}
      </div>

      <Sheet open={menuOpen} title="对话操作" onClose={() => setMenuOpen(false)}>
        <div className="list">
          <button
            type="button"
            className="list-row"
            aria-pressed={settings.agentEnabled}
            onClick={() => patchSettings({ agentEnabled: !settings.agentEnabled })}
          >
            <span className="list-row__icon"><Bot size={20} /></span>
            <span className="grow">
              <span className="h3">Agent 模式</span>
              <span className="meta" style={{ display: 'block', marginTop: 2 }}>
                {settings.agentEnabled
                  ? '已开启：可调用时间、计算、预设查询、长期记忆'
                  : '已关闭：普通角色对话，不调用工具'}
              </span>
            </span>
            <span
              className="switch"
              role="switch"
              aria-checked={settings.agentEnabled}
              aria-label="Agent 模式"
            >
              <span className="switch__thumb" />
            </span>
          </button>
          <button
            type="button"
            className="list-row"
            onClick={() => {
              setMenuOpen(false)
              setCompactOpen(true)
            }}
          >
            <span className="list-row__icon"><Waves size={20} /></span>
            <span className="grow">
              <span className="h3">压缩上下文</span>
              <span className="meta" style={{ display: 'block', marginTop: 2 }}>
                保留最近 4 条，较早内容转为纪要
              </span>
            </span>
          </button>
          <button
            type="button"
            className="list-row"
            onClick={() => {
              setMenuOpen(false)
              navigate({ name: 'preset-edit', id: preset.id })
            }}
          >
            <span className="list-row__icon"><Pencil size={20} /></span>
            <span className="grow">
              <span className="h3">编辑角色卡</span>
            </span>
          </button>
          <button
            type="button"
            className="list-row"
            onClick={() => {
              setMenuOpen(false)
              setClearOpen(true)
            }}
          >
            <span className="list-row__icon"><Eraser size={20} /></span>
            <span className="grow">
              <span className="h3">清空对话</span>
            </span>
          </button>
        </div>
      </Sheet>

      <Dialog
        open={compactOpen}
        title="是否压缩上下文？"
        description={`${compactReason || '上下文接近阈值'}。会把较早的对话压成纪要，最近 ${KEEP_TAIL} 条保持原文；旧消息在本机仍可恢复。`}
        onClose={() => setCompactOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setCompactOpen(false)}>
              暂不处理
            </button>
            <button type="button" className="btn btn--primary btn--sm" onClick={compact}>
              <Check size={16} />
              立即压缩
            </button>
          </>
        }
      />

      <Dialog
        open={clearOpen}
        title="清空这段对话？"
        description="本机记录会被删除，无法恢复。"
        onClose={() => setClearOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setClearOpen(false)}>
              取消
            </button>
            <button type="button" className="btn btn--danger btn--sm" onClick={clearChat}>
              清空
            </button>
          </>
        }
      />

      <Dialog
        open={quotaOpen}
        title="本月次数用完了"
        description={`当前额度 ${quota?.total ?? 30} 次。可以下个周期再试，或在「我的」查看详情。`}
        onClose={() => setQuotaOpen(false)}
        footer={
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => {
              setQuotaOpen(false)
              navigate({ name: 'me' })
            }}
          >
            去看看
          </button>
        }
      />

      <Dialog
        open={safetyOpen}
        title="安全词已触发"
        description="剧情已经停下。你可以选择继续，或结束这段对话，不需要解释。"
        onClose={() => setSafetyOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSafetyOpen(false)}>
              我没事，继续
            </button>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => {
                setSafetyOpen(false)
                goBack({ name: 'chats' })
              }}
            >
              结束这段
            </button>
          </>
        }
      />

      <span className="sr-only" aria-live="polite">
        {lastMessage ? `最后一条消息：${lastMessage.content.slice(0, 40)}` : ''}
      </span>
    </div>
  )
}
