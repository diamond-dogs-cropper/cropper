import { beforeEach, describe, expect, it } from 'vitest'
import { makeLogo, makeRecipient, makeTemplate } from '../../../test/factories'
import { json, mockApi, noContent } from '../../../test/http'
import { getPublicTemplate, uploadLogo } from './publicTemplatesApi'
import {
  addRecipients,
  deleteRecipient,
  getRecipients,
  inviteRecipients,
  updateRecipient,
} from './recipientsApi'
import {
  clearTemplatesSnapshot,
  createTemplate,
  deleteLogo,
  deleteTemplate,
  getArchiveUrl,
  getLogoPreviewUrl,
  getLogos,
  getLogoUrl,
  getTemplate,
  getTemplates,
  getTemplatesSnapshot,
  sendInvite,
  setTemplateNotify,
  setTemplateOpen,
  templateUrl,
} from './templatesApi'

const first = makeTemplate({ id: 'a', name: 'Первый' })
const second = makeTemplate({ id: 'b', name: 'Второй' })

describe('templatesApi', () => {
  beforeEach(() => {
    clearTemplatesSnapshot()
  })

  it('кодирует идентификатор в адресе', () => {
    expect(templateUrl('a/b')).toBe('/api/templates/a%2Fb')
    expect(getLogoUrl('t', 'l')).toBe('/api/templates/t/logos/l/file')
    expect(getLogoPreviewUrl('t', 'l')).toBe('/api/templates/t/logos/l/preview')
    expect(getArchiveUrl('t')).toBe('/api/templates/t/logos/archive')
  })

  it('без загруженного списка изменения снимок не создают', async () => {
    mockApi()
      .on('POST', '/api/templates', json(first, 201))
      .on('PATCH', '/api/templates/a', json({ ...first, notify: true }))
      .on('DELETE', '/api/templates/a', noContent())

    await createTemplate(first)
    await setTemplateNotify('a', true)
    await deleteTemplate('a')

    expect(getTemplatesSnapshot()).toBeNull()
  })

  it('держит снимок списка в актуальном состоянии', async () => {
    const api = mockApi()
      .on('GET', '/api/templates', json([second]))
      .on('POST', '/api/templates', json(first, 201))
      .on('PATCH', '/api/templates/b', json({ ...second, is_open: false }))
      .on('DELETE', '/api/templates/a', noContent())

    await getTemplates()
    await createTemplate(first)
    expect(getTemplatesSnapshot()?.map(item => item.id)).toEqual(['a', 'b'])

    await setTemplateOpen('b', false)
    expect(getTemplatesSnapshot()?.[1].is_open).toBe(false)
    expect(api.requests('PATCH', '/api/templates/b')[0].body).toEqual({ is_open: false })

    await deleteTemplate('a')
    expect(getTemplatesSnapshot()?.map(item => item.id)).toEqual(['b'])
  })

  it('читает шаблон, логотипы и отправляет приглашение', async () => {
    const api = mockApi()
      .on('GET', '/api/templates/a', json(first))
      .on('GET', '/api/templates/a/logos', json([makeLogo()]))
      .on('DELETE', '/api/templates/a/logos/logo1', noContent())
      .on('POST', '/api/templates/a/invites', json(makeRecipient(), 201))

    await expect(getTemplate('a')).resolves.toEqual(first)
    await expect(getLogos('a')).resolves.toEqual([makeLogo()])
    await deleteLogo('a', 'logo1')
    await sendInvite('a', 'pr@romashka.ru')

    expect(api.requests('POST', '/api/templates/a/invites')[0].body).toEqual({ email: 'pr@romashka.ru' })
  })
})

describe('recipientsApi', () => {
  it('ходит по адресам списка компаний', async () => {
    const recipient = makeRecipient()
    const api = mockApi()
      .on('GET', '/api/templates/a/recipients', json([recipient]))
      .on('POST', '/api/templates/a/recipients', json([recipient], 201))
      .on('PATCH', '/api/templates/a/recipients/rec1', json(recipient))
      .on('DELETE', '/api/templates/a/recipients/rec1', noContent())
      .on('POST', '/api/templates/a/recipients/invites', json({ error: null, recipients: [recipient] }))

    await expect(getRecipients('a')).resolves.toEqual([recipient])
    await addRecipients('a', [{ company: 'Ромашка', email: null }])
    await updateRecipient('a', 'rec1', { note: 'x' })
    await deleteRecipient('a', 'rec1')
    await expect(inviteRecipients('a', ['rec1'])).resolves.toEqual({ error: null, recipients: [recipient] })

    expect(api.requests('POST', '/api/templates/a/recipients')[0].body).toEqual({
      items: [{ company: 'Ромашка', email: null }],
    })
    expect(api.requests('PATCH', '/api/templates/a/recipients/rec1')[0].body).toEqual({ note: 'x' })
    expect(api.requests('POST', '/api/templates/a/recipients/invites')[0].body).toEqual({ ids: ['rec1'] })
  })
})

describe('publicTemplatesApi', () => {
  it('добавляет токен компании только для именной ссылки', async () => {
    const api = mockApi()
      .on('GET', '/api/public/templates/a', json(first))
      .on('POST', '/api/public/templates/a/logos', json(makeLogo(), 201))

    await getPublicTemplate('a', null)
    await getPublicTemplate('a', 'rec1')
    const png = new Blob(['png'], { type: 'image/png' })
    await uploadLogo('a', null, 'ООО «Ромашка»', png)
    await uploadLogo('a', 'rec1', 'Ромашка', png)

    expect(api.calls.map(call => call.url)).toEqual([
      '/api/public/templates/a?',
      '/api/public/templates/a?r=rec1',
      '/api/public/templates/a/logos?company=%D0%9E%D0%9E%D0%9E+%C2%AB%D0%A0%D0%BE%D0%BC%D0%B0%D1%88%D0%BA%D0%B0%C2%BB',
      '/api/public/templates/a/logos?company=%D0%A0%D0%BE%D0%BC%D0%B0%D1%88%D0%BA%D0%B0&r=rec1',
    ])
    expect(api.calls[2].headers.get('Content-Type')).toBe('image/png')
    expect(api.calls[2].body).toBe(png)
  })
})
