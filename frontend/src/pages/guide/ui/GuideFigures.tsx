import type { ReactNode } from 'react'
import {
  CheckIcon,
  DownloadIcon,
  DuplicateIcon,
  ExternalIcon,
  LinkIcon,
  LockIcon,
  MailIcon,
  TrashIcon,
} from '../../../shared/ui/icons'

function SampleLogo({ name = 'orbit', mark = '☄' }: Readonly<{ mark?: string; name?: string }>) {
  return (
    <span className="sample-logo">
      <span className="sample-logo__mark">{mark}</span>
      <b>{name}</b>
    </span>
  )
}

function Figure({ caption, children, wide = false }: Readonly<{ caption: string; children: ReactNode; wide?: boolean }>) {
  return (
    <figure className={wide ? 'guide-figure guide-figure--wide' : 'guide-figure'}>
      <div className="guide-figure__canvas" aria-hidden="true">{children}</div>
      <figcaption>{caption}</figcaption>
    </figure>
  )
}

const flow = [
  { icon: '1', title: 'Шаблон', who: 'Организатор задаёт размер и отступы' },
  { icon: '2', title: 'Ссылка', who: 'Организатор отправляет её компаниям' },
  { icon: '3', title: 'Загрузка', who: 'Компания выбирает файл логотипа' },
  { icon: '4', title: 'Плашка', who: 'Компания обрезает и ставит логотип' },
  { icon: '5', title: 'Готово', who: 'Файл появляется у организатора' },
]

export function FlowFigure() {
  return (
    <ol className="guide-flow">
      {flow.map(step => (
        <li key={step.title}>
          <span className="guide-flow__icon">{step.icon}</span>
          <strong>{step.title}</strong>
          <span className="guide-flow__who">{step.who}</span>
        </li>
      ))}
    </ol>
  )
}

export function PlateFigure() {
  return (
    <Figure caption="Плашка 400 × 220 px. Логотип всегда остаётся внутри оранжевой рамки." wide>
      <div className="plate-anatomy">
        <span className="plate-anatomy__size plate-anatomy__size--width">400 px</span>
        <span className="plate-anatomy__size plate-anatomy__size--height">220 px</span>
        <div className="plate-anatomy__plate">
          <div className="plate-anatomy__safe">
            <SampleLogo />
          </div>
          <span className="callout callout--size">1</span>
          <span className="callout callout--background">2</span>
          <span className="callout callout--safe">3</span>
          <span className="callout callout--logo">4</span>
        </div>
      </div>
    </Figure>
  )
}

export function LinkFigure() {
  return (
    <Figure caption="Одна общая ссылка подходит всем. Именная ссылка есть у каждой компании из списка.">
      <div className="mock-window">
        <div className="mock-link">
          <span className="mock-link__value">cropper.ru/t/7f3a…</span>
          <span className="mock-button"><DuplicateIcon />Скопировать ссылку</span>
        </div>
        <div className="mock-link mock-link--invite">
          <span className="mock-link__value"><MailIcon />pr@orbit.ru</span>
          <span className="mock-button mock-button--outline">Отправить</span>
        </div>
        <div className="link-kinds">
          <div>
            <LinkIcon />
            <strong>Общая</strong>
            <span className="link-kinds__note">Компания сама пишет своё название</span>
          </div>
          <div>
            <LinkIcon />
            <strong>Именная</strong>
            <span className="link-kinds__note">Логотип сразу попадает в строку компании</span>
          </div>
        </div>
      </div>
    </Figure>
  )
}

const companies = [
  { name: 'Орбита', detail: 'pr@orbit.ru', state: 'received', status: 'Получен 12 дек', logo: true },
  { name: 'Вектор', detail: 'brand@vector.ru', state: 'invited', status: 'Письмо 10 дек', logo: false },
  { name: 'Ромашка', detail: 'без почты', state: 'waiting', status: 'Ждём', logo: false },
  { name: 'Полюс', detail: 'логотип прислали раньше', state: 'done', status: 'Логотип есть', logo: false },
  { name: 'Сигма', detail: 'в этот раз не участвует', state: 'skip', status: 'Не нужен', logo: false },
]

export function CompaniesFigure() {
  return (
    <Figure caption="Список компаний: по цветной метке сразу видно, кто уже прислал логотип." wide>
      <div className="mock-window">
        <div className="mock-filters">
          <span className="mock-chip mock-chip--active">Все (5)</span>
          <span className="mock-chip">Ждём (2)</span>
          <span className="mock-chip">Готово (2)</span>
          <span className="mock-button mock-button--outline"><MailIcon />Отправить письма ждущим (1)</span>
        </div>
        <ul className="mock-companies">
          {companies.map(company => (
            <li key={company.name}>
              <span className={company.logo ? 'mock-thumb' : 'mock-thumb mock-thumb--empty'}>
                {company.logo ? <SampleLogo /> : null}
                {company.state === 'done' ? <CheckIcon /> : null}
              </span>
              <span className="mock-companies__name">
                <strong>{company.name}</strong>
                <small>{company.detail}</small>
              </span>
              <span className={`company-status company-status--${company.state}`}>{company.status}</span>
            </li>
          ))}
        </ul>
      </div>
    </Figure>
  )
}

const logos = [
  { mark: '☄', name: 'orbit' },
  { mark: '◆', name: 'vector' },
  { mark: '✿', name: 'romashka' },
  { mark: '❄', name: 'polus' },
  { mark: '∑', name: 'sigma' },
  { mark: '▲', name: 'alfa' },
]

export function LogosFigure() {
  return (
    <Figure caption="Все логотипы уже одного размера и формата. Скачайте по одному или все сразу архивом.">
      <div className="mock-window">
        <div className="mock-filters">
          <span className="mock-chip">Список</span>
          <span className="mock-chip mock-chip--active">Логотипы (6)</span>
          <span className="mock-button mock-button--outline"><DownloadIcon />Скачать все - ZIP</span>
        </div>
        <div className="mock-logos">
          {logos.map(logo => (
            <span key={logo.name}><SampleLogo mark={logo.mark} name={logo.name} /></span>
          ))}
        </div>
        <div className="mock-toggle">
          <span className="mock-toggle__track" />
          <span>Сообщать о новых логотипах на почту</span>
        </div>
      </div>
    </Figure>
  )
}

const actions = [
  { icon: <DuplicateIcon />, title: 'Похожий шаблон', text: 'Новый шаблон с теми же настройками и списком компаний' },
  { icon: <ExternalIcon />, title: 'Страница для компаний', text: 'Посмотреть, что увидит компания по ссылке' },
  { icon: <LockIcon />, title: 'Закрыть сбор', text: 'Ссылка перестанет принимать логотипы. Открыть можно снова' },
  { icon: <TrashIcon />, title: 'Удалить', text: 'Шаблон удалится вместе со всеми логотипами' },
]

export function ActionsFigure() {
  return (
    <ul className="guide-actions">
      {actions.map(action => (
        <li key={action.title}>
          <span className="guide-actions__icon" aria-hidden="true">{action.icon}</span>
          <strong>{action.title}</strong>
          <span>{action.text}</span>
        </li>
      ))}
    </ul>
  )
}

export function UploadFigure() {
  return (
    <div className="mini-stage">
      <div className="mini-dropzone">
        <strong>Перетащите сюда логотип</strong>
        <span className="mock-button">Выбрать файл</span>
        <small>SVG, PNG, JPG - до 10 МБ</small>
      </div>
    </div>
  )
}

export function CropFigure() {
  return (
    <div className="mini-stage">
      <div className="mini-crop">
        <SampleLogo />
        <span className="mini-crop__frame">
          <i className="mini-crop__corner mini-crop__corner--top-left" />
          <i className="mini-crop__corner mini-crop__corner--top-right" />
          <i className="mini-crop__corner mini-crop__corner--bottom-left" />
          <i className="mini-crop__corner mini-crop__corner--bottom-right" />
        </span>
      </div>
    </div>
  )
}

export function PlaceFigure() {
  return (
    <div className="mini-stage">
      <div className="mini-place">
        <span className="mini-place__safe" />
        <span className="mini-place__guide mini-place__guide--x" />
        <span className="mini-place__guide mini-place__guide--y" />
        <SampleLogo />
      </div>
      <div className="mini-slider">
        <span>Размер</span>
        <span className="mini-slider__track"><i /></span>
        <span>80 %</span>
      </div>
    </div>
  )
}

export function SendFigure() {
  return (
    <div className="mini-stage">
      <div className="mini-send">
        <span className="mini-send__field">ООО «Орбита»</span>
        <span className="mock-button">Отправить организатору</span>
        <span className="mini-send__done"><CheckIcon />Файл передан организатору</span>
      </div>
    </div>
  )
}

export function BackgroundFigure() {
  return (
    <div className="background-compare">
      <div>
        <span className="background-compare__plate">
          <span className="background-compare__box"><SampleLogo /></span>
        </span>
        <small>Было: виден белый прямоугольник</small>
      </div>
      <span className="background-compare__arrow">→</span>
      <div>
        <span className="background-compare__plate"><SampleLogo /></span>
        <small>Стало: фон убран</small>
      </div>
    </div>
  )
}
