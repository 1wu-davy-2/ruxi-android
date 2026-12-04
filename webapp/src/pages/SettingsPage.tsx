import { useMemo, useState } from 'react'
import {
  Check,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  RefreshCw,
  Search,
  Server,
  SlidersHorizontal,
} from 'lucide-react'
import { AppBar, Dialog, Page, Sheet } from '../components/ui'
import { useApp } from '../store/AppStore'
import { goBack, navigate } from '../lib/router'
import { formatContext, listModels, type RemoteModel } from '../lib/llm'
import type { Settings } from '../lib/types'

const WINDOWS = [
  { value: 32_000, label: '32K' },
  { value: 128_000, label: '128K' },
  { value: 200_000, label: '200K' },
  { value: 400_000, label: '400K' },
  { value: 1_000_000, label: '1M' },
]

export function SettingsPage() {
  const { settings, patchSettings, session, showToast, signOut } = useApp()
  const [draft, setDraft] = useState<Settings>(settings)
  const [showKey, setShowKey] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [models, setModels] = useState<RemoteModel[]>([])
  const [modelSheet, setModelSheet] = useState(false)
  const [fetching, setFetching] = useState(false)
  const [modelError, setModelError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [detectedContext, setDetectedContext] = useState<number | undefined>()
  const [leaveOpen, setLeaveOpen] = useState(false)

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
    if (key === 'llmModel') setDetectedContext(undefined)
    setError(null)
    setModelError(null)
  }

  async function fetchModels() {
    if (!draft.llmBase.trim()) {
      setModelError('先填写中转站地址，再获取模型')
      return
    }
    setFetching(true)
    setModelError(null)
    try {
      const list = await listModels(draft.llmBase, draft.llmKey)
      if (list.length === 0) throw new Error('接口没有返回可用模型')
      setModels(list)
      setQuery('')
      setModelSheet(true)
    } catch (err) {
      setModelError((err as Error).message)
    } finally {
      setFetching(false)
    }
  }

  function chooseModel(model: RemoteModel) {
    update('llmModel', model.id)
    if (model.contextLength) {
      setDetectedContext(model.contextLength)
      setDraft((current) => ({ ...current, contextLimit: model.contextLength as number }))
      showToast(`已选择 ${model.id}，上下文 ${formatContext(model.contextLength)}`)
    } else {
      setDetectedContext(undefined)
      showToast(`已选择 ${model.id}，接口未返回上下文长度`)
    }
    setModelSheet(false)
  }

  function save() {
    const limit = Number(draft.contextLimit)
    if (!Number.isFinite(limit) || limit < 8_000 || limit > 2_000_000) {
      setError('上下文窗口需在 8,000–2,000,000 之间')
      return
    }
    patchSettings({
      ...draft,
      apiBase: draft.apiBase.trim().replace(/\/+$/, ''),
      llmBase: draft.llmBase.trim().replace(/\/+$/, ''),
      llmModel: draft.llmModel.trim(),
      llmKey: draft.llmKey.trim(),
    })
    showToast('设置已保存')
    goBack({ name: 'me' })
  }

  async function handleSignOut() {
    await signOut()
    showToast('已退出登录')
    navigate({ name: 'auth', mode: 'login' }, { replace: true })
  }

  const ratio = Math.round(draft.compactRatio * 100)
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings)
  const visibleModels = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return models
    return models.filter((model) => model.id.toLowerCase().includes(keyword))
  }, [models, query])

  return (
    <div className="screen">
      <AppBar
        title="设置"
        onBack={() => (dirty ? setLeaveOpen(true) : goBack({ name: 'me' }))}
      />

      <Page>
        <div className="stack stack-4">
          <section className="card">
            <div className="row" style={{ gap: 8 }}>
              <Server size={19} color="var(--rose)" />
              <h2 className="h2">服务地址</h2>
            </div>
            <p className="meta" style={{ marginTop: 6 }}>
              登录、验证码与次数校验都走这个地址
            </p>
            <label className="field" style={{ marginTop: 14 }}>
              <span className="field__label">API 地址</span>
              <input
                className="input mono"
                value={draft.apiBase}
                onChange={(event) => update('apiBase', event.target.value)}
                placeholder="http://101.43.75.72:8000"
                inputMode="url"
              />
            </label>
          </section>

          <section className="card">
            <div className="between">
              <div className="row" style={{ gap: 8 }}>
                <KeyRound size={19} color="var(--rose)" />
                <h2 className="h2">模型接入</h2>
              </div>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={fetchModels}
                disabled={fetching}
              >
                <RefreshCw size={15} className={fetching ? 'spin' : undefined} />
                {fetching ? '获取中…' : '获取模型'}
              </button>
            </div>
            <p className="meta" style={{ marginTop: 6 }}>
              留空则使用本地演示回复，不消耗次数
            </p>

            <div className="stack stack-3" style={{ marginTop: 14 }}>
              <label className="field">
                <span className="field__label">中转站地址</span>
                <input
                  className="input mono"
                  value={draft.llmBase}
                  onChange={(event) => update('llmBase', event.target.value)}
                  placeholder="https://api.example.com/v1"
                  inputMode="url"
                />
              </label>

              <label className="field">
                <span className="field__label">
                  模型
                  <span className="field__hint">可从接口拉取</span>
                </span>
                <div className="row">
                  <input
                    className="input mono grow"
                    value={draft.llmModel}
                    onChange={(event) => update('llmModel', event.target.value)}
                    placeholder="gpt-4.1-mini / deepseek-chat"
                  />
                  <button
                    type="button"
                    className="btn btn--soft btn--sm"
                    onClick={fetchModels}
                    disabled={fetching}
                    style={{ flex: 'none' }}
                  >
                    {fetching ? '…' : '选择'}
                  </button>
                </div>
              </label>

              <label className="field">
                <span className="field__label">
                  API Key
                  <span className="field__hint">只保存在本机</span>
                </span>
                <div style={{ position: 'relative' }}>
                  <input
                    className="input mono"
                    type={showKey ? 'text' : 'password'}
                    value={draft.llmKey}
                    onChange={(event) => update('llmKey', event.target.value)}
                    placeholder="sk-…"
                    autoComplete="off"
                    style={{ paddingRight: 52 }}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ position: 'absolute', right: 4, top: 3 }}
                    onClick={() => setShowKey((value) => !value)}
                    aria-label={showKey ? '隐藏密钥' : '显示密钥'}
                  >
                    {showKey ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </div>
              </label>

              {modelError ? (
                <p className="field__error" role="alert">
                  {modelError}
                </p>
              ) : null}

              <div className="card card--soft" style={{ padding: 12 }}>
                <div className="between">
                  <span className="meta">检测到的模型上下文</span>
                  <span className="meta mono">
                    {detectedContext ? formatContext(detectedContext) : '接口未返回'}
                  </span>
                </div>
                <div className="between" style={{ marginTop: 6 }}>
                  <span className="meta">当前窗口上限</span>
                  <span className="meta mono">{formatContext(draft.contextLimit)}</span>
                </div>
                <p className="meta" style={{ marginTop: 8 }}>
                  {detectedContext
                    ? `已按模型返回的 ${formatContext(detectedContext)} 写入窗口上限。`
                    : '1M 只是显示上限，真实上下文以模型返回为准。'}
                </p>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="row" style={{ gap: 8 }}>
              <SlidersHorizontal size={19} color="var(--rose)" />
              <h2 className="h2">上下文</h2>
            </div>

            <div className="field" style={{ marginTop: 14 }}>
              <span className="field__label">
                窗口上限
                <span className="field__hint">用于计算使用比</span>
              </span>
              <div className="segmented" role="tablist" aria-label="上下文窗口">
                {WINDOWS.map((window) => (
                  <button
                    key={window.value}
                    type="button"
                    role="tab"
                    aria-selected={draft.contextLimit === window.value}
                    onClick={() => update('contextLimit', window.value)}
                  >
                    {window.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="field" style={{ marginTop: 16 }}>
              <span className="field__label">
                压缩阈值
                <span className="field__hint">{ratio}%</span>
              </span>
              <input
                type="range"
                min={20}
                max={95}
                step={5}
                value={ratio}
                onChange={(event) => update('compactRatio', Number(event.target.value) / 100)}
                style={{ width: '100%', accentColor: 'var(--rose)' }}
                aria-label="压缩阈值"
              />
              <p className="meta">达到阈值先询问；关闭自动压缩后只提醒，不会自动改上下文。</p>
            </div>

            <div className="pref-row" style={{ marginTop: 6 }}>
              <div>
                <div className="pref-row__label">自动压缩</div>
                <div className="pref-row__sub">开启后达阈值直接压缩，不再弹窗</div>
              </div>
              <button
                type="button"
                className="switch"
                role="switch"
                aria-checked={draft.autoCompact}
                aria-label="自动压缩"
                onClick={() => update('autoCompact', !draft.autoCompact)}
              >
                <span className="switch__thumb" />
              </button>
            </div>

            <div className="pref-row">
              <div>
                <div className="pref-row__label">Agent 模式</div>
                <div className="pref-row__sub">
                  允许模型调用本地工具：时间、计算、预设查询、长期记忆；关闭时只做角色对话
                </div>
              </div>
              <button
                type="button"
                className="switch"
                role="switch"
                aria-checked={draft.agentEnabled}
                aria-label="Agent 模式"
                onClick={() => update('agentEnabled', !draft.agentEnabled)}
              >
                <span className="switch__thumb" />
              </button>
            </div>
          </section>

          {error ? (
            <p className="field__error" role="alert">
              {error}
            </p>
          ) : null}

          <button type="button" className="btn btn--primary btn--block" onClick={save}>
            <Check size={18} />
            保存设置
          </button>

          {session.mode !== 'guest' ? (
            <button type="button" className="btn btn--danger btn--block" onClick={handleSignOut}>
              <LogOut size={18} />
              退出登录
            </button>
          ) : null}

          <p className="meta" style={{ textAlign: 'center', lineHeight: 1.8 }}>
            API Key 仅写入本机 localStorage
            <br />
            不会随对话内容上传到云端
          </p>
        </div>
      </Page>

      <Dialog
        open={leaveOpen}
        title="放弃未保存的修改？"
        description="地址、模型或上下文设置有改动，返回后会丢失。"
        onClose={() => setLeaveOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setLeaveOpen(false)}
            >
              继续编辑
            </button>
            <button
              type="button"
              className="btn btn--danger btn--sm"
              onClick={() => {
                setLeaveOpen(false)
                goBack({ name: 'me' })
              }}
            >
              放弃修改
            </button>
          </>
        }
      />

      <Sheet
        open={modelSheet}
        title="选择模型"
        description={`从接口获取到 ${models.length} 个模型`}
        onClose={() => setModelSheet(false)}
      >
        <div className="stack stack-3">
          <div className="row">
            <input
              className="input grow"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索模型名"
              aria-label="搜索模型"
            />
            <Search size={18} color="var(--text-3)" />
          </div>

          <div className="list" style={{ maxHeight: '46dvh', overflowY: 'auto' }}>
            {visibleModels.map((model) => {
              const active = draft.llmModel === model.id
              return (
                <button
                  key={model.id}
                  type="button"
                  className="list-row"
                  onClick={() => chooseModel(model)}
                  style={{
                    borderColor: active ? 'var(--rose)' : undefined,
                    background: active
                      ? 'color-mix(in srgb, var(--rose) 10%, var(--surface))'
                      : undefined,
                  }}
                >
                  <span className="grow">
                    <span className="h3 mono" style={{ fontSize: 14 }}>{model.id}</span>
                    <span className="meta" style={{ display: 'block', marginTop: 2 }}>
                      {model.contextLength
                        ? `上下文 ${formatContext(model.contextLength)}`
                        : '接口未返回上下文长度'}
                    </span>
                  </span>
                  {active ? <Check size={18} color="var(--rose)" /> : null}
                </button>
              )
            })}
            {visibleModels.length === 0 ? (
              <p className="meta" style={{ padding: 12 }}>没有匹配的模型。</p>
            ) : null}
          </div>

          <p className="meta">
            选中带上下文长度的模型会自动写入窗口上限；只有模型名时保持手动设置。
          </p>
        </div>
      </Sheet>
    </div>
  )
}
