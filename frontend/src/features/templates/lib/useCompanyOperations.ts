import { useState } from 'react'
import { getErrorMessage } from '../../../shared/api/getErrorMessage'
import type { ConfirmOptions } from '../../../shared/ui/ConfirmDialog'
import {
  addRecipients,
  deleteRecipient,
  getRecipients,
  inviteRecipients,
  updateRecipient,
  type NewRecipient,
} from '../api/recipientsApi'
import { deleteLogo } from '../api/templatesApi'
import type { Logo, Recipient, RecipientChanges, Template } from '../model/templates.types'
import { formatCompanyCount, getCompanyName } from './companies'
import { upsertRecipients, type CompanyData } from './useCompanyData'

export interface Notice {
  text: string
  tone: 'success' | 'error'
}

type Update = (change: (data: CompanyData) => CompanyData) => void
type Confirm = (options: ConfirmOptions) => Promise<boolean>

interface OperationContext {
  confirm: Confirm
  run: (id: string, action: () => Promise<void>) => Promise<void>
  setNotice: (notice: Notice) => void
  templateId: string
  update: Update
}

const INVITE_BATCH = 10

function inviteNotice(recipients: Recipient[], sent: number, error: string | null): Notice {
  if (error) {
    return { text: `Отправлено ${String(sent)} из ${String(recipients.length)}. ${error}`, tone: 'error' }
  }
  if (sent === 0) {
    return { text: 'Письма не отправлены: список компаний изменился. Обновите страницу', tone: 'error' }
  }
  if (recipients.length === 1) {
    return { text: `Письмо отправлено: «${getCompanyName(recipients[0])}»`, tone: 'success' }
  }
  return { text: `Письма отправлены: ${String(sent)}`, tone: 'success' }
}

async function save(context: OperationContext, recipient: Recipient, changes: RecipientChanges) {
  const saved = await updateRecipient(context.templateId, recipient.id, changes)
  context.update(data => ({ ...data, recipients: upsertRecipients(data.recipients, [saved]) }))
}

function change(context: OperationContext, recipient: Recipient, changes: RecipientChanges) {
  const name = getCompanyName(recipient)
  const labels = { done: 'отмечено «Логотип есть»', skip: 'отмечено «Не нужен»' }
  const text = changes.mark ? `«${name}»: ${labels[changes.mark]}` : `«${name}»: отметка снята`
  void context.run(recipient.id, async () => {
    await save(context, recipient, changes)
    context.setNotice({ text, tone: 'success' })
  })
}

async function bind(context: OperationContext, recipient: Recipient, logo: Logo) {
  const isConfirmed =
    !recipient.logo ||
    (await context.confirm({
      action: 'Заменить',
      message: `У «${getCompanyName(recipient)}» уже есть логотип. Новый займёт его место, а прежний останется в списке как «Не из списка».`,
      title: 'Заменить логотип?',
    }))
  if (!isConfirmed) {
    return
  }
  await context.run(logo.id, async () => {
    await updateRecipient(context.templateId, recipient.id, { logo_id: logo.id })
    const recipients = await getRecipients(context.templateId)
    context.update(data => ({ ...data, recipients }))
    context.setNotice({ text: `Логотип привязан к «${getCompanyName(recipient)}»`, tone: 'success' })
  })
}

async function remove(context: OperationContext, recipient: Recipient) {
  const keepsLogo = recipient.logo
    ? 'Присланный логотип останется — он появится как «Не из списка».'
    : 'Именная ссылка компании перестанет быть именной.'
  const isConfirmed = await context.confirm({
    action: 'Удалить',
    message: keepsLogo,
    title: `Удалить «${getCompanyName(recipient)}» из списка?`,
    tone: 'danger',
  })
  if (!isConfirmed) {
    return
  }
  await context.run(recipient.id, async () => {
    await deleteRecipient(context.templateId, recipient.id)
    context.update(data => ({ ...data, recipients: data.recipients.filter(item => item.id !== recipient.id) }))
  })
}

async function removeLogo(context: OperationContext, logo: Logo, company: string) {
  const isConfirmed = await context.confirm({
    action: 'Удалить',
    message: 'Вернуть его будет нельзя.',
    title: `Удалить логотип «${company}»?`,
    tone: 'danger',
  })
  if (!isConfirmed) {
    return
  }
  await context.run(logo.id, async () => {
    await deleteLogo(context.templateId, logo.id)
    context.update(data => ({
      logos: data.logos.filter(item => item.id !== logo.id),
      recipients: data.recipients.map(item =>
        item.logo?.id === logo.id ? { ...item, logo: null } : item,
      ),
    }))
  })
}

async function sendInvites(context: OperationContext, recipients: Recipient[]) {
  let sent = 0
  let error: string | null = null
  // Письмо уходит за 1–3 с, поэтому шлём пачками: один долгий запрос упёрся бы в таймаут nginx.
  for (let start = 0; start < recipients.length && !error; start += INVITE_BATCH) {
    const batch = recipients.slice(start, start + INVITE_BATCH).map(item => item.id)
    const result = await inviteRecipients(context.templateId, batch)
    context.update(data => ({ ...data, recipients: upsertRecipients(data.recipients, result.recipients) }))
    sent += result.recipients.length
    error = result.error
    if (!error && start + INVITE_BATCH < recipients.length) {
      context.setNotice({ text: `Отправляем письма: ${String(sent)} из ${String(recipients.length)}…`, tone: 'success' })
    }
  }
  context.setNotice(inviteNotice(recipients, sent, error))
}

async function invite(context: OperationContext, recipients: Recipient[]) {
  const reminders = recipients.filter(item => item.invited_at).length
  const isConfirmed =
    recipients.length === 1 ||
    (await context.confirm({
      action: 'Отправить',
      message: `Каждой компании уйдёт её именная ссылка. Новых писем: ${String(recipients.length - reminders)}, напоминаний: ${String(reminders)}.`,
      title: `Отправить письма: ${formatCompanyCount(recipients.length)}?`,
    }))
  if (!isConfirmed) {
    return
  }
  await context.run(recipients.length === 1 ? recipients[0].id : 'invite', () =>
    sendInvites(context, recipients),
  )
}

async function add(context: OperationContext, items: NewRecipient[]) {
  const added = await addRecipients(context.templateId, items)
  context.update(data => ({ ...data, recipients: [...data.recipients, ...added] }))
  context.setNotice({
    text: `Добавлено: ${formatCompanyCount(added.length)}. Отправьте им письма или скопируйте именную ссылку в строке компании.`,
    tone: 'success',
  })
}

export function useCompanyOperations(template: Template, update: Update, confirm: Confirm) {
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  async function run(id: string, action: () => Promise<void>) {
    setNotice(null)
    setPendingId(id)
    try {
      await action()
    } catch (error) {
      setNotice({ text: getErrorMessage(error), tone: 'error' })
    } finally {
      setPendingId(null)
    }
  }

  const context: OperationContext = { confirm, run, setNotice, update, templateId: template.id }

  return {
    notice,
    pendingId,
    add: (items: NewRecipient[]) => add(context, items),
    bind: (recipient: Recipient, logo: Logo) => bind(context, recipient, logo),
    change: (recipient: Recipient, changes: RecipientChanges) => { change(context, recipient, changes) },
    invite: (recipients: Recipient[]) => invite(context, recipients),
    remove: (recipient: Recipient) => remove(context, recipient),
    removeLogo: (logo: Logo, company: string) => removeLogo(context, logo, company),
    save: (recipient: Recipient, changes: RecipientChanges) => save(context, recipient, changes),
  }
}
