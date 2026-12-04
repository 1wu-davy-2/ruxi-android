import { useEffect, useState } from 'react'
import { Check, LogOut, Server, SlidersHorizontal } from 'lucide-react'
import { AppBar, Dialog, Page } from '../components/ui'
import { ModelSettings } from './ModelSettings'
import { useApp } from '../store/AppStore'
import { goBack, navigate } from '../lib/router'
import type { Settings } from '../lib/types'

const WINDOWS = [
  { value: 32_000, label: '32K' },
  { value: 128_000, label: '128K' },
  { value: 200_000, label: '200K' },
  { value: 400_000, label: '400K' },
  { value: 1_000_000, label: '1M' },
]

export function SettingsPage() {
  const { settings, patchSettings, session, showToast, signOut, loadModelCatalog } = useApp()
  const [draft, setDraft] = useState<Settings>(settings)
  const [error, setError] = useState<string | null>(null)
  const [leaveOpen, setLeaveOpen] = useState(false)

  useEffect(() => {
    if (session.mode === 'cloud') void loadModelCatalog()
  }, [session.mode, loadModelCatalog])

  const dirty =
    draft.apiBase !== settings.apiBase ||
    draft.contextLimit !== settings.contextLimit ||
    draft.compactRatio !== settings.compactRatio ||
    draft.autoCompact !== settings.autoCompact ||
    draft.agentEnabled !== settings.agentEnabled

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
      apiBase: draft.apiBase.trim().replace(/\/+$/, ''),
      contextLimit: draft.contextLimit,
      compactRatio: draft.compactRatio,
      autoCompact: draft.autoCompact,
      agentEnabled: draft.agentEnabled,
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
              登录、验证码、额度与官方模型都走这个地址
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

          <ModelSettings
            onContext={(value) => update('contextLimit', value)}
          />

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
            自己的 API Key 会加密同步到云端
            <br />
            换设备登录后可直接选用，不会回显明文
          </p>
        </div>
      </Page>

      <Dialog
        open={leaveOpen}
        title="放弃未保存的修改？"
        description="地址或上下文设置有改动，返回后会丢失。模型配置是即时保存的，不受影响。"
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
    </div>
  )
}
