export function getApiBaseUrl(): string | undefined {
  const value = import.meta.env.VITE_API_BASE_URL?.trim();
  return value || undefined;
}

export function hasApiBaseUrl(): boolean {
  return getApiBaseUrl() !== undefined;
}
