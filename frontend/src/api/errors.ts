export class ApiError extends Error {
  constructor(message: string, readonly status?: number, readonly response?: unknown, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ApiError';
  }
}

export class ApiNotConfiguredError extends ApiError {
  constructor() {
    super('The service is not available right now. Please try again later.');
    this.name = 'ApiNotConfiguredError';
  }
}

export class ApiNetworkError extends ApiError {
  constructor(options?: ErrorOptions) {
    super('Network error. Check your connection and try again.', undefined, undefined, options);
    this.name = 'ApiNetworkError';
  }
}
