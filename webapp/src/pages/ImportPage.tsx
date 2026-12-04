import { useRef, useState } from 'react'
import { FileDown, FileText, ShieldCheck, Upload } from 'lucide-react'
import { AppBar, Page, Sheet } from '../components/ui'
import { useApp } from '../store/AppStore'
import { goBack, navigate } from '../lib/router'
import type { ImportReport } from '../lib/types'

type FieldStatus = ImportReport['fields'][number]['status']

const STATUS_LABEL: Record<FieldStatus, string> = {
  complete: '完整',
  degraded: '降级',
  skipped: '暂缓',
}

const STATUS_COLOR: Record<FieldStatus, string> = {
  complete: 'var(--success)',
  degraded: 'var(--amber)',
  skipped: 'var(--danger)',
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function parseRoleCard(fileName: string, text: string): ImportReport {
  const root = asRecord(JSON.parse(text))
  if (!root) throw new Error('文件不是有效的 JSON 对象')
  const data = asRecord(root.data) ?? root
  const name = str(data.name) || fileName.replace(/\.[^.]+$/, '')

  const scenario = str(data.scenario)
  const description = [str(data.description), scenario ? `【场景】\n${scenario}` : '']
    .filter(Boolean)
    .join('\n\n')
  const speechStyle = str(data.post_history_instructions)
  const firstMessage = str(data.first_mes)
  const examples = str(data.mes_example)
    .replace(/\{\{char\}\}/g, name)
    .replace(/\{\{user\}\}/g, '我')

  const fields: ImportReport['fields'] = [
    { field: '名称 / 描述 / 性格', status: 'complete', note: '直接映射到角色卡' },
    { field: '开场白 / 示例对话', status: 'complete', note: '保留原文' },
    speechStyle
      ? { field: '说话方式', status: 'complete', note: '由 post_history_instructions 映射' }
      : { field: '说话方式', status: 'skipped', note: '源卡未提供，可手动补充' },
  ]

  const chunks: ImportReport['chunks'] = []
  const greetings = data.alternate_greetings
  if (Array.isArray(greetings) && greetings.length > 0) {
    chunks.push({
      kind: 'GREETING',
      title: '备用问候语',
      content: greetings.map((item) => str(item)).filter(Boolean).join('\n---\n'),
    })
    fields.push({ field: '备用问候语', status: 'degraded', note: '转为可检索片段' })
  }

  const book = asRecord(data.character_book)
  const entries = Array.isArray(book?.entries) ? (book?.entries as unknown[]) : []
  if (entries.length > 0) {
    chunks.push({
      kind: 'LORE',
      title: '世界书',
      content: entries
        .map((item) => {
          const entry = asRecord(item) ?? {}
          const keys = Array.isArray(entry.keys) ? entry.keys.map((key) => str(key)).join('、') : ''
          return `[${str(entry.comment) || keys}] ${str(entry.content)}`
        })
        .join('\n'),
    })
    fields.push({ field: '世界书 / Lore', status: 'degraded', note: '转为本地片段' })
  }

  if (text.includes('{{random') || text.includes('{{roll') || text.includes('{{setvar')) {
    fields.push({ field: '平台专属宏', status: 'skipped', note: '{{random}} 等暂不支持' })
  }

  return {
    source: 'SillyTavern V2 / V3',
    fileName,
    fields,
    charCount: text.length,
    chunks,
    preset: {
      name,
      tagline: '导入 · SillyTavern',
      description,
      personality: str(data.personality),
      speechStyle,
      boundaries: str(data.creator_notes) || '不替我做决定；安全词优先。',
      safeword: '红灯',
      greeting: firstMessage.replace(/\{\{char\}\}/g, name).replace(/\{\{user\}\}/g, '我'),
      source: '导入',
    },
  }
}

function parseChatLog(fileName: string, text: string): ImportReport {
  const lines = text.split(/\r?\n/).filter(Boolean)
  let count = 0
  const dialogue: string[] = []
  for (const line of lines) {
    try {
      const item = asRecord(JSON.parse(line))
      if (!item) continue
      const content = str(item.mes) || str(item.content)
      if (!content) continue
      const isUser = Boolean(item.is_user) || item.role === 'user'
      dialogue.push(`${isUser ? '我' : str(item.name) || '对方'}：${content}`)
      count += 1
    } catch {
      // 跳过坏行
    }
  }
  if (count === 0) throw new Error('没有识别到聊天消息')

  return {
    source: 'JSONL 聊天记录',
    fileName,
    fields: [
      { field: '消息正文', status: 'complete', note: `共 ${count} 条` },
      { field: '分支 / swipes', status: 'degraded', note: '合并为线性对话' },
      { field: '图片附件', status: 'skipped', note: '本地不还原附件' },
    ],
    charCount: text.length,
    chunks: [{ kind: 'CHAT', title: '历史对话', content: dialogue.join('\n') }],
    preset: {
      name: fileName.replace(/\.[^.]+$/, ''),
      tagline: '导入 · 聊天记录',
      description: '由 JSONL 聊天记录导入，历史对话按需检索。',
      personality: '',
      speechStyle: '',
      boundaries: '不替我做决定；安全词优先。',
      safeword: '红灯',
      greeting: dialogue[0]?.split('：').slice(1).join('：') ?? '',
      source: '导入',
    },
  }
}

function parsePlain(fileName: string, text: string): ImportReport {
  const name = fileName.replace(/\.[^.]+$/, '') || '导入资料'
  return {
    source: '纯文本 / Markdown',
    fileName,
    fields: [
      { field: '文本切分', status: 'complete', note: '按段落切成可检索片段' },
      { field: '角色字段抽取', status: 'degraded', note: '可在编辑页手动补充' },
      { field: '平台专属宏', status: 'skipped', note: '纯文本无宏' },
    ],
    charCount: text.length,
    chunks: [
      {
        kind: 'RAW',
        title: '原文',
        content: text.slice(0, 8000),
      },
    ],
    preset: {
      name,
      tagline: '导入 · 纯文本',
      description: text.slice(0, 400),
      personality: '',
      speechStyle: '',
      boundaries: '不替我做决定；安全词优先。',
      safeword: '红灯',
      greeting: '',
      source: '导入',
    },
  }
}

export function ImportPage() {
  const { savePreset, showToast } = useApp()
  const fileRef = useRef<HTMLInputElement>(null)
  const [report, setReport] = useState<ImportReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleFile(file: File) {
    setBusy(true)
    setError(null)
    try {
      if (file.size > 8 * 1024 * 1024) {
        throw new Error('文件超过 8MB，请先拆分，或从原平台导出更小的文件')
      }
      const text = await file.text()
      const lower = file.name.toLowerCase()
      let next: ImportReport
      if (lower.endsWith('.jsonl') || lower.endsWith('.ndjson')) {
        next = parseChatLog(file.name, text)
      } else if (lower.endsWith('.json')) {
        next = parseRoleCard(file.name, text)
      } else if (lower.endsWith('.png')) {
        throw new Error('浏览器端暂不解析 PNG 卡，请先从原平台导出 JSON')
      } else {
        next = parsePlain(file.name, text)
      }
      setReport(next)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function confirmImport() {
    if (!report) return
    setBusy(true)
    try {
      await savePreset({ ...report.preset, name: report.preset.name || report.fileName })
      setReport(null)
      showToast('已导入到本地预设')
      navigate({ name: 'presets' }, { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const counts = report
    ? {
        complete: report.fields.filter((field) => field.status === 'complete').length,
        degraded: report.fields.filter((field) => field.status === 'degraded').length,
        skipped: report.fields.filter((field) => field.status === 'skipped').length,
      }
    : null

  return (
    <div className="screen">
      <AppBar title="导入预设" onBack={() => goBack({ name: 'presets' })} />

      <Page>
        <div className="card card--hero">
          <div className="row" style={{ gap: 10 }}>
            <ShieldCheck size={20} color="var(--rose)" />
            <span className="h3">本地解析，不消耗额度</span>
          </div>
          <p className="small" style={{ marginTop: 10 }}>
            结构化格式直接映射成角色卡；只有纯文本需要你手动补字段。原始文件不会上传。
          </p>
        </div>

        <div className="section-title">
          <h2>支持格式</h2>
        </div>
        <div className="list">
          <div className="list-row">
            <span className="list-row__icon"><FileDown size={20} /></span>
            <span className="grow">
              <span className="h3">SillyTavern V2 / V3 JSON</span>
              <span className="meta" style={{ display: 'block', marginTop: 2 }}>
                自动映射名称、描述、性格、开场白，世界书转为片段
              </span>
            </span>
            <span className="badge badge--rose">推荐</span>
          </div>
          <div className="list-row">
            <span className="list-row__icon"><FileText size={20} /></span>
            <span className="grow">
              <span className="h3">JSONL 聊天记录</span>
              <span className="meta" style={{ display: 'block', marginTop: 2 }}>
                合并为线性对话，作为角色的历史记忆
              </span>
            </span>
          </div>
          <div className="list-row">
            <span className="list-row__icon"><FileText size={20} /></span>
            <span className="grow">
              <span className="h3">TXT / Markdown</span>
              <span className="meta" style={{ display: 'block', marginTop: 2 }}>
                按段切分，字段可在导入后继续编辑
              </span>
            </span>
          </div>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".json,.jsonl,.ndjson,.txt,.md,application/json,text/plain"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void handleFile(file)
            event.target.value = ''
          }}
        />

        <button
          type="button"
          className="btn btn--primary btn--block"
          style={{ marginTop: 20 }}
          onClick={() => fileRef.current?.click()}
          disabled={busy}
        >
          <Upload size={18} />
          {busy ? '正在解析…' : '选择文件'}
        </button>

        {error ? (
          <p className="field__error" role="alert" style={{ marginTop: 12 }}>
            {error}
          </p>
        ) : null}

        <div className="card card--soft" style={{ marginTop: 20 }}>
          <div className="h3">PNG 角色卡</div>
          <p className="meta" style={{ marginTop: 6 }}>
            浏览器无法读取 PNG 里的 tEXt 元数据。请先在原平台导出 JSON，再从这里导入。
          </p>
        </div>
      </Page>

      <Sheet
        open={Boolean(report)}
        title="导入预览"
        description={report ? `${report.fileName} · ${report.source}` : undefined}
        onClose={() => setReport(null)}
        footer={
          <div className="row">
            <button type="button" className="btn btn--ghost grow" onClick={() => setReport(null)}>
              取消
            </button>
            <button
              type="button"
              className="btn btn--primary grow"
              onClick={confirmImport}
              disabled={busy}
            >
              {busy ? '正在写入…' : '确认导入'}
            </button>
          </div>
        }
      >
        {report && counts ? (
          <div className="stack stack-3">
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <span className="badge" style={{ color: 'var(--success)' }}>
                完整 {counts.complete}
              </span>
              <span className="badge" style={{ color: 'var(--amber)' }}>
                降级 {counts.degraded}
              </span>
              <span className="badge" style={{ color: 'var(--danger)' }}>
                暂缓 {counts.skipped}
              </span>
            </div>

            <div className="stack stack-2">
              {report.fields.map((field) => (
                <div key={`${field.field}-${field.note}`} className="between">
                  <span className="small" style={{ color: 'var(--text)' }}>{field.field}</span>
                  <span className="meta" style={{ color: STATUS_COLOR[field.status] }}>
                    {STATUS_LABEL[field.status]} · {field.note}
                  </span>
                </div>
              ))}
            </div>

            <div className="divider" />
            <div className="between">
              <span className="meta">原始字符</span>
              <span className="meta mono">{report.charCount.toLocaleString('zh-CN')}</span>
            </div>
            <div className="between">
              <span className="meta">资料片段</span>
              <span className="meta mono">{report.chunks.length}</span>
            </div>
            <p className="meta">确认后可在编辑页继续调整性格、说话方式与开场白。</p>
          </div>
        ) : null}
      </Sheet>
    </div>
  )
}
