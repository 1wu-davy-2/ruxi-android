import { useState } from 'react'
import { Check, Cloud, Pencil, Plus, Server, Trash2 } from 'lucide-react'
import { Sheet, Dialog } from '../components/ui'
import { useApp } from '../store/AppStore'
import { formatContext } from '../lib/llm'
import type { CloudModelConfig } from '../lib/types'

type FormState = {
  id?: string
  provider: string
  baseUrl: string
  model: string
  apiKey: string
  contextLength: string
}

const EMPTY: FormState = {
  provider: '',
  baseUrl: 'https://api.deepseek.com/v1',
  model: 'deepseek-flash',
  apiKey: '',
  contextLength: '1000000',
}

export function ModelSettings({ onContext }: { onContext: (value: number) => void }) {
  const {
    settings,
    officialModels,
    modelConfigs,
    selectOfficialModel,
    activateModelConfig,
    saveModelConfig,
    removeModelConfig,
    showToast,
  } = useApp()

  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState<FormState>(EMPTY)
  const [editing, setEditing] = useState<CloudModelConfig | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<CloudModelConfig | null>(null)

  const active = settings.activeModelId

  function openAdd() {
    setEditing(null)
    setForm(EMPTY)
    setError(null)
    setFormOpen(true)
  }

  function openEdit(config: CloudModelConfig) {
    setEditing(config)
    setForm({
      id: config.id,
      provider: config.provider,
      baseUrl: config.baseUrl,
      model: config.model,
      apiKey: '',
      contextLength: config.contextLength ? String(config.contextLength) : '',
    })
    setError(null)
    setFormOpen(true)
  }

  async function submit() {
    if (!form.provider.trim()) {
      setError('给这套配置起个名字')
      return
    }
    if (!form.baseUrl.trim().startsWith('http')) {
      setError('Base URL 需要以 http:// 或 https:// 开头')
      return
    }
    if (!form.model.trim()) {
      setError('请填写模型名')
      return
    }
    if (form.apiKey.trim().length < 8) {
      setError(editing ? '修改配置需要重新填写 API Key' : '请填写 API Key')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await saveModelConfig({
        provider: form.provider.trim(),
        baseUrl: form.baseUrl.trim(),
        model: form.model.trim(),
        apiKey: form.apiKey.trim(),
        contextLength: form.contextLength ? Number(form.contextLength) : null,
        active: true,
      })
      if (form.contextLength) onContext(Number(form.contextLength))
      setFormOpen(false)
      showToast('配置已保存并设为当前使用')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function activate(config: CloudModelConfig) {
    try {
      await activateModelConfig(config.id)
      if (config.contextLength) onContext(config.contextLength)
      showToast(`已切换到「${config.provider}」`)
    } catch (err) {
      showToast((err as Error).message)
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    try {
      await removeModelConfig(deleteTarget.id)
      showToast('配置已删除')
    } catch (err) {
      showToast((err as Error).message)
    } finally {
      setDeleteTarget(null)
    }
  }

  return (
    <section className="card">
      <div className="between">
        <div className="row" style={{ gap: 8 }}>
          <Cloud size={19} color="var(--rose)" />
          <h2 className="h2">模型接入</h2>
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={openAdd}>
          <Plus size={15} />
          添加配置
        </button>
      </div>
      <p className="meta" style={{ marginTop: 6 }}>
        默认使用云端提供的官方模型；也可以添加自己的中转站，选中后不扣云端次数。
      </p>

      <div className="section-title" style={{ marginTop: 16 }}>
        <h2>官方模型</h2>
      </div>
      {officialModels.length === 0 ? (
        <div className="card card--soft" style={{ padding: 12 }}>
          {/* 面向用户：不暴露 .env / OFFICIAL_MODELS 这类部署细节，
              那句提示属于运维，放在管理端更合适。 */}
          <p className="meta">
            官方模型暂未开放。你可以先在下方添加自己的中转站，选中后同样可以正常对话。
          </p>
        </div>
      ) : (
        <div className="list">
          {officialModels.map((model) => {
            const selected = active === `official:${model.id}`
            return (
              <button
                key={model.id}
                type="button"
                className="list-row"
                onClick={() => {
                  selectOfficialModel(model.id)
                  if (model.contextLength) onContext(model.contextLength)
                }}
                style={{
                  borderColor: selected ? 'var(--rose)' : undefined,
                  background: selected
                    ? 'color-mix(in srgb, var(--rose) 10%, var(--surface))'
                    : undefined,
                }}
              >
                <span className="list-row__icon"><Cloud size={18} /></span>
                <span className="grow">
                  <span className="h3">{model.label}</span>
                  <span className="meta" style={{ display: 'block', marginTop: 2 }}>
                    {model.model}
                    {model.contextLength ? ` · 上下文 ${formatContext(model.contextLength)}` : ''}
                  </span>
                </span>
                {selected ? <Check size={18} color="var(--rose)" /> : null}
              </button>
            )
          })}
        </div>
      )}

      <div className="section-title" style={{ marginTop: 18 }}>
        <h2>我的配置</h2>
      </div>
      {modelConfigs.length === 0 ? (
        <p className="meta">还没有自己的配置。添加后密钥会加密保存在云端，换机也能用。</p>
      ) : (
        <div className="list">
          {modelConfigs.map((config) => {
            const selected = active === config.id
            return (
              <div key={config.id} className="list-row" style={{ alignItems: 'flex-start' }}>
                <button
                  type="button"
                  onClick={() => void activate(config)}
                  style={{ display: 'contents' }}
                  aria-label={`使用 ${config.provider}`}
                >
                  <span className="list-row__icon"><Server size={18} /></span>
                  <span className="grow" style={{ textAlign: 'left' }}>
                    <span className="row" style={{ gap: 8 }}>
                      <span className="h3">{config.provider}</span>
                      {selected ? <span className="badge badge--rose">使用中</span> : null}
                    </span>
                    <span className="meta" style={{ display: 'block', marginTop: 2 }}>
                      {config.model} · ••••{config.keyHint}
                    </span>
                    <span className="meta truncate" style={{ display: 'block', maxWidth: 240 }}>
                      {config.baseUrl}
                    </span>
                  </span>
                </button>
                <span className="row" style={{ gap: 2, flex: 'none' }}>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="编辑配置"
                    onClick={() => openEdit(config)}
                  >
                    <Pencil size={17} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="删除配置"
                    onClick={() => setDeleteTarget(config)}
                  >
                    <Trash2 size={17} />
                  </button>
                </span>
              </div>
            )
          })}
        </div>
      )}

      <p className="meta" style={{ marginTop: 12 }}>
        官方模型会扣云端次数；自己的配置直接走你的中转站，不扣次数。
      </p>

      <Sheet
        open={formOpen}
        title={editing ? '编辑模型配置' : '添加模型配置'}
        description="密钥会加密保存在云端，App 不会回显明文"
        onClose={() => setFormOpen(false)}
        footer={
          <button type="button" className="btn btn--primary btn--block" onClick={submit} disabled={saving}>
            {saving ? '正在保存…' : '保存并设为当前使用'}
          </button>
        }
      >
        <div className="stack stack-3">
          <label className="field">
            <span className="field__label">配置名称</span>
            <input
              className="input"
              value={form.provider}
              onChange={(event) => setForm({ ...form, provider: event.target.value })}
              placeholder="例如：我的 DeepSeek"
              maxLength={32}
            />
          </label>
          <label className="field">
            <span className="field__label">Base URL</span>
            <input
              className="input mono"
              value={form.baseUrl}
              onChange={(event) => setForm({ ...form, baseUrl: event.target.value })}
              placeholder="https://api.deepseek.com/v1"
              inputMode="url"
            />
          </label>
          <label className="field">
            <span className="field__label">模型名</span>
            <input
              className="input mono"
              value={form.model}
              onChange={(event) => setForm({ ...form, model: event.target.value })}
              placeholder="deepseek-flash"
            />
          </label>
          <label className="field">
            <span className="field__label">
              API Key
              <span className="field__hint">{editing ? '修改时需重新填写' : '只加密上传一次'}</span>
            </span>
            <input
              className="input mono"
              type="password"
              value={form.apiKey}
              onChange={(event) => setForm({ ...form, apiKey: event.target.value })}
              placeholder="sk-…"
              autoComplete="off"
            />
          </label>
          <label className="field">
            <span className="field__label">
              上下文长度
              <span className="field__hint">可选，用于计算使用比</span>
            </span>
            <input
              className="input mono"
              inputMode="numeric"
              value={form.contextLength}
              onChange={(event) =>
                setForm({ ...form, contextLength: event.target.value.replace(/\D/g, '') })
              }
              placeholder="1000000"
            />
          </label>
          {error ? <p className="field__error" role="alert">{error}</p> : null}
        </div>
      </Sheet>

      <Dialog
        open={Boolean(deleteTarget)}
        title="删除这套配置？"
        description="删除后需要重新填写密钥才能恢复。"
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDeleteTarget(null)}>
              取消
            </button>
            <button type="button" className="btn btn--danger btn--sm" onClick={confirmDelete}>
              删除
            </button>
          </>
        }
      />
    </section>
  )
}
