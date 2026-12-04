import type { LlmMessage } from '../llm'
import { toolByName, toolCatalog, type AgentContext } from './tools'

export type AgentEvent =
  | { type: 'thought'; text: string }
  | { type: 'tool'; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; name: string; output: string; ok: boolean }
  | { type: 'final'; text: string }

type Decision = {
  thought?: string
  action?: string
  actionInput?: Record<string, unknown>
  final?: string
}

type RunOptions = {
  baseUrl: string
  model: string
  apiKey: string
  system: string
  history: LlmMessage[]
  input: string
  context: AgentContext
  configId?: string | null
  idempotencyKey?: string
  conversationId?: string | null
  maxSteps?: number
  signal?: AbortSignal
  demo?: boolean
  onEvent?: (event: AgentEvent) => void
}

const MAX_STEPS = 4

function protocolPrompt(): string {
  return [
    '你是「入戏」里的轻量 Agent：既能继续角色对话，也能调用工具完成具体任务。',
    '规则：',
    '1. 需要计算、时间、预设、记忆或最近对话时，必须先调用工具，不要编造。',
    '2. 每轮只输出一个 JSON 对象，不要 Markdown 代码块，不要输出 JSON 以外的文字。',
    '3. 调用工具：{"thought":"一句简短理由","action":"工具名","action_input":{...}}',
    '4. 完成任务：{"thought":"一句简短理由","final":"给用户的最终回答"}',
    '5. 工具结果会以 OBSERVATION 形式返回；看到结果后再决定下一步或给出 final。',
    '6. 最多 4 步；能用一步解决就不要多步。角色对话本身不需要工具时，直接给 final。',
    '',
    '可用工具：',
    toolCatalog(),
  ].join('\n')
}

function parseDecision(content: string): Decision | null {
  const cleaned = content
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>
    const actionInput =
      parsed.action_input && typeof parsed.action_input === 'object'
        ? (parsed.action_input as Record<string, unknown>)
        : parsed.actionInput && typeof parsed.actionInput === 'object'
          ? (parsed.actionInput as Record<string, unknown>)
          : {}
    return {
      thought: typeof parsed.thought === 'string' ? parsed.thought : undefined,
      action: typeof parsed.action === 'string' ? parsed.action : undefined,
      actionInput,
      final: typeof parsed.final === 'string' ? parsed.final : undefined,
    }
  } catch {
    return null
  }
}

function endpointOf(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, '')
  return base.endsWith('/chat/completions') ? base : `${base}/chat/completions`
}

function contentOf(payload: unknown): string {
  const choices = (payload as { choices?: unknown[] } | null)?.choices
  if (!Array.isArray(choices) || choices.length === 0) return ''
  const message = (choices[0] as { message?: { content?: unknown } }).message
  const content = message?.content
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : String((part as { text?: string }).text ?? '')))
      .join('')
  }
  return ''
}

async function complete(options: {
  baseUrl: string
  model: string
  apiKey: string
  configId?: string | null
  idempotencyKey?: string
  conversationId?: string | null
  messages: LlmMessage[]
  signal?: AbortSignal
  temperature?: number
}): Promise<string> {
  let response: Response
  try {
    response = await fetch(endpointOf(options.baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(options.apiKey ? { Authorization: `Bearer ${options.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: options.model,
        messages: options.messages,
        configId: options.configId ?? null,
        idempotencyKey: options.idempotencyKey ?? null,
        conversationId: options.conversationId ?? null,
        stream: false,
        temperature: options.temperature ?? 0.3,
        max_tokens: 1600,
      }),
      signal: options.signal,
    })
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error
    throw new Error('连不上中转站，检查设置里的地址与网络')
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(detail.slice(0, 180) || `Agent 请求失败（HTTP ${response.status}）`)
  }

  const payload = await response.json().catch(() => null)
  const content = contentOf(payload).trim()
  if (!content) throw new Error('模型返回了空内容')
  return content
}

async function withTimeout<T>(task: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    task,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} 超时（${ms / 1000}s）`)), ms),
    ),
  ])
}

function demoFinal(toolName: string, output: string): string {
  if (toolName === 'current_time') {
    try {
      const parsed = JSON.parse(output) as { local?: string; weekday?: string }
      if (parsed.local) return `现在是 ${parsed.local}，${parsed.weekday ?? ''}。`
    } catch {
      // 保留原文
    }
  }
  if (toolName === 'calculate') return `算出来是 ${output}。`
  if (toolName === 'save_memory') return output
  if (toolName === 'search_memory') return `我找到这些记忆：\n${output}`
  if (toolName === 'list_recent_chats') return `最近聊过：\n${output}`
  if (toolName === 'search_presets' || toolName === 'get_preset') return output
  return output
}

async function runDemo(options: RunOptions): Promise<string> {
  const input = options.input
  const events = options.onEvent
  const context = options.context

  let toolName: string | undefined
  let toolInput: Record<string, unknown> = {}
  const math = input.match(/(\d[\d\s+\-*/%().]*\d)/)
  if (/几点|时间|日期|周几/.test(input)) {
    toolName = 'current_time'
  } else if (math) {
    toolName = 'calculate'
    toolInput = { expression: math[1] }
  } else if (/记住/.test(input)) {
    toolName = 'save_memory'
    toolInput = {
      content: input.replace(/^.*?记住/, '').replace(/^[：:，,\s]+/, '').trim() || input,
    }
  } else if (/查.*记忆|找.*记忆|还记得|记忆库/.test(input)) {
    toolName = 'search_memory'
    toolInput = {
      query: input.replace(/^.*?记忆/, '').replace(/^[：:，,\s]+/, '').trim() || input,
    }
  } else if (/最近.*聊|和谁聊/.test(input)) {
    toolName = 'list_recent_chats'
  } else if (/预设|角色卡|有哪些角色/.test(input)) {
    toolName = 'search_presets'
    toolInput = {
      query: input.replace(/.*(预设|角色卡)/, '').replace(/^[：:，,\s]+/, '').trim(),
    }
  }

  if (toolName) {
    const tool = toolByName(toolName)
    if (tool) {
      events?.({ type: 'thought', text: `需要先调用 ${toolName}` })
      events?.({ type: 'tool', name: tool.name, input: toolInput })
      try {
        const output = await withTimeout(
          Promise.resolve(tool.run(toolInput, context)),
          8000,
          tool.name,
        )
        events?.({ type: 'tool_result', name: tool.name, output, ok: true })
        const final = demoFinal(tool.name, output)
        events?.({ type: 'final', text: final })
        return final
      } catch (error) {
        const output = (error as Error).message
        events?.({ type: 'tool_result', name: tool.name, output, ok: false })
        return `工具调用失败：${output}`
      }
    }
  }

  const final = [
    '我在。',
    '（本地演示模式：还没有配置中转站，Agent 只能做时间、计算、记忆、预设查询这类本地工具。）',
  ].join('\n')
  events?.({ type: 'final', text: final })
  return final
}

export async function runAgent(options: RunOptions): Promise<{ final: string; steps: number }> {
  if (options.demo || !options.baseUrl.trim() || !options.model.trim()) {
    const final = await runDemo(options)
    return { final, steps: 1 }
  }

  const maxSteps = options.maxSteps ?? MAX_STEPS
  const messages: LlmMessage[] = [
    { role: 'system', content: `${options.system}\n\n${protocolPrompt()}` },
    ...options.history,
    { role: 'user', content: options.input },
  ]

  for (let step = 1; step <= maxSteps; step += 1) {
    const raw = await complete({
      baseUrl: options.baseUrl,
      model: options.model,
      apiKey: options.apiKey,
      configId: options.configId,
      idempotencyKey: options.idempotencyKey
        ? `${options.idempotencyKey}-s${step}`
        : undefined,
      conversationId: options.conversationId,
      messages,
      signal: options.signal,
    })
    const decision = parseDecision(raw)

    // 模型没有按 JSON 协议返回时，直接把原文当最终回答，保证纯文本聊天不中断。
    if (!decision) {
      options.onEvent?.({ type: 'final', text: raw })
      return { final: raw, steps: step }
    }

    if (decision.thought) options.onEvent?.({ type: 'thought', text: decision.thought })

    if (decision.final) {
      options.onEvent?.({ type: 'final', text: decision.final })
      return { final: decision.final, steps: step }
    }

    if (!decision.action) {
      options.onEvent?.({ type: 'final', text: raw })
      return { final: raw, steps: step }
    }

    const tool = toolByName(decision.action)
    const input = decision.actionInput ?? {}
    options.onEvent?.({ type: 'tool', name: decision.action, input })

    let observation = ''
    let ok = true
    if (!tool) {
      ok = false
      observation = `工具 ${decision.action} 不存在。可用工具：${toolCatalog()}`
    } else {
      try {
        observation = await withTimeout(
          Promise.resolve(tool.run(input, options.context)),
          8000,
          tool.name,
        )
      } catch (error) {
        ok = false
        observation = `工具执行失败：${(error as Error).message}`
      }
    }

    options.onEvent?.({
      type: 'tool_result',
      name: decision.action,
      output: observation.slice(0, 1600),
      ok,
    })

    messages.push({ role: 'assistant', content: raw })
    messages.push({
      role: 'user',
      content: `OBSERVATION（${decision.action}）：\n${observation.slice(0, 1600)}`,
    })
  }

  // 步数用尽：要求模型收口，不再调用工具。
  const finalRaw = await complete({
    baseUrl: options.baseUrl,
    model: options.model,
    apiKey: options.apiKey,
    configId: options.configId,
    idempotencyKey: options.idempotencyKey
      ? `${options.idempotencyKey}-final`
      : undefined,
    conversationId: options.conversationId,
    messages: [
      ...messages,
      {
        role: 'user',
        content: '步数已用尽。请直接给出最终回答，不要再调用工具，也不要输出 JSON。',
      },
    ],
    signal: options.signal,
    temperature: 0.4,
  })
  const decision = parseDecision(finalRaw)
  const final = decision?.final ?? finalRaw
  options.onEvent?.({ type: 'final', text: final })
  return { final, steps: maxSteps + 1 }
}
