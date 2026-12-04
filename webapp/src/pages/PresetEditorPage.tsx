import { useState } from 'react'
import { Check, Trash2 } from 'lucide-react'
import { AppBar, Dialog, Page } from '../components/ui'
import { useApp } from '../store/AppStore'
import { goBack, navigate } from '../lib/router'

export function PresetEditorPage({ id }: { id?: string }) {
  const { presets, savePreset, deletePreset, showToast } = useApp()
  const existing = id ? presets.find((preset) => preset.id === id) : undefined

  const [name, setName] = useState(existing?.name ?? '')
  const [tagline, setTagline] = useState(existing?.tagline ?? '')
  const [description, setDescription] = useState(existing?.description ?? '')
  const [personality, setPersonality] = useState(existing?.personality ?? '')
  const [speechStyle, setSpeechStyle] = useState(existing?.speechStyle ?? '')
  const [boundaries, setBoundaries] = useState(existing?.boundaries ?? '')
  const [safeword, setSafeword] = useState(existing?.safeword ?? '红灯')
  const [greeting, setGreeting] = useState(existing?.greeting ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function handleSave() {
    if (!name.trim()) {
      setError('至少给这张卡一个名字')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await savePreset({
        id: existing?.id,
        name,
        tagline,
        description,
        personality,
        speechStyle,
        boundaries,
        safeword,
        greeting,
      })
      showToast(existing ? '已保存修改' : '角色卡已创建')
      navigate({ name: 'presets' }, { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!existing) return
    await deletePreset(existing.id)
    setConfirmDelete(false)
    showToast('角色卡与相关对话已删除')
    navigate({ name: 'presets' }, { replace: true })
  }

  return (
    <div className="screen">
      <AppBar
        title={existing ? '编辑角色卡' : '新建角色卡'}
        onBack={() => goBack({ name: 'presets' })}
        actions={
          existing ? (
            <button
              type="button"
              className="icon-btn"
              aria-label="删除角色卡"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={20} />
            </button>
          ) : null
        }
      />

      <Page>
        <div className="stack stack-4">
          <div className="card">
            <h2 className="h2">她是谁</h2>
            <div className="stack stack-3" style={{ marginTop: 14 }}>
              <label className="field">
                <span className="field__label">名字</span>
                <input
                  className="input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="例如：沈砚"
                />
              </label>
              <label className="field">
                <span className="field__label">一句话</span>
                <input
                  className="input"
                  value={tagline}
                  onChange={(event) => setTagline(event.target.value)}
                  placeholder="旧书店老板，话少，记得你说过的每句"
                />
              </label>
              <label className="field">
                <span className="field__label">背景</span>
                <textarea
                  className="textarea"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="年龄、职业、你们怎么认识的、她现在在哪儿"
                  rows={5}
                />
              </label>
            </div>
          </div>

          <div className="card">
            <h2 className="h2">怎么说话</h2>
            <div className="stack stack-3" style={{ marginTop: 14 }}>
              <label className="field">
                <span className="field__label">性格</span>
                <textarea
                  className="textarea"
                  value={personality}
                  onChange={(event) => setPersonality(event.target.value)}
                  placeholder="克制、慢热、观察力强；不轻易许诺"
                  rows={3}
                />
              </label>
              <label className="field">
                <span className="field__label">说话方式</span>
                <textarea
                  className="textarea"
                  value={speechStyle}
                  onChange={(event) => setSpeechStyle(event.target.value)}
                  placeholder="短句，几乎没有感叹号，用动作代替情绪词"
                  rows={3}
                />
              </label>
            </div>
          </div>

          <div className="card">
            <h2 className="h2">边界</h2>
            <p className="meta" style={{ marginTop: 6 }}>
              安全词一旦出现，剧情立即停下
            </p>
            <div className="stack stack-3" style={{ marginTop: 14 }}>
              <label className="field">
                <span className="field__label">底线</span>
                <textarea
                  className="textarea"
                  value={boundaries}
                  onChange={(event) => setBoundaries(event.target.value)}
                  placeholder="不替我做决定；不涉及未成年人"
                  rows={3}
                />
              </label>
              <label className="field">
                <span className="field__label">安全词</span>
                <input
                  className="input"
                  value={safeword}
                  onChange={(event) => setSafeword(event.target.value)}
                  placeholder="红灯"
                />
              </label>
            </div>
          </div>

          <div className="card">
            <h2 className="h2">第一句话</h2>
            <p className="meta" style={{ marginTop: 6 }}>
              打开对话时，她会先说这一句
            </p>
            <textarea
              className="textarea"
              value={greeting}
              onChange={(event) => setGreeting(event.target.value)}
              placeholder="这么晚才来。书给你留着，茶也还热。"
              rows={3}
              style={{ marginTop: 12 }}
            />
          </div>

          {error ? (
            <p className="field__error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </Page>

      <div
        style={{
          padding: '12px var(--page-x) calc(12px + env(safe-area-inset-bottom))',
          borderTop: '1px solid var(--line)',
          background: 'var(--bg)',
        }}
      >
        <button
          type="button"
          className="btn btn--primary btn--block"
          onClick={handleSave}
          disabled={saving}
        >
          <Check size={18} />
          {saving ? '正在保存…' : existing ? '保存修改' : '创建角色卡'}
        </button>
      </div>

      <Dialog
        open={confirmDelete}
        title="删除这张角色卡？"
        description="与她的对话也会一起删除，无法恢复。"
        onClose={() => setConfirmDelete(false)}
        footer={
          <>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmDelete(false)}>
              取消
            </button>
            <button type="button" className="btn btn--danger btn--sm" onClick={handleDelete}>
              删除
            </button>
          </>
        }
      />
    </div>
  )
}
