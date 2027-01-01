import { getApiBaseUrl } from './config';
import { ApiError, ApiNetworkError, ApiNotConfiguredError } from './errors';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const announce = (event: 'api:online' | 'api:network-error' | 'api:write-success') => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(event)); };
const AUTH_FORM_PATHS = ['/auth/students/login', '/auth/admins/login', '/students/registration', '/auth/password-recovery', '/auth/password-reset'];
const isAuthForm = (pathname: string) => AUTH_FORM_PATHS.some((path) => pathname.endsWith(path));
const announceActionError = (pathname: string, error: unknown) => { if (typeof window !== 'undefined' && !isAuthForm(pathname)) window.dispatchEvent(new CustomEvent('api:action-error', { detail: error })); };
const serverMessage = (data: unknown) => typeof data === 'object' && data !== null && 'message' in data && typeof data.message === 'string' ? data.message : undefined;
const httpMessage = (status: number, data: unknown) => {
  const message = serverMessage(data);
  if (status === 429 || (status >= 400 && status < 500 && status !== 408)) return message ?? 'We could not complete that request. Check the details and try again.';
  if (status === 408) return 'The request timed out. Check your connection and try again.';
  if (status === 503 && message) return message;
  if (status === 503) return 'The service is temporarily unavailable. Please try again in a moment.';
  return 'Something went wrong on our side. Please try again.';
};
export type ApiEndpoint = { path: string; method: HttpMethod };
export type ApiRequestOptions = { method?: HttpMethod; headers?: HeadersInit; body?: unknown; query?: URLSearchParams; signal?: AbortSignal };
export type ApiClientOptions = {
  baseUrl?: string;
  headers?: HeadersInit;
  fetchImpl?: typeof fetch;
  /** Optional contract-specific check for HTTP 2xx responses the backend marks unsuccessful. */
  unsuccessfulResponseMessage?: (response: Response, body: unknown) => string | undefined;
};

export class ApiClient {
  private readonly fetchImpl: typeof fetch;
  private readonly defaultHeaders: Headers;
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(private readonly options: ApiClientOptions = {}) {
    // Called without a receiver: browsers throw "Illegal invocation" if fetch is called as this.fetchImpl().
    const impl = options.fetchImpl;
    this.fetchImpl = (input, init) => (impl ?? fetch)(input, init);
    this.defaultHeaders = new Headers(options.headers);
  }

  request<TResponse>(path: string, options: ApiRequestOptions = {}): Promise<TResponse> {
    const method = options.method ?? 'GET';
    if (method === 'GET' || options.signal) return this.perform<TResponse>(path, options);
    const key = `${method} ${path} ${options.query?.toString() ?? ''} ${JSON.stringify(options.body ?? null)}`;
    const existing = this.inFlight.get(key);
    if (existing) return existing as Promise<TResponse>;
    const task = this.perform<TResponse>(path, options);
    this.inFlight.set(key, task);
    task.then(() => undefined, () => undefined).finally(() => { if (this.inFlight.get(key) === task) this.inFlight.delete(key); });
    return task;
  }

  private async perform<TResponse>(path: string, options: ApiRequestOptions = {}): Promise<TResponse> {
    const baseUrl = this.options.baseUrl?.trim() || getApiBaseUrl();
    if (!baseUrl) {
      console.error('[api] No API base URL is configured. Set VITE_API_BASE_URL.');
      throw new ApiNotConfiguredError();
    }
    const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const url = new URL(path.replace(/^\/+/, ''), new URL(normalizedBase, window.location.origin));
    options.query?.forEach((value, key) => url.searchParams.append(key, value));
    const headers = new Headers(this.defaultHeaders);
    new Headers(options.headers).forEach((value, key) => headers.set(key, value));
    headers.set('Accept', headers.get('Accept') ?? 'application/json');
    let body: BodyInit | undefined;
    if (options.body !== undefined) {
      headers.set('Content-Type', headers.get('Content-Type') ?? 'application/json');
      body = JSON.stringify(options.body);
    }
    let response: Response;
    try {
      response = await this.fetchImpl(url, { method: options.method ?? 'GET',
        credentials: 'include', headers, body, signal: options.signal });
    } catch (error) {
      if (options.signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) throw error;
      console.error('[api] Network request failed', { method: options.method ?? 'GET', url: url.toString(), cause: error });
      announce('api:network-error');
      throw new ApiNetworkError({ cause: error });
    }
    announce('api:online');
    const contentType = response.headers.get('content-type') ?? '';
    const text = response.status === 204 ? '' : await response.text();
    let data: unknown;
    if (text) {
      if (contentType.includes('application/json')) {
        try { data = JSON.parse(text); }
        catch (error) {
          console.error('[api] Invalid JSON response', { status: response.status, url: url.toString(), body: text.slice(0, 500), cause: error });
          const apiError = new ApiError('We could not read the response. Please try again.', response.status, text, { cause: error });
          if ((options.method ?? 'GET') !== 'GET') announceActionError(url.pathname, apiError);
          throw apiError;
        }
      } else data = text;
    }
    if (!response.ok) {
      console.error('[api] Request failed', { status: response.status, url: url.toString(), body: data });
      const apiError = new ApiError(httpMessage(response.status, data), response.status, data);
      if ((options.method ?? 'GET') !== 'GET') announceActionError(url.pathname, apiError);
      throw apiError;
    }
    const unsuccessfulMessage = this.options.unsuccessfulResponseMessage?.(response, data);
    if (unsuccessfulMessage) { const apiError = new ApiError(unsuccessfulMessage, response.status, data); if ((options.method ?? 'GET') !== 'GET') announceActionError(url.pathname, apiError); throw apiError; }
    if ((options.method ?? 'GET') !== 'GET' && !url.pathname.endsWith('/notifications/read')) announce('api:write-success');
    return data as TResponse;
  }

  requestEndpoint<TResponse>(endpoint: ApiEndpoint, options: Omit<ApiRequestOptions, 'method'> = {}): Promise<TResponse> {
    return this.request<TResponse>(endpoint.path, { ...options, method: endpoint.method });
  }
}

export const apiClient = new ApiClient();
