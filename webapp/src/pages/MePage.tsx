import {
  ChevronRight,
  Cloud,
  FileDown,
  HardDrive,
  Info,
  LogOut,
  Mail,
  Palette,
  Phone,
  Plus,
  Settings2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { AppBar, Page, SwitchRow } from '../components/ui'
import { useApp } from '../store/AppStore'
import { navigate } from '../lib/router'
import { formatTokens } from '../lib/format'
import type { ThemeMode } from '../lib/types'

const PLAN_LABEL: Record<string, string> = {
  FREE: 'FREE',
  PRO: 'PRO',
  VIP: 'VIP',
  ADMIN: 'ADMIN',
}

export function MePage() {
  const { settings, patchSettings, session, quota, presets, chats, signOut, showToast } = useApp()

  const name =
    session.mode === 'cloud'
      ? session.user.username
      : session.mode === 'demo'
        ? '访客'
        : '未登录'
  const email = session.mode === 'cloud' ? session.user.email : '本地体验，不连接云端'
  const phone = session.mode === 'cloud' ? session.user.phone : '—'
  const total = quota?.total ?? 30
  const remaining = quota?.remaining ?? 30
  const used = quota?.used ?? 0
  const ringPercent = total > 0 ? Math.max(0, Math.min(100, (remaining / total) * 100)) : 0

  async function handleSignOut() {
    await signOut()
    showToast('已退出登录')
    navigate({ name: 'auth', mode: 'login' }, { replace: true })
  }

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
          <div className="quota-hero">
            <div className="grow">
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <span className="badge badge--rose">
                  {session.mode === 'cloud'
                    ? PLAN_LABEL[quota?.plan ?? 'FREE'] ?? 'FREE'
                    : session.mode === 'demo'
                      ? '本地体验'
                      : '未登录'}
                </span>
                {session.mode === 'cloud' ? (
                  <span className="badge">
                    <Cloud size={13} />
                    已同步
                  </span>
                ) : (
                  <span className="badge">
                    <HardDrive size={13} />
                    仅本机
                  </span>
                )}
              </div>
              <h1
                className="display"
                style={{ fontSize: 30, marginTop: 12, letterSpacing: '0.04em' }}
              >
                {name}
              </h1>
              <p className="small" style={{ marginTop: 6 }}>
                {email}
              </p>
            </div>

            <div
              className="ring"
              style={{
                background: `conic-gradient(var(--rose) ${ringPercent}%, var(--surface-3) 0)`,
              }}
              role="img"
              aria-label={`本月剩余 ${remaining} 次，共 ${total} 次`}
            >
              <div className="ring__inner">
                <span className="ring__value">{formatTokens(remaining)}</span>
                <span className="ring__label">次剩余</span>
              </div>
            </div>
          </div>

          <div className="divider" />

          <div className="between">
            <div>
              <div className="meta">本月已用</div>
              <div className="h3" style={{ marginTop: 2 }}>
                {formatTokens(used)} / {formatTokens(total)} 次
              </div>
            </div>
            <button
              type="button"
              className="text-btn"
              onClick={() => navigate({ name: 'settings' })}
            >
              额度与模型
              <ChevronRight size={16} />
            </button>
          </div>
        </section>

        <div className="section-title">
          <h2>常用</h2>
        </div>

        <div className="quick-grid">
          <button
            type="button"
            className="quick"
            onClick={() => navigate({ name: 'import' })}
          >
            <span className="quick__icon"><FileDown size={19} /></span>
            <span className="quick__label">导入预设</span>
            <span className="quick__sub">从其他平台搬一张卡</span>
          </button>
          <button
            type="button"
            className="quick"
            onClick={() => navigate({ name: 'preset-new' })}
          >
            <span className="quick__icon"><Plus size={19} /></span>
            <span className="quick__label">新建角色</span>
            <span className="quick__sub">从一句话开始写</span>
          </button>
          <button
            type="button"
            className="quick"
            onClick={() => navigate({ name: 'settings' })}
          >
            <span className="quick__icon"><Sparkles size={19} /></span>
            <span className="quick__label">模型接入</span>
            <span className="quick__sub">
              {settings.llmModel ? settings.llmModel : '还没配置中转站'}
            </span>
          </button>
          <button
            type="button"
            className="quick"
            onClick={() => navigate({ name: 'settings' })}
          >
            <span className="quick__icon"><Palette size={19} /></span>
            <span className="quick__label">外观与可读性</span>
            <span className="quick__sub">
              {settings.theme === 'dark' ? '深色' : settings.theme === 'light' ? '浅色' : '跟随系统'}
              {' · '}
              {settings.contrast === 'high' ? '高对比' : '标准'}
            </span>
          </button>
        </div>

        <div className="section-title">
          <h2>账号与安全</h2>
        </div>
        <div className="card card--flush">
          <div style={{ padding: '0 16px' }}>
            <div className="pref-row">
              <div className="row" style={{ gap: 10 }}>
                <Mail size={18} color="var(--text-2)" />
                <span className="pref-row__label">邮箱</span>
              </div>
              <span className="meta truncate" style={{ maxWidth: 200 }}>{email}</span>
            </div>
            <div className="pref-row">
              <div className="row" style={{ gap: 10 }}>
                <Phone size={18} color="var(--text-2)" />
                <span className="pref-row__label">手机号</span>
              </div>
              <span className="meta mono">{phone}</span>
            </div>
            <div className="pref-row">
              <div className="row" style={{ gap: 10 }}>
                <ShieldCheck size={18} color="var(--text-2)" />
                <span className="pref-row__label">安全词</span>
              </div>
              <span className="meta">每张卡单独设置，默认「红灯」</span>
            </div>
          </div>
        </div>

        {session.mode !== 'cloud' ? (
          <button
            type="button"
            className="btn btn--primary btn--block"
            style={{ marginTop: 12 }}
            onClick={() => navigate({ name: 'auth', mode: 'login' }, { replace: true })}
          >
            连接云端账号
          </button>
        ) : null}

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
          <div className="divider" />
          <div className="between">
            <span className="meta">预设</span>
            <span className="meta mono">{presets.length} 张</span>
          </div>
          <div className="between" style={{ marginTop: 8 }}>
            <span className="meta">对话</span>
            <span className="meta mono">{chats.length} 段</span>
          </div>
        </div>

        <button
          type="button"
          className="btn btn--danger btn--block"
          style={{ marginTop: 16 }}
          onClick={handleSignOut}
        >
          <LogOut size={18} />
          退出登录
        </button>

        <p className="meta" style={{ textAlign: 'center', marginTop: 16, lineHeight: 1.8 }}>
          入戏仅面向年满 18 周岁的用户
          <br />
          所有边界设置与安全词始终优先
        </p>
      </Page>
    </div>
  )
}
