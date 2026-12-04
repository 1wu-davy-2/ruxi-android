import { useState } from 'react'
import { Check, Eye, EyeOff, KeyRound, Server, SlidersHorizontal } from 'lucide-react'
import { AppBar, Page } from '../components/ui'
import { useApp } from '../store/AppStore'
import { goBack } from '../lib/router'
import type { Settings } from '../lib/types'

const WINDOWS = [
  { value: 128_000, label: '128K' },
  { value: 200_000, label: '200K' },
  { value: 400_000, label: '400K' },
  { value: 1_000_000, label: '1M' },
]

export function SettingsPage() {
  const { settings, patchSettings, session, showToast } = useApp()
  const [draft, setDraft] = useState<Settings>(settings)
  const [showKey, setShowKey] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
    setError(null)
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

  const ratio = Math.round(draft.compactRatio * 100)

  return (
    <div className="screen">
      <AppBar title="设置" onBack={() => goBack({ name: 'me' })} />

      <Page>
        <div className="stack stack-4">
          <section className="card">
            <div className="row" style={{ gap: 8 }}>
              <Server size={19} color="var(--rose)" />
              <h2 className="h2">云端账号</h2>
            </div>
            <p className="meta" style={{ marginTop: 6 }}>
              登录、验证码、额度都走这个地址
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
            <div className="between" style={{ marginTop: 10 }}>
              <span className="meta">
                {session.mode === 'cloud' ? '已连接云端账号' : '当前未连接云端'}
              </span>
              <span className="badge">{session.mode === 'cloud' ? 'CLOUD' : 'LOCAL'}</span>
            </div>
            {session.mode === 'cloud' ? (
              <p className="meta" style={{ marginTop: 8 }}>
                修改地址后需要重新登录，当前会话会失效。
              </p>
            ) : null}
          </section>

          <section className="card">
            <div className="row" style={{ gap: 8 }}>
              <KeyRound size={19} color="var(--rose)" />
              <h2 className="h2">模型接入</h2>
            </div>
            <p className="meta" style={{ marginTop: 6 }}>
              留空则使用本地演示回复，不消耗额度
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
                <span className="field__label">模型名</span>
                <input
                  className="input mono"
                  value={draft.llmModel}
                  onChange={(event) => update('llmModel', event.target.value)}
                  placeholder="gpt-4.1-mini / deepseek-chat"
                />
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

          <p className="meta" style={{ textAlign: 'center', lineHeight: 1.8 }}>
            API Key 仅写入本机 localStorage
            <br />
            不会随对话内容上传到云端
          </p>
        </div>
      </Page>
    </div>
  )
}
