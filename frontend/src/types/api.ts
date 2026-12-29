/** API envelope shape stays open until the backend response contract is agreed. */
export type ApiRequestBody<T> = T;
export type ApiResponseBody<T> = T;
export type ApiResourceState<T> =
  | { status: 'idle' | 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; error: Error };
