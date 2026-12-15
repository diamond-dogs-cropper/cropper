import { useState } from 'react'
import { uploadLogo } from '../../../features/templates/api/publicTemplatesApi'
import type { Logo } from '../../../features/templates/model/templates.types'
import { ApiError } from '../../../shared/api/apiClient'
import { getErrorMessage } from '../../../shared/api/getErrorMessage'
import { getErrorText } from '../../../shared/lib/getErrorText'

export function useLogoSending(templateId: string, recipientId: string | null) {
  const [error, setError] = useState<string | null>(null)
  const [isSending, setIsSending] = useState(false)
  const [sent, setSent] = useState<Logo | null>(null)

  async function upload(company: string, png: Blob) {
    try {
      setSent(await uploadLogo(templateId, recipientId, company, png))
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? getErrorMessage(requestError)
          : 'Не удалось отправить логотип. Попробуйте ещё раз.',
      )
    }
  }

  async function send(company: string, preparePng: () => Promise<Blob>) {
    setError(null)
    setIsSending(true)

    // Ошибка подготовки файла говорит, что исправить («больше 10 МБ, уменьшите масштаб»),
    // поэтому показываем её как есть, а сбой сети — общей фразой.
    try {
      await upload(company, await preparePng())
    } catch (prepareError) {
      setError(getErrorText(prepareError, 'Не удалось подготовить файл'))
    } finally {
      setIsSending(false)
    }
  }

  return { error, isSending, send, sent }
}
