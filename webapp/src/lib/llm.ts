export type LlmMessage = {
  role: 'system' | 'user' | 'assistant'
  content: string
}

type StreamOptions = {
  baseUrl: string
  model: string
  apiKey: string
  messages: LlmMessage[]
  signal?: AbortSignal
  demoReply?: string
  onDelta: (text: string) => void
}

const DEMO_LINES = [
  '那就先坐一会儿。',
  '茶还热着，别急着说话。',
  '你今天的声音，比平时低一点。',
  '我不问，等你想说的时候再说。',
]

function demoText(seed?: string) {
  if (seed) return seed
  const index = Math.floor(Math.random() * DEMO_LINES.length)
  return `${DEMO_LINES[index]}\n\n（本地演示回复，不会调用模型）`
}

async function streamDemo(text: string, signal: AbortSignal | undefined, onDelta: (t: string) => void) {
  const pieces = text.match(/[^\n]{1,6}|\n/g) ?? [text]
  for (const piece of pieces) {
    if (signal?.aborted) return
    onDelta(piece)
    await new Promise((resolve) => setTimeout(resolve, 28))
  }
}

export async function streamCompletion(options: StreamOptions): Promise<void> {
  const { baseUrl, model, apiKey, messages, signal, onDelta, demoReply } = options

  if (!baseUrl.trim() || !model.trim()) {
    await streamDemo(demoText(demoReply), signal, onDelta)
    return
  }

  const base = baseUrl.replace(/\/+$/, '')
  const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`

  let response: Response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        temperature: 0.95,
        max_tokens: 500,
        stream_options: { include_usage: true },
      }),
      signal,
    })
  } catch (error) {
    if ((error as Error).name === 'AbortError') return
    throw new Error('连不上模型接入点，请检查设置里的地址与网络')
  }

  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => '')
    throw new Error(detail.slice(0, 160) || `模型请求失败（HTTP ${response.status}）`)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''

    for (const raw of lines) {
      const line = raw.trim()
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (!data || data === '[DONE]') continue
      try {
        const parsed = JSON.parse(data) as {
          choices?: { delta?: { content?: string } }[]
        }
        const piece = parsed.choices?.[0]?.delta?.content
        if (piece) onDelta(piece)
      } catch {
        // 忽略非 JSON 的心跳行
      }
    }
  }
}

export function estimateTokens(text: string): number {
  let cjk = 0
  let other = 0
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (
      (code >= 0x3400 && code <= 0x9fff) ||
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0xf900 && code <= 0xfaff)
    ) {
      cjk += 1
    } else {
      other += 1
    }
  }
  return cjk + Math.ceil(other / 4)
}

export type RemoteModel = {
  id: string
  contextLength?: number
}

function firstNumber(values: unknown[]): number | undefined {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value
    if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value)
  }
  return undefined
}

export function formatContext(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '未知'
  if (value >= 1_000_000) {
    const millions = value / 1_000_000
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`
  }
  if (value >= 1000) {
    const k = value / 1000
    return `${Number.isInteger(k) ? k : k.toFixed(0)}K`
  }
  return String(value)
}

/** OpenAI 兼容的 /models，不同中转站字段不完全一致，尽量把上下文长度捞出来。 */
export async function listModels(baseUrl: string, apiKey: string): Promise<RemoteModel[]> {
  const base = baseUrl.trim().replace(/\/+$/, '')
  if (!base) throw new Error('先填写中转站地址')
  const endpoint = base.endsWith('/models') ? base : `${base}/models`

  let response: Response
  try {
    response = await fetch(endpoint, {
      headers: {
        Accept: 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
    })
  } catch {
    throw new Error('连不上中转站，检查地址、网络或 CORS 设置')
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(detail.slice(0, 160) || `获取模型失败（HTTP ${response.status}）`)
  }

  const payload = (await response.json().catch(() => null)) as unknown
  const rows = Array.isArray(payload)
    ? payload
    : Array.isArray((payload as { data?: unknown[] } | null)?.data)
      ? ((payload as { data: unknown[] }).data)
      : Array.isArray((payload as { models?: unknown[] } | null)?.models)
        ? ((payload as { models: unknown[] }).models)
        : []

  const models: RemoteModel[] = []
  for (const row of rows) {
    if (typeof row === 'string') {
      models.push({ id: row })
      continue
    }
    if (!row || typeof row !== 'object') continue
    const record = row as Record<string, unknown>
    const id = String(record.id ?? record.name ?? record.model ?? '').trim()
    if (!id) continue
    const topProvider = record.top_provider as Record<string, unknown> | undefined
    const meta = record.meta as Record<string, unknown> | undefined
    const contextLength = firstNumber([
      record.context_length,
      record.context_window,
      record.max_context_length,
      record.max_model_len,
      record.max_input_tokens,
      topProvider?.context_length,
      meta?.n_ctx_train,
      meta?.n_ctx,
    ])
    models.push({ id, contextLength })
  }

  return models.sort((a, b) => a.id.localeCompare(b.id))
}

/**
 * 按 token 预算选择历史，而不是固定截最近 N 条。
 * 1M 窗口的模型应该真的用上长上下文；只有总量超过窗口才丢最早的消息。
 */
export function selectHistory(
  messages: { role: 'user' | 'assistant'; content: string }[],
  contextLimit: number,
  keepRecent = 8,
): LlmMessage[] {
  const budget = Math.max(4_000, Math.floor(contextLimit * 0.75))
  const selected: { role: 'user' | 'assistant'; content: string }[] = []
  let used = 0

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    const cost = estimateTokens(message.content) + 6
    if (selected.length >= keepRecent && used + cost > budget) break
    selected.push(message)
    used += cost
  }

  return selected.reverse().map((message) => ({
    role: message.role,
    content: message.content,
  }))
}
