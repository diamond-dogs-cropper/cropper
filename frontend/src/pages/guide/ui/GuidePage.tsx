import type { ReactNode } from 'react'
import { routePaths } from '../../../app/router/routePaths'
import { ButtonLink } from '../../../shared/ui/ButtonLink'
import { SiteHeader } from '../../../widgets/site-header/ui/SiteHeader'
import {
  ActionsFigure,
  BackgroundFigure,
  CompaniesFigure,
  CropFigure,
  FlowFigure,
  LinkFigure,
  LogosFigure,
  PlaceFigure,
  PlateFigure,
  SendFigure,
  UploadFigure,
} from './GuideFigures'
import './guide.css'

const contents = [
  {
    id: 'organizer',
    title: '1. Организатору',
    items: [
      { id: 'account', title: 'Вход в кабинет' },
      { id: 'template', title: 'Создание шаблона' },
      { id: 'link', title: 'Ссылка и приглашения' },
      { id: 'companies', title: 'Список компаний' },
      { id: 'logos', title: 'Готовые логотипы' },
      { id: 'manage', title: 'Управление шаблоном' },
    ],
  },
  {
    id: 'company',
    title: '2. Компании',
    items: [
      { id: 'steps', title: 'Четыре шага' },
      { id: 'tips', title: 'Если что-то не так' },
    ],
  },
  { id: 'faq', title: '3. Частые вопросы', items: [] },
]

const plateParts = [
  { title: 'Размер', text: 'Ширина и высота готового файла в пикселях, от 32 до 4000. Есть готовые варианты: 400×220, 300×300, 512×512, 1200×400.' },
  { title: 'Фон', text: 'Любой цвет или прозрачный. Прозрачный фон доступен только для PNG и WebP.' },
  { title: 'Охранные отступы', text: 'Расстояние от края плашки до логотипа. Можно задать одно число на все стороны или каждую сторону отдельно.' },
  { title: 'Логотип', text: 'Компания сама подгонит его под эти правила. Выйти за оранжевую рамку он не сможет.' },
]

const statuses = [
  { state: 'waiting', label: 'Ждём', text: 'компания есть в списке, логотипа пока нет' },
  { state: 'invited', label: 'Письмо 10 дек', text: 'приглашение отправлено, ждём ответа' },
  { state: 'received', label: 'Получен 12 дек', text: 'логотип пришёл, его можно скачать' },
  { state: 'done', label: 'Логотип есть', text: 'вы отметили, что логотип у вас уже есть' },
  { state: 'skip', label: 'Не нужен', text: 'компании логотип в этот раз не нужен' },
]

const companySteps = [
  {
    figure: <UploadFigure />,
    title: 'Загрузите файл',
    text: 'Перетащите логотип в окно или нажмите «Выбрать файл». Лучше всего подходит SVG или PNG с прозрачным фоном.',
  },
  {
    figure: <CropFigure />,
    title: 'Обрежьте поля',
    text: 'Пустые поля вокруг логотипа срезаются сами. Если нужно, потяните рамку за углы и нажмите «Применить обрезку».',
  },
  {
    figure: <PlaceFigure />,
    title: 'Поставьте на плашку',
    text: 'Перетащите логотип мышью, пальцем или стрелками на клавиатуре, ползунком измените размер. «Центрировать» вернёт его в середину.',
  },
  {
    figure: <SendFigure />,
    title: 'Отправьте',
    text: 'Напишите название компании и нажмите «Отправить организатору». Готовый файл можно скачать и себе.',
  },
]

const tips = [
  {
    figure: <BackgroundFigure />,
    title: 'Вокруг логотипа виден фон',
    text: 'Так бывает с JPG и PNG без прозрачности. Нажмите «Убрать фон»: однотонный фон уберётся сам. Передумали? Нажмите «Вернуть фон».',
  },
  {
    title: 'Логотип выглядит размытым',
    text: 'Появится предупреждение, если картинка растянута больше своего размера. Загрузите файл покрупнее или векторный SVG.',
  },
  {
    title: 'Не получается ровно по центру',
    text: 'Когда тянете логотип, появляются линии-направляющие. Рядом с центром логотип «прилипает» сам, а линия становится зелёной.',
  },
  {
    title: 'Сделали что-то не то',
    text: '«Отменить» или Ctrl+Z вернёт прошлый шаг, «Сбросить всё» вернёт логотип к началу. «Подсказки» над плашкой покажут, где что находится.',
  },
]

const questions = [
  {
    question: 'Компании нужно регистрироваться?',
    answer: 'Нет. Ей достаточно открыть ссылку от организатора. Регистрация нужна только тому, кто создаёт шаблоны.',
  },
  {
    question: 'Какие файлы можно загрузить?',
    answer: 'SVG, PNG и JPG размером до 10 МБ. Какие из них принимать, решает организатор в настройках шаблона.',
  },
  {
    question: 'Компания отправила не тот логотип. Что делать?',
    answer: 'Если компания есть в списке, она может открыть свою именную ссылку ещё раз и отправить новый файл: он заменит старый. Организатор может удалить неудачный логотип в меню строки.',
  },
  {
    question: 'Можно поменять размер плашки после создания?',
    answer: 'Нет, параметры шаблона не меняются, чтобы все логотипы были одинаковыми. Создайте похожий шаблон: настройки и список компаний перенесутся, их можно поправить.',
  },
  {
    question: 'Логотип пришёл по общей ссылке. Как понять, чей он?',
    answer: 'Он появится сверху списка с меткой «Не из списка». Нажмите «Привязать к компании» и выберите нужную строку.',
  },
  {
    question: 'Забыл пароль от кабинета. Как войти?',
    answer: 'На странице входа нажмите «Забыли пароль?» и укажите почту. Придёт письмо со ссылкой: по ней задайте новый пароль, и вы сразу войдёте.',
  },
  {
    question: 'Как остановить приём логотипов?',
    answer: 'Нажмите на замок на странице шаблона. Ссылка перестанет принимать файлы, а всё полученное останется у вас.',
  },
]

function Section({ children, id, title }: Readonly<{ children: ReactNode; id: string; title: string }>) {
  return (
    <section aria-labelledby={`${id}-title`} className="guide-section" id={id}>
      <h3 id={`${id}-title`}>{title}</h3>
      {children}
    </section>
  )
}

function Chapter({ children, id, lead, number, title }: Readonly<{
  children: ReactNode
  id: string
  lead: string
  number: string
  title: string
}>) {
  return (
    <section aria-labelledby={`${id}-title`} className="guide-chapter" id={id}>
      <header className="guide-chapter__head">
        <span className="guide-chapter__number">{number}</span>
        <div>
          <h2 id={`${id}-title`}>{title}</h2>
          <p>{lead}</p>
        </div>
      </header>
      {children}
    </section>
  )
}

function Contents() {
  return (
    <nav aria-label="Содержание" className="guide-contents">
      <p>Содержание</p>
      <ol>
        {contents.map(chapter => (
          <li key={chapter.id}>
            <a href={`#${chapter.id}`}>{chapter.title}</a>
            {chapter.items.length > 0 ? (
              <ol>
                {chapter.items.map(item => (
                  <li key={item.id}><a href={`#${item.id}`}>{item.title}</a></li>
                ))}
              </ol>
            ) : null}
          </li>
        ))}
      </ol>
    </nav>
  )
}

function Intro() {
  return (
    <header className="guide-intro">
      <p className="guide-intro__eyebrow">Инструкция</p>
      <h1>Как работает Cropper</h1>
      <p className="guide-intro__lead">
        Cropper помогает собрать логотипы компаний в одном виде: одного размера, с одинаковыми
        отступами и в нужном формате. Никаких писем с вложениями и ручной подгонки в редакторе.
      </p>
      <FlowFigure />
      <div className="guide-roles">
        <a className="guide-role" href="#organizer">
          <span className="guide-role__badge">Организатор</span>
          <strong>Мне нужно собрать логотипы</strong>
          <span>Вы проводите мероприятие и хотите получить логотипы партнёров в одном формате.</span>
        </a>
        <a className="guide-role guide-role--company" href="#company">
          <span className="guide-role__badge">Компания</span>
          <strong>Мне прислали ссылку</strong>
          <span>Вас попросили подготовить логотип. Регистрироваться не нужно.</span>
        </a>
      </div>
    </header>
  )
}

function OrganizerChapter() {
  return (
    <Chapter
      id="organizer"
      lead="Создайте шаблон, разошлите ссылку и скачайте готовые логотипы."
      number="1"
      title="Организатору"
    >
      <Section id="account" title="Вход в кабинет">
        <p>
          Зарегистрируйтесь по почте и паролю. После входа откроется раздел <b>«Мои шаблоны»</b>:
          здесь хранятся все ваши шаблоны и присланные логотипы.
        </p>
        <ButtonLink to={routePaths.register}>Зарегистрироваться</ButtonLink>
      </Section>

      <Section id="template" title="Создание шаблона">
        <p>
          Шаблон описывает, каким должен быть готовый логотип. Нажмите <b>«Создать шаблон»</b>,
          придумайте название и заполните параметры. Справа сразу видно, как будет выглядеть плашка.
        </p>
        <div className="guide-split">
          <PlateFigure />
          <ol className="guide-legend">
            {plateParts.map((part, index) => (
              <li key={part.title}>
                <span className="callout">{index + 1}</span>
                <div>
                  <strong>{part.title}</strong>
                  <p>{part.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div className="guide-note">
          <strong>Форматы файлов.</strong> Отметьте, какие файлы принимать от компаний (SVG, PNG, JPG),
          и в каком формате получить результат (PNG, JPG или WebP). Описание шаблона компании увидят на
          странице загрузки и в письме.
        </div>
      </Section>

      <Section id="link" title="Ссылка и приглашения">
        <p>
          У каждого шаблона своя ссылка. Нажмите <b>«Скопировать ссылку»</b> и отправьте её
          компаниям любым удобным способом: в мессенджере, в письме, в чате. Или впишите почту
          компании, и сервис сам отправит ей приглашение.
        </p>
        <LinkFigure />
      </Section>

      <Section id="companies" title="Список компаний">
        <p>
          Если вы знаете, у кого собираете логотипы, нажмите <b>«Добавить компании»</b> и вставьте
          список: по одной компании на строку, почту через запятую. Можно скопировать две колонки
          прямо из Excel или Google Таблиц.
        </p>
        <CompaniesFigure />
        <ul className="guide-statuses">
          {statuses.map(status => (
            <li key={status.state}>
              <span className={`company-status company-status--${status.state}`}>{status.label}</span>
              {status.text}
            </li>
          ))}
        </ul>
        <div className="guide-note">
          <strong>Напоминания.</strong> Кнопка «Отправить письма ждущим» разошлёт приглашения всем,
          кто ещё не прислал логотип. Напомнить одной компании можно кнопкой в её строке.
        </div>
      </Section>

      <Section id="logos" title="Готовые логотипы">
        <p>
          Присланные логотипы появляются на странице шаблона сразу. Включите
          переключатель <b>«Сообщать о новых логотипах»</b>, и о каждом новом файле придёт письмо.
        </p>
        <LogosFigure />
      </Section>

      <Section id="manage" title="Управление шаблоном">
        <p>Кнопки в правом верхнем углу страницы шаблона:</p>
        <ActionsFigure />
      </Section>
    </Chapter>
  )
}

function CompanyChapter() {
  return (
    <Chapter
      id="company"
      lead="Откройте ссылку от организатора и подготовьте логотип за пару минут. Регистрация не нужна."
      number="2"
      title="Компании"
    >
      <Section id="steps" title="Четыре шага">
        <p>
          Рядом с редактором всегда видны требования организатора: размер плашки, фон, отступы и
          формат готового файла.
        </p>
        <ol className="guide-steps">
          {companySteps.map((step, index) => (
            <li key={step.title}>
              <div className="guide-steps__figure" aria-hidden="true">{step.figure}</div>
              <span className="guide-steps__number">Шаг {index + 1}</span>
              <h4>{step.title}</h4>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="tips" title="Если что-то не так">
        <ul className="guide-tips">
          {tips.map(tip => (
            <li className={tip.figure ? 'guide-tips__wide' : undefined} key={tip.title}>
              {tip.figure ? <div aria-hidden="true">{tip.figure}</div> : null}
              <div>
                <h4>{tip.title}</h4>
                <p>{tip.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </Section>
    </Chapter>
  )
}

function Faq() {
  return (
    <Chapter id="faq" lead="Короткие ответы на то, о чём спрашивают чаще всего." number="3" title="Частые вопросы">
      <div className="guide-faq">
        {questions.map(item => (
          <details key={item.question}>
            <summary>{item.question}</summary>
            <p>{item.answer}</p>
          </details>
        ))}
      </div>
    </Chapter>
  )
}

export function Component() {
  return (
    <div className="guide-page">
      <SiteHeader action={<ButtonLink to={routePaths.login}>Создать шаблон</ButtonLink>} withMark />
      <main className="guide-layout">
        <Contents />
        <article className="guide-content">
          <Intro />
          <OrganizerChapter />
          <CompanyChapter />
          <Faq />
          <aside className="guide-cta">
            <div>
              <h2>Готовы попробовать?</h2>
              <p>Первый шаблон создаётся за минуту.</p>
            </div>
            <ButtonLink size="large" to={routePaths.login}>Создать шаблон</ButtonLink>
          </aside>
        </article>
      </main>
    </div>
  )
}
