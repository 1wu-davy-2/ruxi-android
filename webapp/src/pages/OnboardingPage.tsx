import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Page } from '../components/ui'
import { navigate } from '../lib/router'

const STEPS = [
  {
    index: '01',
    title: '聊天',
    body: '所有会话都在这里。每次发送消耗 1 次额度，剩余次数在「我的」里一眼能看到。',
  },
  {
    index: '02',
    title: '预设',
    body: '从六张内置角色卡开始，也可以导入你在其他平台写好的角色。点开就能接上第一句话。',
  },
  {
    index: '03',
    title: '边界',
    body: '每张卡都有安全词。说出它，剧情立即停下，不需要解释。你的边界永远优先。',
  },
]

export function OnboardingPage({ onDone }: { onDone?: () => void }) {
  const [step, setStep] = useState(0)
  const current = STEPS[step]

  function finish() {
    localStorage.setItem('ruxi.react.intro', '1')
    onDone?.()
    navigate({ name: 'chats' }, { replace: true })
  }

  return (
    <div className="screen">
      <Page>
        <div className="between" style={{ paddingTop: 12 }}>
          <span className="eyebrow">RUXI · 入戏</span>
          <button type="button" className="text-btn" onClick={finish}>
            跳过
          </button>
        </div>

        <div
          className="center stack"
          style={{ minHeight: '52dvh', justifyContent: 'center', alignItems: 'flex-start' }}
        >
          <span
            className="mono"
            style={{
              fontSize: 56,
              lineHeight: 1,
              color: 'var(--rose)',
              opacity: 0.55,
              letterSpacing: '0.08em',
            }}
          >
            {current.index}
          </span>
          <h1 className="display" style={{ marginTop: 18 }}>
            {current.title}
          </h1>
          <p className="body" style={{ marginTop: 14, maxWidth: 320 }}>
            {current.body}
          </p>
        </div>

        <div className="row" style={{ gap: 7, justifyContent: 'center', marginBottom: 22 }}>
          {STEPS.map((item, index) => (
            <span
              key={item.index}
              style={{
                width: index === step ? 22 : 7,
                height: 7,
                borderRadius: 99,
                background: index === step ? 'var(--rose)' : 'var(--line-strong)',
                transition: 'all 220ms cubic-bezier(0.2,0,0,1)',
              }}
            />
          ))}
        </div>

        <div className="row" style={{ gap: 10 }}>
          {step > 0 ? (
            <button type="button" className="btn btn--ghost" onClick={() => setStep(step - 1)}>
              上一步
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn--primary grow"
            onClick={() => (step === STEPS.length - 1 ? finish() : setStep(step + 1))}
          >
            {step === STEPS.length - 1 ? '开始使用' : '下一步'}
            <ArrowRight size={18} />
          </button>
        </div>
      </Page>
    </div>
  )
}
