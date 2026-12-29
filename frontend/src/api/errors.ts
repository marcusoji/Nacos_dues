export class ApiError extends Error {
  constructor(message: string, readonly status?: number, readonly response?: unknown, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ApiError';
  }
}

export class ApiNotConfiguredError extends ApiError {
  constructor() {
    super('Backend API URL is not configured. Set VITE_API_BASE_URL to use API services.');
    this.name = 'ApiNotConfiguredError';
  }
}

export class ApiNetworkError extends ApiError {
  constructor(options?: ErrorOptions) {
    super('The backend could not be reached. Check the network and try again.', undefined, undefined, options);
    this.name = 'ApiNetworkError';
  }
}
