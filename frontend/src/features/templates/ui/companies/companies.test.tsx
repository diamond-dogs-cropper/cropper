import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { makeLogo, makeRecipient, makeTemplate } from '../../../../test/factories'
import { apiError, deferred, json, mockApi, noContent } from '../../../../test/http'
import type { CompanyData } from '../../lib/useCompanyData'
import type { Recipient, Template } from '../../model/templates.types'
import { CompaniesSection } from './CompaniesSection'

const template = makeTemplate({ id: 't' })
const boundLogo = makeLogo({ company: 'Ромашка ООО', id: 'l1' })
const unboundLogo = makeLogo({ company: 'Ромашка Групп', id: 'l2' })
const romashka = makeRecipient({ company: 'Ромашка', email: 'pr@romashka.ru', id: 'r1', logo: boundLogo })
const lutik = makeRecipient({ company: 'Лютик', email: 'hi@lutik.ru', id: 'r2', invited_at: '2026-12-10T12:00:00Z' })
const vasilek = makeRecipient({ company: 'Василёк', email: null, id: 'r3', mark: 'done', note: 'пришлют сами' })
const pion = makeRecipient({ company: 'Пион', email: 'pion@x.ru', id: 'r4', mark: 'skip' })
const anonymous = makeRecipient({ company: '', email: 'anon@x.ru', id: 'r5' })
const fullData: CompanyData = { logos: [boundLogo, unboundLogo], recipients: [romashka, lutik, vasilek, pion, anonymous] }

function Harness({ initial, owner = template }: Readonly<{ initial: CompanyData; owner?: Template }>) {
  const [data, setData] = useState(initial)
  return <CompaniesSection data={data} template={owner} update={change => { setData(current => change(current)) }} />
}

function setup(initial: CompanyData = fullData, owner?: Template) {
  const user = userEvent.setup()
  render(<Harness initial={initial} owner={owner} />)
  return user
}

function rowOf(name: string) {
  const row = screen.getByRole('heading', { name }).closest('li')
  if (!row) {
    throw new Error(`Нет строки ${name}`)
  }
  return within(row)
}

async function confirmDialog(user: ReturnType<typeof userEvent.setup>, action: string) {
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: action }))
}

describe('без списка компаний', () => {
  it('предлагает добавить компании и ждёт логотипы', () => {
    setup({ logos: [], recipients: [] })

    expect(screen.getByRole('heading', { name: /Логотипы/u })).toHaveTextContent('Логотипы 0')
    expect(screen.getByText(/Знаете, у кого собираете логотипы/u)).toBeInTheDocument()
    expect(screen.getByText(/Логотипов пока нет/u)).toHaveTextContent('400 × 220 px в PNG')
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })

  it('показывает присланные логотипы, ищет и удаляет их', async () => {
    mockApi().on('DELETE', '/api/templates/t/logos/l2', noContent())
    const user = setup({ logos: [boundLogo, unboundLogo], recipients: [] })

    expect(screen.getByRole('link', { name: 'Скачать все - ZIP' })).toHaveAttribute('href', '/api/templates/t/logos/archive')
    await user.type(screen.getByRole('searchbox'), 'групп')
    expect(screen.getAllByRole('heading', { level: 3 }).map(item => item.textContent)).toEqual(['Ромашка Групп'])
    await user.type(screen.getByRole('searchbox'), 'zzz')
    expect(screen.getByText('По запросу «группzzz» ничего не найдено.')).toBeInTheDocument()
    await user.clear(screen.getByRole('searchbox'))

    await user.click(rowOf('Ромашка Групп').getByRole('button', { name: 'Удалить' }))
    await confirmDialog(user, 'Удалить')

    await waitFor(() => { expect(screen.queryByRole('heading', { name: 'Ромашка Групп' })).not.toBeInTheDocument() })
  })
})

describe('со списком компаний', () => {
  it('считает готовность и фильтрует строки', async () => {
    const user = setup()

    expect(screen.getByRole('heading', { name: /Компании/u })).toHaveTextContent('готово 2 из 4')
    expect(screen.getAllByRole('heading', { level: 3 }).map(item => item.textContent)).toEqual([
      'Ромашка Групп',
      'Ромашка',
      'Лютик',
      'Василёк',
      'Пион',
      'anon@x.ru',
    ])
    expect(rowOf('Ромашка').getByText('pr@romashka.ru - прислали как: Ромашка ООО')).toBeInTheDocument()
    expect(rowOf('Василёк').getByText('без почты')).toBeInTheDocument()
    expect(rowOf('Василёк').getByText('пришлют сами')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Ждём (2)' }))
    expect(screen.getAllByRole('heading', { level: 3 }).map(item => item.textContent)).toEqual(['Лютик', 'anon@x.ru'])
    await user.click(screen.getByRole('radio', { name: 'Готово (2)' }))
    expect(screen.getAllByRole('heading', { level: 3 }).map(item => item.textContent)).toEqual(['Ромашка', 'Василёк'])
    await user.click(screen.getByRole('radio', { name: 'Не из списка (1)' }))
    expect(screen.getAllByRole('heading', { level: 3 }).map(item => item.textContent)).toEqual(['Ромашка Групп'])

    await user.click(screen.getByRole('radio', { name: 'Все (5)' }))
    await user.type(screen.getByRole('searchbox'), 'сами')
    expect(screen.getAllByRole('heading', { level: 3 }).map(item => item.textContent)).toEqual(['Василёк'])
    await user.clear(screen.getByRole('searchbox'))
    await user.type(screen.getByRole('searchbox'), 'нет такой')
    expect(screen.getByText('По запросу «нет такой» ничего не найдено.')).toBeInTheDocument()
  })

  it('пустой фильтр без поиска пишет, что здесь никого нет', async () => {
    const user = setup({ logos: [], recipients: [lutik] })

    await user.click(screen.getByRole('radio', { name: 'Готово (0)' }))

    expect(screen.getByText('Здесь пока никого нет.')).toBeInTheDocument()
  })

  it('когда логотипы не из списка кончились, фильтр возвращается ко всем', async () => {
    mockApi().on('DELETE', '/api/templates/t/logos/l2', noContent())
    const user = setup()

    await user.click(screen.getByRole('radio', { name: 'Не из списка (1)' }))
    await user.click(rowOf('Ромашка Групп').getByRole('button', { name: 'Удалить логотип' }))
    await confirmDialog(user, 'Удалить')

    await waitFor(() => { expect(screen.getByRole('radio', { name: 'Все (5)' })).toBeChecked() })
    expect(screen.getByRole('heading', { name: 'Лютик' })).toBeInTheDocument()
  })

  it('показывает сетку логотипов с названиями из списка', async () => {
    const user = setup()

    await user.click(screen.getByRole('radio', { name: 'Логотипы (2)' }))

    expect(screen.getAllByRole('heading', { level: 3 }).map(item => item.textContent)).toEqual(['Ромашка', 'Ромашка Групп'])
    expect(screen.getByRole('img', { name: 'Логотип компании Ромашка' })).toHaveAttribute('src', '/api/templates/t/logos/l1/preview')
  })

  it('без логотипов в сетке пишет, что их нет', async () => {
    const user = setup({ logos: [], recipients: [lutik] })

    await user.click(screen.getByRole('radio', { name: 'Логотипы (0)' }))

    expect(screen.getByText(/Логотипов пока нет/u)).toBeInTheDocument()
  })

  it('шлёт письма всем ждущим после подтверждения', async () => {
    const api = mockApi().on('POST', '/api/templates/t/recipients/invites', json({
      error: null,
      recipients: [{ ...lutik, invited_at: '2026-12-15T12:00:00Z' }, { ...anonymous, invited_at: '2026-12-15T12:00:00Z' }],
    }))
    const user = setup()

    await user.click(screen.getByRole('button', { name: 'Отправить письма ждущим (2)' }))
    await confirmDialog(user, 'Отправить')

    expect(await screen.findByText('Письма отправлены: 2')).toBeInTheDocument()
    expect(api.calls[0].body).toEqual({ ids: ['r2', 'r5'] })
    expect(rowOf('anon@x.ru').getByRole('button', { name: 'Напомнить: anon@x.ru' })).toBeInTheDocument()
  })

  it('пока письма уходят, кнопка рассылки занята', async () => {
    mockApi().on('POST', '/api/templates/t/recipients/invites', () => deferred().promise)
    const user = setup()

    await user.click(screen.getByRole('button', { name: 'Отправить письма ждущим (2)' }))
    await confirmDialog(user, 'Отправить')

    expect(screen.getByRole('button', { name: 'Отправляем…' })).toBeDisabled()
  })

  it('при закрытом сборе писем не предлагает', () => {
    setup(fullData, makeTemplate({ id: 't', is_open: false }))

    expect(screen.queryByRole('button', { name: /Отправить письма/u })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Напомнить/u })).not.toBeInTheDocument()
  })

  it('шлёт письмо одной компании и показывает ошибку', async () => {
    mockApi().on('POST', '/api/templates/t/recipients/invites', apiError(409, 'Сбор закрыт'))
    const user = setup()

    await user.click(rowOf('Лютик').getByRole('button', { name: 'Напомнить: Лютик' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Сбор закрыт')
  })

  it('копирует именную ссылку и даёт скачать логотип', async () => {
    const user = setup()

    await user.click(rowOf('Лютик').getByRole('button', { name: 'Скопировать ссылку для компании' }))

    await expect(navigator.clipboard.readText()).resolves.toBe(`${globalThis.location.origin}/t/t?r=r2`)
    expect(rowOf('Лютик').getByRole('button', { name: 'Ссылка скопирована' })).toBeInTheDocument()
    expect(rowOf('Ромашка').getByRole('link', { name: 'Скачать PNG' })).toHaveAttribute('href', '/api/templates/t/logos/l1/file')
    expect(rowOf('Ромашка').getByRole('img', { name: 'Логотип Ромашка' })).toBeInTheDocument()
  })

  it('сообщает, если ссылку скопировать не вышло', async () => {
    const user = setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))

    await user.click(rowOf('Лютик').getByRole('button', { name: 'Скопировать ссылку для компании' }))

    expect(rowOf('Лютик').getByRole('button', { name: 'Не удалось скопировать' })).toBeInTheDocument()
  })
})

async function openMenu(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(rowOf(name).getByRole('button', { name: `Действия: ${name}` }))
}

describe('меню компании', () => {
  it('ставит и снимает отметки', async () => {
    const api = mockApi().on('PATCH', /\/api\/templates\/t\/recipients\/r\d/u, call => json({
      ...[lutik, vasilek, pion].find(item => call.url.endsWith(item.id)),
      ...(call.body as Partial<Recipient>),
    }))
    const user = setup()

    await openMenu(user, 'Лютик')
    await user.click(screen.getByRole('menuitem', { name: 'Отметить: логотип уже есть' }))
    expect(await screen.findByText('«Лютик»: отмечено «Логотип есть»')).toBeInTheDocument()
    await openMenu(user, 'Василёк')
    await user.click(screen.getByRole('menuitem', { name: 'Снять отметку «Логотип есть»' }))
    expect(await screen.findByText('«Василёк»: отметка снята')).toBeInTheDocument()
    await openMenu(user, 'Пион')
    await user.click(screen.getByRole('menuitem', { name: 'Снять отметку «Не нужен»' }))
    expect(await screen.findByText('«Пион»: отметка снята')).toBeInTheDocument()
    await openMenu(user, 'Пион')
    await user.click(screen.getByRole('menuitem', { name: 'Отметить: логотип не нужен' }))
    expect(await screen.findByText('«Пион»: отмечено «Не нужен»')).toBeInTheDocument()

    expect(api.calls.map(call => call.body)).toEqual([{ mark: 'done' }, { mark: null }, { mark: null }, { mark: 'skip' }])
  })

  it('копирует ссылку для замены и удаляет логотип компании', async () => {
    mockApi().on('DELETE', '/api/templates/t/logos/l1', noContent())
    const user = setup()

    await openMenu(user, 'Ромашка')
    await user.click(screen.getByRole('menuitem', { name: 'Скопировать ссылку для замены' }))
    await expect(navigator.clipboard.readText()).resolves.toBe(`${globalThis.location.origin}/t/t?r=r1`)

    await openMenu(user, 'Ромашка')
    await user.click(screen.getByRole('menuitem', { name: 'Удалить логотип' }))
    expect(screen.getByRole('dialog', { name: 'Удалить логотип «Ромашка»?' })).toBeInTheDocument()
    await confirmDialog(user, 'Удалить')

    await waitFor(() => { expect(rowOf('Ромашка').queryByRole('img')).not.toBeInTheDocument() })
  })

  it('удаляет компанию из списка', async () => {
    mockApi().on('DELETE', '/api/templates/t/recipients/r2', noContent())
    const user = setup()

    await openMenu(user, 'Лютик')
    await user.click(screen.getByRole('menuitem', { name: 'Удалить из списка' }))
    await confirmDialog(user, 'Удалить')

    await waitFor(() => { expect(screen.queryByRole('heading', { name: 'Лютик' })).not.toBeInTheDocument() })
  })

  it('правит компанию в окне и проверяет почту', async () => {
    const api = mockApi().on('PATCH', '/api/templates/t/recipients/r2', call => json({ ...lutik, ...(call.body as Partial<Recipient>) }))
    const user = setup()

    await openMenu(user, 'Лютик')
    await user.click(screen.getByRole('menuitem', { name: 'Изменить или добавить заметку' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Изменить компанию' }))
    await user.clear(dialog.getByLabelText('Почта'))
    await user.type(dialog.getByLabelText('Почта'), 'плохая')
    await user.click(dialog.getByRole('button', { name: 'Сохранить' }))
    expect(dialog.getByRole('alert')).toHaveTextContent('Проверьте адрес: например, pr@company.ru')
    expect(api.calls).toHaveLength(0)

    await user.clear(dialog.getByLabelText('Почта'))
    await user.clear(dialog.getByLabelText('Название'))
    await user.type(dialog.getByLabelText('Название'), ' Лютик и Ко ')
    await user.type(dialog.getByLabelText('Заметка'), ' позвонить ')
    await user.click(dialog.getByRole('button', { name: 'Сохранить' }))

    await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument() })
    expect(api.calls[0].body).toEqual({ company: 'Лютик и Ко', email: null, note: 'позвонить' })
    expect(rowOf('Лютик и Ко').getByText('позвонить')).toBeInTheDocument()
  })

  it('у компании без почты поле почты пустое', async () => {
    const user = setup()

    await openMenu(user, 'Василёк')
    await user.click(screen.getByRole('menuitem', { name: 'Изменить или добавить заметку' }))

    expect(within(screen.getByRole('dialog')).getByLabelText('Почта')).toHaveValue('')
  })

  it('показывает ошибку сохранения и закрывается отменой', async () => {
    mockApi().on('PATCH', '/api/templates/t/recipients/r5', apiError(422, 'Некорректные данные запроса'))
    const user = setup()

    await openMenu(user, 'anon@x.ru')
    await user.click(screen.getByRole('menuitem', { name: 'Изменить или добавить заметку' }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByLabelText('Почта')).toHaveValue('anon@x.ru')
    await user.click(dialog.getByRole('button', { name: 'Сохранить' }))
    expect(await dialog.findByRole('alert')).toHaveTextContent('Некорректные данные запроса')
    expect(dialog.getByRole('button', { name: 'Сохранить' })).toBeEnabled()

    await user.click(dialog.getByRole('button', { name: 'Отмена' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('логотип не из списка', () => {
  it('привязывается к похожей компании с подтверждением замены', async () => {
    const api = mockApi()
      .on('PATCH', '/api/templates/t/recipients/r1', json({ ...romashka, logo: unboundLogo }))
      .on('GET', '/api/templates/t/recipients', json([{ ...romashka, logo: unboundLogo }, lutik, vasilek, pion, anonymous]))
    const user = setup()
    const row = rowOf('Ромашка Групп')

    await user.click(row.getByRole('button', { name: 'Привязать к компании' }))
    const options = screen.getAllByRole('option')
    expect(options[0]).toHaveTextContent('Ромашка')
    expect(options[0]).toHaveTextContent('похоже')
    expect(options[0]).toHaveTextContent('заменит логотип')
    await user.click(options[0])
    await confirmDialog(user, 'Заменить')

    expect(await screen.findByText('Логотип привязан к «Ромашка»')).toBeInTheDocument()
    expect(api.requests('PATCH', '/api/templates/t/recipients/r1')[0].body).toEqual({ logo_id: 'l2' })
  })

  it('закрывает выбор повторным нажатием и умеет искать в длинном списке', async () => {
    const many = Array.from({ length: 7 }, (_, index) => makeRecipient({ company: `Компания ${String(index)}`, email: `c${String(index)}@x.ru`, id: `m${String(index)}` }))
    const user = setup({ logos: [unboundLogo], recipients: many })
    const toggle = rowOf('Ромашка Групп').getByRole('button', { name: 'Привязать к компании' })

    await user.click(toggle)
    expect(screen.getByRole('textbox', { name: 'Найти компанию' })).toHaveFocus()
    await user.type(screen.getByRole('textbox', { name: 'Найти компанию' }), 'c3@')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    await user.type(screen.getByRole('textbox', { name: 'Найти компанию' }), 'zzz')
    expect(screen.getByText('Ничего не найдено')).toBeInTheDocument()

    await user.click(toggle)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    await user.click(toggle)
    expect(screen.getByRole('textbox', { name: 'Найти компанию' })).toHaveValue('')
  })

  it('удаляется и без списка не предлагает привязку', async () => {
    mockApi().on('DELETE', '/api/templates/t/logos/l2', noContent())
    const user = setup({ logos: [unboundLogo], recipients: [lutik] })

    await user.click(rowOf('Ромашка Групп').getByRole('button', { name: 'Удалить логотип' }))
    await confirmDialog(user, 'Удалить')

    await waitFor(() => { expect(screen.queryByRole('heading', { name: 'Ромашка Групп' })).not.toBeInTheDocument() })
    expect(screen.queryByRole('radio', { name: /Не из списка/u })).not.toBeInTheDocument()
  })
})

describe('добавление компаний', () => {
  it('распознаёт список, снимает повторы и добавляет', async () => {
    const added = [makeRecipient({ company: 'Яндекс', email: 'pr@yandex.ru', id: 'n1' })]
    const api = mockApi().on('POST', '/api/templates/t/recipients', json(added, 201))
    const user = setup({ logos: [], recipients: [lutik] })

    await user.click(screen.getByRole('button', { name: 'Добавить' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Добавить компании' }))
    expect(dialog.getByRole('button', { name: 'Добавить' })).toBeDisabled()
    await user.type(dialog.getByRole('textbox'), 'Яндекс, pr@yandex.ru{Enter}лютик{Enter}x@y.ru')

    expect(dialog.getByText(/Распознано: 3 компании. Повторов: 1, они не отмечены/u)).toBeInTheDocument()
    expect(dialog.getByRole('checkbox', { name: 'лютик' })).not.toBeChecked()
    expect(dialog.getByRole('checkbox', { name: 'Яндекс pr@yandex.ru' })).toBeChecked()
    expect(dialog.getByText('уже есть')).toBeInTheDocument()
    expect(dialog.getByText('без почты')).toBeInTheDocument()
    expect(dialog.getByText('без названия')).toBeInTheDocument()
    await user.click(dialog.getByRole('checkbox', { name: 'x@y.ru' }))
    await user.click(dialog.getByRole('button', { name: 'Добавить 1' }))

    await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument() })
    expect(api.calls[0].body).toEqual({ items: [{ company: 'Яндекс', email: 'pr@yandex.ru' }] })
    expect(screen.getByText(/Добавлено: 1 компания/u)).toBeInTheDocument()
  })

  it('из вступления открывает то же окно и показывает ошибку', async () => {
    mockApi().on('POST', '/api/templates/t/recipients', apiError(422, 'Некорректные данные запроса'))
    const user = setup({ logos: [], recipients: [] })

    await user.click(screen.getByRole('button', { name: 'Добавить компании' }))
    const dialog = within(screen.getByRole('dialog'))
    await user.type(dialog.getByRole('textbox'), 'Яндекс')
    await user.click(dialog.getByRole('button', { name: 'Добавить 1' }))

    expect(await dialog.findByRole('alert')).toHaveTextContent('Некорректные данные запроса')
    await user.click(dialog.getByRole('button', { name: 'Отмена' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
