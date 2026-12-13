export const routePaths = {
  home: '/',
  guide: '/guide',
  login: '/login',
  register: '/register',
  forgotPassword: '/forgot-password',
  resetPassword: '/reset-password/:token',
  publicTemplate: '/t/:templateId',
  templates: '/templates',
  templateNew: '/templates/new',
  template: '/templates/:templateId',
} as const

export function getTemplatePath(id: string): string {
  return `${routePaths.templates}/${id}`
}

export function getSimilarTemplatePath(id: string): string {
  return `${routePaths.templateNew}?from=${id}`
}
