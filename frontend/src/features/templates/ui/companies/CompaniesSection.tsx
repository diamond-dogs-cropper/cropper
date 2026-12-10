import { useState } from 'react'
import { useConfirm } from '../../../../shared/ui/ConfirmDialog'
import { PlusIcon } from '../../../../shared/ui/icons'
import type { NewRecipient } from '../../api/recipientsApi'
import {
  getCompanyName,
  getCompanyState,
  isReady,
  isWaiting,
  type CompanyFilter,
} from '../../lib/companies'
import { getFormatLabel } from '../../lib/templateText'
import type { CompanyData } from '../../lib/useCompanyData'
import { useCompanyOperations, type Notice } from '../../lib/useCompanyOperations'
import type { Logo, Recipient, RecipientChanges, Template } from '../../model/templates.types'
import { PlateThumb } from '../PlateThumb'
import { AddCompaniesDialog } from './AddCompaniesDialog'
import { CompaniesBar, CompanyFilters, type View } from './CompaniesBar'
import { CompanyRow, type CompanyActions } from './CompanyRow'
import { EditCompanyDialog } from './EditCompanyDialog'
import { LogoGrid } from './LogoGrid'
import { UnboundLogoRow } from './UnboundLogoRow'

interface CompaniesSectionProps {
  data: CompanyData
  template: Template
  update: (change: (data: CompanyData) => CompanyData) => void
}

function matches(query: string, ...values: (string | null)[]) {
  return values.some(value => value?.toLowerCase().includes(query))
}

function groupCompanies({ logos, recipients }: CompanyData) {
  const names = new Map(recipients.flatMap(item => (item.logo && item.company ? [[item.logo.id, item.company]] : [])))
  const boundIds = new Set(recipients.map(item => item.logo?.id))
  return {
    names,
    counted: recipients.filter(item => getCompanyState(item) !== 'skip'),
    ready: recipients.filter(item => isReady(item)),
    unbound: logos.filter(logo => !boundIds.has(logo.id)),
    waiting: recipients.filter(item => isWaiting(item)),
  }
}

function NoticeLine({ notice }: Readonly<{ notice: Notice | null }>) {
  if (!notice) {
    return null
  }
  if (notice.tone === 'error') {
    return <p className="form-error" role="alert">{notice.text}</p>
  }
  return <output className="companies__notice">{notice.text}</output>
}

function NothingFound({ search }: Readonly<{ search: string }>) {
  const query = search.trim()
  return (
    <p className="page-note">
      {query ? `По запросу «${query}» ничего не найдено.` : 'Здесь пока никого нет.'}
    </p>
  )
}

function EmptyLogos({ template }: Readonly<{ template: Template }>) {
  return (
    <div className="logos__empty">
      <PlateThumb box={{ height: 72, width: 128 }} template={template} />
      <p>
        Логотипов пока нет. Отправьте ссылку компаниям, и готовые файлы появятся здесь, уже{' '}
        {template.width} × {template.height}&nbsp;px в {getFormatLabel(template.output_format)}.
      </p>
    </div>
  )
}

function CompaniesIntro({ onAdd }: Readonly<{ onAdd: () => void }>) {
  return (
    <div className="companies-intro">
      <p>
        <strong>Знаете, у кого собираете логотипы?</strong> Добавьте компании списком: будет видно,
        кто ещё не прислал, а у каждой появится своя ссылка, и файл сразу попадёт в её строку.
      </p>
      <button className="outline-button" onClick={onAdd} type="button">
        <PlusIcon />
        Добавить компании
      </button>
    </div>
  )
}

interface LogosPanelProps {
  logos: Logo[]
  names: Map<string, string>
  onDelete: (logo: Logo) => void
  pendingId: string | null
  search: string
  template: Template
  visible: Logo[]
}

function LogosPanel({ logos, names, onDelete, pendingId, search, template, visible }: Readonly<LogosPanelProps>) {
  if (logos.length === 0) {
    return <EmptyLogos template={template} />
  }
  if (visible.length === 0) {
    return <NothingFound search={search} />
  }
  return <LogoGrid logos={visible} names={names} onDelete={onDelete} pendingId={pendingId} template={template} />
}

interface CompanyListProps {
  actions: CompanyActions
  onBind: (recipient: Recipient, logo: Logo) => void
  onDeleteLogo: (logo: Logo) => void
  pendingId: string | null
  recipients: Recipient[]
  rows: Recipient[]
  search: string
  template: Template
  unbound: Logo[]
}

function CompanyList(props: Readonly<CompanyListProps>) {
  const { actions, onBind, onDeleteLogo, pendingId, recipients, rows, search, template, unbound } = props
  if (unbound.length + rows.length === 0) {
    return <NothingFound search={search} />
  }
  return (
    <ul className="panel company-list">
      {unbound.map(logo => (
        <UnboundLogoRow
          isBusy={pendingId === logo.id}
          key={logo.id}
          logo={logo}
          onBind={onBind}
          onDelete={onDeleteLogo}
          recipients={recipients}
          template={template}
        />
      ))}
      {rows.map(recipient => (
        <CompanyRow
          actions={actions}
          isBusy={pendingId === recipient.id}
          key={recipient.id}
          recipient={recipient}
          template={template}
        />
      ))}
    </ul>
  )
}

interface CompanyDialogProps {
  dialog: 'add' | Recipient | null
  existing: Recipient[]
  onAdd: (items: NewRecipient[]) => Promise<void>
  onClose: () => void
  onSave: (recipient: Recipient, changes: RecipientChanges) => Promise<void>
}

function CompanyDialog({ dialog, existing, onAdd, onClose, onSave }: Readonly<CompanyDialogProps>) {
  if (dialog === null) {
    return null
  }
  if (dialog === 'add') {
    return <AddCompaniesDialog existing={existing} onAdd={onAdd} onClose={onClose} />
  }
  return <EditCompanyDialog onClose={onClose} onSave={changes => onSave(dialog, changes)} recipient={dialog} />
}

export function CompaniesSection({ data, template, update }: Readonly<CompaniesSectionProps>) {
  const [view, setView] = useState<View>('list')
  const [filter, setFilter] = useState<CompanyFilter>('all')
  const [search, setSearch] = useState('')
  const [dialog, setDialog] = useState<'add' | Recipient | null>(null)
  const [confirm, confirmDialog] = useConfirm()
  const operations = useCompanyOperations(template, update, confirm)
  const { logos, recipients } = data
  const { counted, names, ready, unbound, waiting } = groupCompanies(data)
  const hasList = recipients.length > 0
  const query = search.trim().toLowerCase()
  const toInvite = waiting.filter(item => item.email)
  const activeFilter = filter === 'unbound' && unbound.length === 0 ? 'all' : filter

  const visibleRows = recipients.filter(item => {
    const byFilter = { all: true, ready: isReady(item), unbound: false, waiting: isWaiting(item) }
    return byFilter[activeFilter] && matches(query, item.company, item.email, item.note)
  })
  const visibleUnbound = ['all', 'unbound'].includes(activeFilter)
    ? unbound.filter(logo => matches(query, logo.company))
    : []
  const visibleLogos = logos.filter(logo => matches(query, names.get(logo.id) ?? logo.company))

  const actions: CompanyActions = {
    onChange: operations.change,
    onDelete: recipient => void operations.remove(recipient),
    onDeleteLogo: recipient => {
      if (recipient.logo) {
        void operations.removeLogo(recipient.logo, getCompanyName(recipient))
      }
    },
    onEdit: setDialog,
    onInvite: selected => void operations.invite(selected),
  }
  const deleteLogo = (logo: Logo) =>
    void operations.removeLogo(logo, names.get(logo.id) ?? logo.company)
  const showGrid = !hasList || view === 'logos'

  return (
    <section aria-labelledby="companies-title" className="logos companies">
      <CompaniesBar
        countedCount={counted.length}
        hasList={hasList}
        logoCount={logos.length}
        onAdd={() => { setDialog('add') }}
        onSearch={setSearch}
        onView={setView}
        readyCount={ready.length}
        search={search}
        templateId={template.id}
        view={view}
      />

      {hasList ? null : <CompaniesIntro onAdd={() => { setDialog('add') }} />}

      {hasList && view === 'list' ? (
        <CompanyFilters
          counts={{ all: recipients.length, ready: ready.length, unbound: unbound.length, waiting: waiting.length }}
          filter={activeFilter}
          inviteCount={template.is_open ? toInvite.length : 0}
          isInviting={operations.pendingId === 'invite'}
          onFilter={setFilter}
          onInvite={() => void operations.invite(toInvite)}
        />
      ) : null}

      <NoticeLine notice={operations.notice} />

      {showGrid ? (
        <LogosPanel
          logos={logos}
          names={names}
          onDelete={deleteLogo}
          pendingId={operations.pendingId}
          search={search}
          template={template}
          visible={visibleLogos}
        />
      ) : (
        <CompanyList
          actions={actions}
          onBind={(recipient, logo) => void operations.bind(recipient, logo)}
          onDeleteLogo={deleteLogo}
          pendingId={operations.pendingId}
          recipients={recipients}
          rows={visibleRows}
          search={search}
          template={template}
          unbound={visibleUnbound}
        />
      )}

      {confirmDialog}
      <CompanyDialog
        dialog={dialog}
        existing={recipients}
        onAdd={async items => {
          await operations.add(items)
          setFilter('all')
          setDialog(null)
        }}
        onClose={() => { setDialog(null) }}
        onSave={async (recipient, changes) => {
          await operations.save(recipient, changes)
          setDialog(null)
        }}
      />
    </section>
  )
}
