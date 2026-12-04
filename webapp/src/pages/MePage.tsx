import {
  ChevronRight,
  Cloud,
  FileDown,
  HardDrive,
  Info,
  Plus,
  Settings2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { AppBar, Avatar, Page, SwitchRow } from '../components/ui'
import { useApp } from '../store/AppStore'
import { navigate } from '../lib/router'
import { formatContext } from '../lib/llm'
import type { ThemeMode } from '../lib/types'

export function MePage() {
  const { settings, patchSettings, session, presets, chats, activeModel, quota } = useApp()

  const name =
    settings.userName.trim() ||
    (session.mode === 'demo' ? '访客' : session.mode === 'cloud' ? '我' : '未登录')

  const themeLabel =
    settings.theme === 'dark' ? '深色' : settings.theme === 'light' ? '浅色' : '跟随系统'

  return (
    <div className="screen">
      <AppBar
        title="我的"
        actions={
          <button
            type="button"
            className="icon-btn"
            aria-label="设置"
            onClick={() => navigate({ name: 'settings' })}
          >
            <Settings2 size={22} />
          </button>
        }
      />

      <Page>
        <section className="card card--hero">
          <div className="row" style={{ gap: 16, alignItems: 'center' }}>
            <Avatar name={name} size="lg" />
            <div className="grow">
              <h1 className="display" style={{ fontSize: 26, marginTop: 0, letterSpacing: '0.02em' }}>
                {name}
              </h1>
              <p className="small" style={{ marginTop: 4 }}>
                {session.mode === 'cloud' ? '已登录，对话同步到云端' : '设定与对话都存在本机'}
              </p>
            </div>
            <span className="badge">
              <HardDrive size={13} />
              {session.mode === 'cloud' ? '已同步' : '本地'}
            </span>
          </div>

          {quota ? (
            <>
              <div className="divider" />
              <div className="between">
                <div>
                  <span className="meta">本月剩余</span>
                  <span
                    className="ring__value"
                    style={{ display: 'block', fontSize: 24, marginTop: 2 }}
                  >
                    {quota.remaining}
                    <span className="meta" style={{ fontSize: 13, marginLeft: 4 }}>
                      / {quota.total} 次
                    </span>
                  </span>
                </div>
                <span className="badge badge--rose">{quota.plan}</span>
              </div>
            </>
          ) : null}

          <div className="divider" />

          <div className="row" style={{ gap: 24 }}>
            <button
              type="button"
              onClick={() => navigate({ name: 'presets' }, { replace: true })}
              style={{ textAlign: 'left' }}
            >
              <span className="ring__value" style={{ fontSize: 20 }}>{presets.length}</span>
              <span className="meta" style={{ display: 'block' }}>张预设</span>
            </button>
            <button
              type="button"
              onClick={() => navigate({ name: 'chats' }, { replace: true })}
              style={{ textAlign: 'left' }}
            >
              <span className="ring__value" style={{ fontSize: 20 }}>{chats.length}</span>
              <span className="meta" style={{ display: 'block' }}>段对话</span>
            </button>
            <button
              type="button"
              onClick={() => navigate({ name: 'settings' })}
              style={{ marginLeft: 'auto', textAlign: 'right' }}
            >
              <span className="meta">当前模型</span>
              <span
                className="small truncate"
                style={{ display: 'block', color: 'var(--text)', maxWidth: 150 }}
              >
                {activeModel ? activeModel.label : '未选择'}
              </span>
              <span className="meta">
                {activeModel?.contextLength
                  ? `上下文 ${formatContext(activeModel.contextLength)}`
                  : `上下文 ${formatContext(settings.contextLimit)}`}
              </span>
            </button>
          </div>
        </section>

        <div className="section-title">
          <h2>常用</h2>
        </div>

        <div className="quick-grid">
          <button type="button" className="quick" onClick={() => navigate({ name: 'import' })}>
            <span className="quick__icon"><FileDown size={19} /></span>
            <span className="quick__label">导入预设</span>
            <span className="quick__sub">从其他平台搬一张卡</span>
          </button>
          <button type="button" className="quick" onClick={() => navigate({ name: 'preset-new' })}>
            <span className="quick__icon"><Plus size={19} /></span>
            <span className="quick__label">新建角色</span>
            <span className="quick__sub">从一句话开始写</span>
          </button>
          {/* 外观设置就在下面，这里不再放重复入口；模型接入独占一行更醒目 */}
          <button
            type="button"
            className="quick quick--wide"
            onClick={() => navigate({ name: 'settings' })}
          >
            <span className="quick__icon">
              {activeModel?.official ? <Cloud size={19} /> : <Sparkles size={19} />}
            </span>
            <span className="grow">
              <span className="quick__label">模型接入</span>
              <span className="quick__sub truncate" style={{ display: 'block' }}>
                {activeModel
                  ? `${activeModel.label} · ${activeModel.model}`
                  : '还没选择模型，先去设置里选一个'}
              </span>
            </span>
            <ChevronRight size={18} className="chevron" />
          </button>
        </div>

        <div className="section-title">
          <h2>外观与可读性</h2>
        </div>
        <div className="card">
          <div className="pref-row">
            <div>
              <div className="pref-row__label">主题</div>
              <div className="pref-row__sub">低亮度环境下建议浅色或高对比</div>
            </div>
            <div className="segmented segmented--compact" role="tablist" aria-label="主题">
              {(
                [
                  ['dark', '深色'],
                  ['light', '浅色'],
                  ['system', '跟随'],
                ] as [ThemeMode, string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={settings.theme === value}
                  onClick={() => patchSettings({ theme: value })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <SwitchRow
            label="高对比度"
            description="次要文字提亮到正文级别，边框更清楚"
            checked={settings.contrast === 'high'}
            onChange={(next) => patchSettings({ contrast: next ? 'high' : 'normal' })}
          />

          <SwitchRow
            label="大字号"
            description="正文与说明文字整体放大一档"
            checked={settings.font === 'large'}
            onChange={(next) => patchSettings({ font: next ? 'large' : 'normal' })}
          />

          <SwitchRow
            label="动效"
            description="关闭后页面转场与列表动画立即完成"
            checked={settings.motion === 'on'}
            onChange={(next) => patchSettings({ motion: next ? 'on' : 'off' })}
          />
        </div>

        <div className="section-title">
          <h2>对话与数据</h2>
        </div>
        <div className="card card--flush">
          <div style={{ padding: '0 16px' }}>
            <button
              type="button"
              className="pref-row"
              style={{ width: '100%', textAlign: 'left' }}
              onClick={() => navigate({ name: 'presets' }, { replace: true })}
            >
              <span className="row" style={{ gap: 10 }}>
                <Sparkles size={18} color="var(--text-2)" />
                <span className="pref-row__label">预设管理</span>
              </span>
              <span className="row" style={{ gap: 4 }}>
                <span className="meta mono">{presets.length}</span>
                <ChevronRight size={16} className="chevron" />
              </span>
            </button>

            <button
              type="button"
              className="pref-row"
              style={{ width: '100%', textAlign: 'left' }}
              onClick={() => navigate({ name: 'settings' })}
            >
              <span className="row" style={{ gap: 10 }}>
                <ShieldCheck size={18} color="var(--text-2)" />
                <span>
                  <span className="pref-row__label">安全词与边界</span>
                  <span className="pref-row__sub">每张卡单独设置，默认「红灯」</span>
                </span>
              </span>
              <ChevronRight size={16} className="chevron" />
            </button>
          </div>
        </div>

        <div className="section-title">
          <h2>关于</h2>
        </div>
        <div className="card">
          <div className="between">
            <div className="row" style={{ gap: 10 }}>
              <Info size={18} color="var(--text-2)" />
              <span className="pref-row__label">版本</span>
            </div>
            <span className="meta mono">0.7.0 · React</span>
          </div>
        </div>

        <p className="meta" style={{ textAlign: 'center', marginTop: 16, lineHeight: 1.8 }}>
          入戏仅面向年满 18 周岁的用户
          <br />
          所有边界设置与安全词始终优先
        </p>
      </Page>
    </div>
  )
}
