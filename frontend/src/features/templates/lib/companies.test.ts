import { describe, expect, it } from 'vitest'
import { makeLogo, makeRecipient } from '../../../test/factories'
import {
  describeState,
  formatCompanyCount,
  getCompanyName,
  getCompanyState,
  getRecipientLink,
  isReady,
  isSimilarCompany,
  isWaiting,
  normalizeCompany,
  parseCompanyList,
} from './companies'

const received = makeRecipient({ logo: makeLogo({ created_at: '2026-03-05T12:00:00Z' }) })
const done = makeRecipient({ mark: 'done' })
const skipped = makeRecipient({ mark: 'skip' })
const invited = makeRecipient({ invited_at: '2026-03-07T12:00:00Z' })
const waiting = makeRecipient()

describe('состояние компании', () => {
  it.each([
    { ready: true, recipient: received, state: 'received', text: 'Получен 5 мар.', waits: false },
    { ready: true, recipient: done, state: 'done', text: 'Логотип есть', waits: false },
    { ready: false, recipient: skipped, state: 'skip', text: 'Не нужен', waits: false },
    { ready: false, recipient: invited, state: 'invited', text: 'Письмо 7 мар.', waits: true },
    { ready: false, recipient: waiting, state: 'waiting', text: 'Ждём', waits: true },
  ])('$state', ({ ready, recipient, state, text, waits }) => {
    expect(getCompanyState(recipient)).toBe(state)
    expect(describeState(recipient)).toBe(text)
    expect(isWaiting(recipient)).toBe(waits)
    expect(isReady(recipient)).toBe(ready)
  })
})

describe('названия компаний', () => {
  it('убирает кавычки, регистр и правовую форму', () => {
    expect(normalizeCompany('ООО «Ромашка», Inc.')).toBe('ромашка')
    expect(normalizeCompany('  АО   "Лютик"  ')).toBe('лютик')
  })

  it('считает похожими вложенные названия', () => {
    expect(isSimilarCompany('ООО «Ромашка»', 'Ромашка Групп')).toBe(true)
    expect(isSimilarCompany('Ромашка Групп', 'ромашка')).toBe(true)
    expect(isSimilarCompany('Ромашка', 'Лютик')).toBe(false)
    expect(isSimilarCompany('ООО', 'Ромашка')).toBe(false)
  })

  it('показывает название, почту или заглушку', () => {
    expect(getCompanyName(makeRecipient())).toBe('Ромашка')
    expect(getCompanyName(makeRecipient({ company: '' }))).toBe('pr@romashka.ru')
    expect(getCompanyName(makeRecipient({ company: '', email: null }))).toBe('Без названия')
  })

  it('строит именную ссылку от адреса сайта', () => {
    expect(getRecipientLink('tpl', 'rec')).toBe(`${globalThis.location.origin}/t/tpl?r=rec`)
  })

  it.each([
    [1, '1 компания'],
    [3, '3 компании'],
    [5, '5 компаний'],
    [21, '21 компания'],
  ])('%i → %s', (count, text) => {
    expect(formatCompanyCount(count)).toBe(text)
  })
})

describe('parseCompanyList', () => {
  it('разбирает строки с почтой через запятую, точку с запятой и табуляцию', () => {
    const text = [
      'Яндекс, pr@yandex.ru',
      'brand@sber.ru; Сбер',
      'Тинькофф\tpress@tbank.ru',
      'Ромашка, филиал',
      '',
      'only@mail.ru',
    ].join('\r\n')

    expect(parseCompanyList(text, [])).toEqual([
      { company: 'Яндекс', duplicate: false, email: 'pr@yandex.ru', line: 0 },
      { company: 'Сбер', duplicate: false, email: 'brand@sber.ru', line: 1 },
      { company: 'Тинькофф', duplicate: false, email: 'press@tbank.ru', line: 2 },
      { company: 'Ромашка, филиал', duplicate: false, email: null, line: 3 },
      { company: '', duplicate: false, email: 'only@mail.ru', line: 5 },
    ])
  })

  it('отмечает повторы в списке и среди уже добавленных', () => {
    const existing = [makeRecipient({ company: 'Ромашка' }), makeRecipient({ company: '', email: 'x@y.ru' })]

    const parsed = parseCompanyList('ромашка\nЛютик\nлютик\nx@y.ru', existing)

    expect(parsed.map(item => item.duplicate)).toEqual([true, false, true, true])
  })

  it('компания без названия и почты в списке ничему не мешает', () => {
    const parsed = parseCompanyList('Ромашка', [makeRecipient({ company: '', email: null })])

    expect(parsed).toEqual([{ company: 'Ромашка', duplicate: false, email: null, line: 0 }])
  })

  it('обрезает слишком длинное название', () => {
    const [item] = parseCompanyList('я'.repeat(150), [])

    expect(item.company).toHaveLength(100)
  })
})
