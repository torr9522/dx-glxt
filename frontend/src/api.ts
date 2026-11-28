let csrfToken = ''

const configuredTimeout = Number(import.meta.env.VITE_API_TIMEOUT_MS || 10_000)
const configuredRetryDelay = Number(import.meta.env.VITE_API_RETRY_DELAY_MS || 250)
const DEFAULT_TIMEOUT_MS = Number.isFinite(configuredTimeout) && configuredTimeout >= 100 ? configuredTimeout : 10_000
const DEFAULT_RETRY_DELAY_MS = Number.isFinite(configuredRetryDelay) && configuredRetryDelay >= 0 ? configuredRetryDelay : 250

export type ApiErrorKind = 'http' | 'timeout' | 'network' | 'cancelled' | 'contract'

export class ApiError extends Error {
  constructor(
    message: string,
    readonly kind: ApiErrorKind,
    readonly status: number | null = null,
    readonly retryable = false,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export interface ApiRequestOptions<T> extends RequestInit {
  timeoutMs?: number
  retries?: number
  parse?: (value: unknown) => T
}

export function setCsrfToken(value?: string) {
  csrfToken = value || ''
}

export function isCancelledRequest(reason: unknown): boolean {
  return reason instanceof ApiError && reason.kind === 'cancelled'
}

function errorDetail(value: unknown, fallback: string): string {
  if (typeof value === 'object' && value !== null && 'detail' in value && typeof value.detail === 'string') return value.detail
  return fallback
}

function requestId(): string {
  return globalThis.crypto?.randomUUID?.() || `dx-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

async function retryDelay(signal: AbortSignal | null, attempt: number): Promise<void> {
  const delay = DEFAULT_RETRY_DELAY_MS * Math.max(1, attempt)
  if (!delay) return
  await new Promise<void>((resolve, reject) => {
    const finish = () => {
      signal?.removeEventListener('abort', cancel)
      resolve()
    }
    const timer = window.setTimeout(finish, delay)
    const cancel = () => {
      window.clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
      reject(new ApiError('请求已取消', 'cancelled'))
    }
    if (signal?.aborted) cancel()
    else signal?.addEventListener('abort', cancel, { once: true })
  })
}

async function requestOnce<T>(path: string, options: ApiRequestOptions<T>, timeoutMs: number): Promise<T> {
  const { parse, retries: _retries, timeoutMs: _timeoutMs, signal: callerSignal, ...requestOptions } = options
  const headers = new Headers(requestOptions.headers)
  if (requestOptions.body && !(requestOptions.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  if (csrfToken && requestOptions.method && requestOptions.method !== 'GET') headers.set('X-CSRF-Token', csrfToken)
  if (!headers.has('X-Request-ID')) headers.set('X-Request-ID', requestId())

  const controller = new AbortController()
  let timedOut = false
  const cancelFromCaller = () => controller.abort(callerSignal?.reason)
  if (callerSignal?.aborted) cancelFromCaller()
  else callerSignal?.addEventListener('abort', cancelFromCaller, { once: true })
  const timer = window.setTimeout(() => {
    timedOut = true
    controller.abort(new DOMException('Request timed out', 'TimeoutError'))
  }, timeoutMs)

  try {
    const response = await fetch(path, { ...requestOptions, headers, signal: controller.signal, credentials: 'same-origin' })
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => null)
      const fallback = response.status >= 500 ? `服务暂时不可用 (${response.status})` : `请求失败 (${response.status})`
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500
      throw new ApiError(errorDetail(body, fallback), 'http', response.status, retryable)
    }
    const body: unknown = await response.json()
    if (!parse) return body as T
    try {
      return parse(body)
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : '服务返回的数据格式不正确'
      throw new ApiError(message, 'contract')
    }
  } catch (reason) {
    if (reason instanceof ApiError) throw reason
    if (timedOut) throw new ApiError('请求超时，请检查网络或服务状态后重试', 'timeout', null, true)
    if (callerSignal?.aborted) throw new ApiError('请求已取消', 'cancelled')
    throw new ApiError('无法连接服务，请检查网络后重试', 'network', null, true)
  } finally {
    window.clearTimeout(timer)
    callerSignal?.removeEventListener('abort', cancelFromCaller)
  }
}

export async function api<T = unknown>(path: string, options: ApiRequestOptions<T> = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase()
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const retries = options.retries ?? (method === 'GET' ? 1 : 0)
  let attempt = 0
  while (true) {
    try {
      return await requestOnce(path, options, timeoutMs)
    } catch (reason) {
      const error = reason instanceof ApiError ? reason : new ApiError('请求失败', 'network', null, true)
      if (!error.retryable || attempt >= retries || options.signal?.aborted) {
        if (error.status === 401 && !path.startsWith('/api/auth/')) {
          window.dispatchEvent(new CustomEvent('dx-glxt:auth-required', { detail: error.message }))
        }
        throw error
      }
      attempt += 1
      await retryDelay(options.signal || null, attempt)
    }
  }
}

export const post = <T>(path: string, body?: unknown, options: ApiRequestOptions<T> = {}) => api<T>(path, { ...options, method: 'POST', body: body === undefined ? undefined : JSON.stringify(body), retries: 0 })
export const put = <T>(path: string, body: unknown, options: ApiRequestOptions<T> = {}) => api<T>(path, { ...options, method: 'PUT', body: JSON.stringify(body), retries: 0 })
export const remove = <T>(path: string, options: ApiRequestOptions<T> = {}) => api<T>(path, { ...options, method: 'DELETE', retries: 0 })
