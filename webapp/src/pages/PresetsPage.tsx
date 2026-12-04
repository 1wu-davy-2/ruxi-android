import { FileDown, Pencil, Plus } from 'lucide-react'
import { AppBar, Avatar, Page } from '../components/ui'
import { useApp } from '../store/AppStore'
import { navigate } from '../lib/router'

export function PresetsPage() {
  const { presets, createChat, showToast } = useApp()

  async function open(presetId: string) {
    const preset = presets.find((item) => item.id === presetId)
    if (!preset) return
    try {
      const chat = await createChat(preset)
      navigate({ name: 'chat', id: chat.id })
    } catch (error) {
      showToast((error as Error).message)
    }
  }

  return (
    <div className="screen">
      <AppBar
        title="预设"
        subtitle={`${presets.length} 张角色卡`}
        actions={
          <>
            <button
              type="button"
              className="icon-btn"
              aria-label="导入预设"
              onClick={() => navigate({ name: 'import' })}
            >
              <FileDown size={22} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="新建预设"
              onClick={() => navigate({ name: 'preset-new' })}
            >
              <Plus size={24} />
            </button>
          </>
        }
      />

      <Page>
        <p className="small" style={{ marginBottom: 18 }}>
          点一张卡就直接开聊；右上角可以导入其他平台导出的角色卡。
        </p>

        <div className="list stagger">
          {presets.map((preset) => (
            <div key={preset.id} style={{ position: 'relative' }}>
              <button
                type="button"
                className="list-row"
                style={{ paddingRight: 56, alignItems: 'flex-start' }}
                onClick={() => open(preset.id)}
              >
                <Avatar name={preset.name} />
                <span className="grow">
                  <span className="row" style={{ gap: 8 }}>
                    <span className="h3">{preset.name}</span>
                    {preset.source ? (
                      <span className="badge" style={{ padding: '3px 8px', fontSize: 12 }}>
                        {preset.source}
                      </span>
                    ) : null}
                  </span>
                  <span
                    className="small"
                    style={{ display: 'block', marginTop: 4, color: 'var(--text-2)' }}
                  >
                    {preset.tagline}
                  </span>
                  {preset.description ? (
                    <span
                      className="meta clamp-2"
                      style={{ display: 'block', marginTop: 6 }}
                    >
                      {preset.description}
                    </span>
                  ) : null}
                </span>
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={`编辑 ${preset.name}`}
                onClick={() => navigate({ name: 'preset-edit', id: preset.id })}
                style={{ position: 'absolute', right: 8, top: 8 }}
              >
                <Pencil size={18} />
              </button>
            </div>
          ))}

          <button
            type="button"
            className="list-row"
            style={{
              borderStyle: 'dashed',
              justifyContent: 'center',
              minHeight: 64,
              color: 'var(--rose)',
              background: 'transparent',
            }}
            onClick={() => navigate({ name: 'preset-new' })}
          >
            <Plus size={20} />
            <span className="h3" style={{ color: 'var(--rose)' }}>
              新建一张角色卡
            </span>
          </button>
        </div>
      </Page>
    </div>
  )
}
