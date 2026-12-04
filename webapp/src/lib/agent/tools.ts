import type { Chat, Preset } from '../types'
import { listMemories, saveMemory, searchMemories } from '../db'
import { formatTime } from '../format'

export type AgentContext = {
  presets: Preset[]
  chats: Chat[]
  currentChatId?: string
  summary?: string
}

export type Tool = {
  name: string
  description: string
  parameters: string
  run: (input: Record<string, unknown>, context: AgentContext) => Promise<string> | string
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback
}

function truncate(value: string, max = 1200): string {
  return value.length > max ? `${value.slice(0, max)}…` : value
}

/* ---------------------------------------------------------------- */
/* 安全四则运算：不 eval，只认数字、括号与 + - * / %                  */
/* ---------------------------------------------------------------- */

function evaluate(expression: string): number {
  const tokens = expression.replace(/\s+/g, '').match(/\d+(?:\.\d+)?|[+\-*/%()]/g)
  if (!tokens || tokens.length === 0) throw new Error('表达式为空')

  let index = 0
  const peek = () => tokens[index]
  const next = () => tokens[index++]

  function parseFactor(): number {
    const token = peek()
    if (token === '+') {
      next()
      return parseFactor()
    }
    if (token === '-') {
      next()
      return -parseFactor()
    }
    if (token === '(') {
      next()
      const value = parseExpression()
      if (next() !== ')') throw new Error('括号不匹配')
      return value
    }
    if (!token || !/^\d/.test(token)) throw new Error('表达式不合法')
    next()
    return Number(token)
  }

  function parseTerm(): number {
    let value = parseFactor()
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const operator = next()
      const right = parseFactor()
      if ((operator === '/' || operator === '%') && right === 0) throw new Error('除数不能为 0')
      if (operator === '*') value *= right
      if (operator === '/') value /= right
      if (operator === '%') value %= right
    }
    return value
  }

  function parseExpression(): number {
    let value = parseTerm()
    while (peek() === '+' || peek() === '-') {
      const operator = next()
      const right = parseTerm()
      value = operator === '+' ? value + right : value - right
    }
    return value
  }

  const result = parseExpression()
  if (index !== tokens.length) throw new Error('表达式末尾有多余内容')
  if (!Number.isFinite(result)) throw new Error('结果不是有限数字')
  return result
}

/* ---------------------------------------------------------------- */
/* 工具                                                              */
/* ---------------------------------------------------------------- */

export const TOOLS: Tool[] = [
  {
    name: 'current_time',
    description: '获取当前日期、时间和时区。回答“现在几点”“今天几号”时必须调用。',
    parameters: '{}',
    run: () => {
      const now = new Date()
      return JSON.stringify({
        iso: now.toISOString(),
        local: now.toLocaleString('zh-CN', { hour12: false }),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai',
        weekday: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][now.getDay()],
      })
    },
  },
  {
    name: 'calculate',
    description: '计算四则运算表达式，支持括号、小数、加减乘除与取余。不要心算。',
    parameters: '{"expression": string}',
    run: (input) => {
      const expression = text(input.expression)
      if (!expression) throw new Error('缺少 expression')
      const value = evaluate(expression)
      return `${expression} = ${Number.isInteger(value) ? value : value.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')}`
    },
  },
  {
    name: 'search_presets',
    description: '按关键词搜索本机的角色预设，返回名称、一句话和 id。',
    parameters: '{"query": string}',
    run: (input, context) => {
      const query = text(input.query).toLowerCase()
      const matched = context.presets.filter((preset) => {
        const haystack = `${preset.name} ${preset.tagline} ${preset.description}`.toLowerCase()
        return !query || haystack.includes(query)
      })
      const list = (matched.length > 0 ? matched : context.presets).slice(0, 4)
      if (list.length === 0) return '本机还没有预设。'
      return list
        .map((preset) => `- ${preset.name}（${preset.id}）：${preset.tagline || '无一句话'}`)
        .join('\n')
    },
  },
  {
    name: 'get_preset',
    description: '读取一张角色预设的完整设定：背景、性格、说话方式、边界、安全词。',
    parameters: '{"name": string}',
    run: (input, context) => {
      const key = text(input.name).toLowerCase()
      const preset =
        context.presets.find((item) => item.id === key) ??
        context.presets.find((item) => item.name.toLowerCase() === key) ??
        context.presets.find((item) => item.name.toLowerCase().includes(key))
      if (!preset) return `没有找到「${key}」这张卡。`
      return truncate(
        [
          `名称：${preset.name}`,
          `一句话：${preset.tagline}`,
          `背景：${preset.description}`,
          `性格：${preset.personality}`,
          `说话方式：${preset.speechStyle}`,
          `边界：${preset.boundaries}`,
          `安全词：${preset.safeword}`,
        ].join('\n'),
      )
    },
  },
  {
    name: 'save_memory',
    description: '把用户明确要求记住的一件事写入长期记忆库。只在用户说“记住…”时调用。',
    parameters: '{"content": string}',
    run: async (input) => {
      const content = text(input.content)
      if (!content) throw new Error('缺少 content')
      const memory = await saveMemory(content)
      return `已记住：${memory.content}（id: ${memory.id}）`
    },
  },
  {
    name: 'search_memory',
    description: '在长期记忆库里按关键词查找之前记住的事。',
    parameters: '{"query": string}',
    run: async (input) => {
      const query = text(input.query)
      const memories = query ? await searchMemories(query, 5) : (await listMemories()).slice(0, 5)
      if (memories.length === 0) return '记忆库里没有匹配内容。'
      return memories.map((memory) => `- ${memory.content}`).join('\n')
    },
  },
  {
    name: 'list_recent_chats',
    description: '列出最近几段对话的角色与时间，用于回答“我最近和谁聊过”。',
    parameters: '{"limit": number}',
    run: (input, context) => {
      const limit = Math.min(8, Math.max(1, Number(input.limit) || 5))
      const chats = [...context.chats].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit)
      if (chats.length === 0) return '还没有对话。'
      return chats
        .map((chat) => {
          const preset = context.presets.find((item) => item.id === chat.presetId)
          return `- ${preset?.name ?? chat.title} · ${formatTime(chat.updatedAt)} · ${chat.id}`
        })
        .join('\n')
    },
  },
]

export function toolByName(name: string): Tool | undefined {
  return TOOLS.find((tool) => tool.name === name)
}

export function toolCatalog(): string {
  return TOOLS.map((tool) => `- ${tool.name}: ${tool.description} 参数：${tool.parameters}`).join(
    '\n',
  )
}
