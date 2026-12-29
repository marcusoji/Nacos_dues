import { getApiBaseUrl } from './config';
import { ApiError, ApiNetworkError, ApiNotConfiguredError } from './errors';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const announce = (event: 'api:online' | 'api:network-error') => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(event)); };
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

  constructor(private readonly options: ApiClientOptions = {}) {
    // Called without a receiver: browsers throw "Illegal invocation" if fetch is called as this.fetchImpl().
    const impl = options.fetchImpl;
    this.fetchImpl = (input, init) => (impl ?? fetch)(input, init);
    this.defaultHeaders = new Headers(options.headers);
  }

  async request<TResponse>(path: string, options: ApiRequestOptions = {}): Promise<TResponse> {
    const baseUrl = this.options.baseUrl?.trim() || getApiBaseUrl();
    if (!baseUrl) throw new ApiNotConfiguredError();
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
        catch (error) { throw new ApiError('The backend returned invalid JSON.', response.status, text, { cause: error }); }
      } else data = text;
    }
    if (!response.ok) throw new ApiError(`The backend request failed with HTTP ${response.status}.`, response.status, data);
    const unsuccessfulMessage = this.options.unsuccessfulResponseMessage?.(response, data);
    if (unsuccessfulMessage) throw new ApiError(unsuccessfulMessage, response.status, data);
    return data as TResponse;
  }

  requestEndpoint<TResponse>(endpoint: ApiEndpoint, options: Omit<ApiRequestOptions, 'method'> = {}): Promise<TResponse> {
    return this.request<TResponse>(endpoint.path, { ...options, method: endpoint.method });
  }
}

export const apiClient = new ApiClient();
