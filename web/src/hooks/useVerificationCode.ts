import { useCallback, useEffect, useRef, useState } from 'react'
import { api, describeError, type CodePurpose } from '../api'

const RESEND_SECONDS = 60

interface SendPayload {
  email: string
  birthDate: string
  purpose: CodePurpose
}

interface SendResult {
  ok: boolean
  message?: string
}

/**
 * 验证码发送：60 秒倒计时 + 开发模式验证码回显 + 发送态。
 * 发送失败时返回中文提示，由页面就地展示。
 */
export function useVerificationCode() {
  const [seconds, setSeconds] = useState(0)
  const [sending, setSending] = useState(false)
  const [devCode, setDevCode] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (seconds <= 0) return
    const timer = window.setTimeout(() => setSeconds((value) => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [seconds])

  const send = useCallback(async (payload: SendPayload): Promise<SendResult> => {
    setSending(true)
    setNotice(null)
    setDevCode(null)
    try {
      const result = await api.sendCode(payload)
      if (!mounted.current) return { ok: true }
      setDevCode(result.devCode ? result.devCode : null)
      setNotice(`验证码已发送，${Math.round((result.expiresIn || 600) / 60)} 分钟内有效。`)
      setSeconds(RESEND_SECONDS)
      return { ok: true }
    } catch (error) {
      if (!mounted.current) return { ok: false }
      return { ok: false, message: describeError(error, '验证码发送失败，请稍后再试。') }
    } finally {
      if (mounted.current) setSending(false)
    }
  }, [])

  const reset = useCallback(() => {
    setSeconds(0)
    setDevCode(null)
    setNotice(null)
  }, [])

  return { seconds, sending, devCode, notice, send, reset, canSend: seconds === 0 && !sending }
}
