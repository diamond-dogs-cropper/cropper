// Текст ошибки, которую код бросил для пользователя, или запасная фраза для всего остального.
export function getErrorText(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}
