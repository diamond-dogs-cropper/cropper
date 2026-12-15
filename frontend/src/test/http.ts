import { vi } from 'vitest'

export interface Call {
  body: unknown
  credentials: RequestCredentials | undefined
  headers: Headers
  method: string
  url: string
}

type Reply = Response | Error | ((call: Call) => Response | Promise<Response>)

interface Route {
  method: string
  path: string | RegExp
  reply: Reply
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json' },
    status,
  })
}

export function noContent(): Response {
  return new Response(null, { status: 204 })
}

export function apiError(status: number, message: string, code = 'error'): Response {
  return json({ code, message }, status)
}

function readBody(body: BodyInit | null | undefined): unknown {
  if (typeof body === 'string') {
    return JSON.parse(body) as unknown
  }
  return body ?? null
}

function matches(route: Route, method: string, url: string): boolean {
  const path = url.split('?')[0]
  const isPath = typeof route.path === 'string' ? route.path === path : route.path.test(url)
  return route.method === method && isPath
}

// Подменённый fetch: ответы задаются по методу и пути, все запросы запоминаются.
export function mockApi() {
  const routes: Route[] = []
  const calls: Call[] = []

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = input instanceof Request ? input.url : String(input)
    const method = init.method ?? 'GET'
    const call: Call = {
      method,
      url,
      body: readBody(init.body),
      credentials: init.credentials,
      headers: new Headers(init.headers),
    }
    calls.push(call)
    const index = routes.findIndex(route => matches(route, method, url))
    if (index === -1) {
      throw new Error(`Нет ответа для ${method} ${url}`)
    }
    const { reply } = routes[index]
    if (reply instanceof Error) {
      throw reply
    }
    return typeof reply === 'function' ? reply(call) : reply.clone()
  })
  vi.stubGlobal('fetch', fetchMock)

  const api = {
    calls,
    on(method: string, path: string | RegExp, reply: Reply) {
      routes.unshift({ method, path, reply })
      return api
    },
    requests(method: string, path: string) {
      return calls.filter(call => call.method === method && call.url.split('?')[0] === path)
    },
  }
  return api
}

export interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
  settle: (value: T) => Promise<T>
}

// Обещание, которое тест выполняет сам, когда нужно; settle ещё и ждёт, пока его обработают.
export function deferred<T = Response>(): Deferred<T> {
  const result = {} as Deferred<T>
  result.promise = new Promise<T>(resolve => { result.resolve = resolve })
  result.settle = value => {
    result.resolve(value)
    return result.promise
  }
  return result
}
