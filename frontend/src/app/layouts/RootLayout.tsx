import { useEffect } from 'react'
import { matchPath, Outlet, ScrollRestoration, useLocation, useNavigation } from 'react-router-dom'
import { routePaths } from '../router/routePaths'

const pageTitles: [path: string, title: string][] = [
  [routePaths.home, 'Cropper — подготовка логотипов'],
  [routePaths.guide, 'Инструкция — Cropper'],
  [routePaths.login, 'Вход — Cropper'],
  [routePaths.register, 'Регистрация — Cropper'],
  [routePaths.forgotPassword, 'Восстановление пароля — Cropper'],
  [routePaths.resetPassword, 'Новый пароль — Cropper'],
  [routePaths.templateNew, 'Новый шаблон — Cropper'],
  [routePaths.templates, 'Мои шаблоны — Cropper'],
  [routePaths.template, 'Шаблон — Cropper'],
  [routePaths.publicTemplate, 'Подготовка логотипа — Cropper'],
]

function getPageTitle(pathname: string, search: string): string {
  if (matchPath(routePaths.templateNew, pathname) && new URLSearchParams(search).has('from')) {
    return 'Похожий шаблон — Cropper'
  }
  const page = pageTitles.find(([path]) => matchPath(path, pathname))
  return page ? page[1] : 'Страница не найдена — Cropper'
}

export function RootLayout() {
  const { pathname, search } = useLocation()
  const navigation = useNavigation()
  const isNavigating = navigation.state !== 'idle'

  useEffect(() => {
    document.title = getPageTitle(pathname, search)
  }, [pathname, search])

  return (
    <>
      <div
        aria-hidden="true"
        className={`navigation-progress${isNavigating ? ' navigation-progress--active' : ''}`}
      >
        <span />
      </div>
      <output className="visually-hidden">{isNavigating ? 'Загрузка страницы' : ''}</output>
      <Outlet />
      <ScrollRestoration />
    </>
  )
}
