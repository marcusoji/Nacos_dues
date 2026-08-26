import axios, { AxiosError } from "axios";

// Access/refresh tokens live in httpOnly cookies (set by the backend) — this
// client NEVER reads or writes a token itself. `withCredentials: true` is
// what makes the browser attach those cookies automatically; there is
// deliberately no Authorization header and no localStorage anywhere in this
// app (Section 26 of the brief).
export const api = axios.create({
  baseURL: `${import.meta.env.VITE_API_URL ?? ""}/api`,
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

let isRefreshing = false;
let refreshWaiters: Array<() => void> = [];

// A 401 on any authenticated call triggers exactly one refresh attempt;
// concurrent requests that 401 while a refresh is already in flight queue
// behind it instead of each independently hammering /auth/refresh.
api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config;
    const isAuthRoute = original?.url?.includes("/auth/login") || original?.url?.includes("/auth/refresh");

    if (error.response?.status === 401 && original && !isAuthRoute && !(original as { _retried?: boolean })._retried) {
      (original as { _retried?: boolean })._retried = true;

      if (isRefreshing) {
        await new Promise<void>((resolve) => refreshWaiters.push(resolve));
        return api(original);
      }

      isRefreshing = true;
      try {
        await api.post("/auth/refresh");
        refreshWaiters.forEach((resolve) => resolve());
        refreshWaiters = [];
        return api(original);
      } catch (refreshError) {
        refreshWaiters = [];
        // Refresh itself failed — the session is genuinely over. Let the
        // caller's own error handling / AuthContext redirect to login.
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export interface ApiErrorShape {
  error: { code: string; message: string; requestId?: string; details?: unknown };
}

export function getApiErrorMessage(err: unknown, fallback = "Something went wrong. Please try again."): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as ApiErrorShape | undefined;
    if (data?.error?.message) return data.error.message;
  }
  return fallback;
}

export function getApiErrorCode(err: unknown): string | undefined {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as ApiErrorShape | undefined;
    return data?.error?.code;
  }
  return undefined;
}
