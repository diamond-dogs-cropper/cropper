import { DownloadIcon, PlusIcon } from '../../../../shared/ui/icons'
import { SearchField } from '../../../../shared/ui/SearchField'
import { SegmentedControl } from '../../../../shared/ui/SegmentedControl'
import { getArchiveUrl } from '../../api/templatesApi'
import type { CompanyFilter } from '../../lib/companies'

export type View = 'list' | 'logos'

interface CompaniesBarProps {
  countedCount: number
  hasList: boolean
  logoCount: number
  onAdd: () => void
  onSearch: (value: string) => void
  onView: (view: View) => void
  readyCount: number
  search: string
  templateId: string
  view: View
}

export function CompaniesBar(props: Readonly<CompaniesBarProps>) {
  const { countedCount, hasList, logoCount, onAdd, onSearch, onView, readyCount, search, templateId, view } = props
  return (
    <div className="logos__bar">
      <h2 id="companies-title">
        {hasList ? 'Компании' : 'Логотипы'}{' '}
        <span className="logos__count">
          {hasList ? `готово ${String(readyCount)} из ${String(countedCount)}` : logoCount}
        </span>
      </h2>
      {hasList ? (
        <SegmentedControl
          label="Вид"
          name="companies-view"
          onChange={onView}
          options={[
            { label: 'Список', value: 'list' },
            { label: `Логотипы (${String(logoCount)})`, value: 'logos' },
          ]}
          value={view}
        />
      ) : null}
      {hasList || logoCount > 0 ? (
        <SearchField label="Найти компанию" onChange={onSearch} value={search} />
      ) : null}
      {hasList ? (
        <button className="outline-button" onClick={onAdd} type="button">
          <PlusIcon />
          Добавить
        </button>
      ) : null}
      {logoCount > 0 ? (
        <a className="outline-button" download href={getArchiveUrl(templateId)}>
          <DownloadIcon />
          Скачать все - ZIP
        </a>
      ) : null}
    </div>
  )
}

interface CompanyFiltersProps {
  counts: Record<CompanyFilter, number>
  filter: CompanyFilter
  inviteCount: number
  isInviting: boolean
  onFilter: (filter: CompanyFilter) => void
  onInvite: () => void
}

export function CompanyFilters(props: Readonly<CompanyFiltersProps>) {
  const { counts, filter, inviteCount, isInviting, onFilter, onInvite } = props
  const options: { label: string; value: CompanyFilter }[] = [
    { label: `Все (${String(counts.all)})`, value: 'all' },
    { label: `Ждём (${String(counts.waiting)})`, value: 'waiting' },
    { label: `Готово (${String(counts.ready)})`, value: 'ready' },
    ...(counts.unbound > 0
      ? [{ label: `Не из списка (${String(counts.unbound)})`, value: 'unbound' as const }]
      : []),
  ]
  return (
    <div className="companies__filters">
      <SegmentedControl
        label="Показать"
        name="companies-filter"
        onChange={onFilter}
        options={options}
        value={filter}
      />
      {inviteCount > 0 ? (
        <button className="outline-button" disabled={isInviting} onClick={onInvite} type="button">
          {isInviting ? 'Отправляем…' : `Отправить письма ждущим (${String(inviteCount)})`}
        </button>
      ) : null}
    </div>
  )
}
