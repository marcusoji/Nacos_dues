import type { ApiClient, ApiEndpoint } from '../api/client';
import { ApiError } from '../api/errors';

export type EndpointCallOptions<TRequest = unknown> = { body?: TRequest; query?: URLSearchParams; signal?: AbortSignal; headers?: HeadersInit };
export function callEndpoint<TRequest, TResponse>(client: ApiClient, endpoint: ApiEndpoint | undefined, operation: string, options: EndpointCallOptions<TRequest> = {}): Promise<TResponse> {
  if (!endpoint) return Promise.reject(new ApiError(`API contract for ${operation} has not been configured.`));
  return client.requestEndpoint<TResponse>(endpoint, options);
}

export function endpointOperation(client: ApiClient, endpoint: ApiEndpoint | undefined, operation: string) {
  return <TRequest = unknown, TResponse = unknown>(options: EndpointCallOptions<TRequest> = {}): Promise<TResponse> =>
    callEndpoint<TRequest, TResponse>(client, endpoint, operation, options);
}
