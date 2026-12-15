import { useState } from 'react'
import { uploadLogo } from '../../../features/templates/api/publicTemplatesApi'
import type { Logo } from '../../../features/templates/model/templates.types'
import { ApiError } from '../../../shared/api/apiClient'
import { getErrorMessage } from '../../../shared/api/getErrorMessage'

export function useLogoSending(templateId: string, recipientId: string | null) {
  const [error, setError] = useState<string | null>(null)
  const [isSending, setIsSending] = useState(false)
  const [sent, setSent] = useState<Logo | null>(null)

  async function send(company: string, preparePng: () => Promise<Blob>) {
    setError(null)
    setIsSending(true)

    try {
      setSent(await uploadLogo(templateId, recipientId, company, await preparePng()))
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? getErrorMessage(requestError)
          : 'Не удалось отправить логотип. Попробуйте ещё раз.',
      )
    } finally {
      setIsSending(false)
    }
  }

  return { error, isSending, send, sent }
}
