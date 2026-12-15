import type { Logo, PublicTemplate, Recipient, Template } from '../features/templates/model/templates.types'

export function makeTemplate(changes: Partial<Template> = {}): Template {
  return {
    background_color: '#FFFFFF',
    created_at: '2026-12-15T12:00:00Z',
    description: '',
    height: 220,
    id: 'tpl1',
    is_open: true,
    name: 'Партнёры форума',
    notify: false,
    output_format: 'png',
    padding_bottom: 20,
    padding_left: 20,
    padding_right: 20,
    padding_top: 20,
    upload_formats: ['svg', 'png', 'jpg'],
    width: 400,
    ...changes,
  }
}

export function makePublicTemplate(changes: Partial<PublicTemplate> = {}): PublicTemplate {
  return { ...makeTemplate(), recipient: null, ...changes }
}

export function makeLogo(changes: Partial<Logo> = {}): Logo {
  return {
    company: 'Ромашка',
    created_at: '2026-12-15T12:00:00Z',
    id: 'logo1',
    size_bytes: 1024,
    ...changes,
  }
}

export function makeRecipient(changes: Partial<Recipient> = {}): Recipient {
  return {
    company: 'Ромашка',
    created_at: '2026-12-15T12:00:00Z',
    email: 'pr@romashka.ru',
    id: 'rec1',
    invited_at: null,
    logo: null,
    mark: null,
    note: '',
    ...changes,
  }
}
