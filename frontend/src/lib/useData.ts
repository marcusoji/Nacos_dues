import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../api/client';
import { ApiError } from '../api/errors';

export const errorText = (e: unknown) => (e instanceof ApiError ? (e.response as { message?: string } | undefined)?.message ?? e.message : e instanceof Error ? e.message : 'Something went wrong');
export type Due = { obligationId: number; name: string; amountKobo: number; session: string; paid: number; receiptCode: string | null; pendingReference?: string | null };
export const naira = (kobo: number) => {
  const amount = kobo / 100;
  return `₦${amount.toLocaleString('en-NG', { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 })}`;
};

export function useData<T>(path: string | null) {
  const [data, setData] = useState<T>(); const [error, setError] = useState('');
  const reload = useCallback(() => {
    if (!path) { setData(undefined); setError(''); return Promise.resolve(); }
    return apiClient.request<T>(path).then((d) => { setData(d); setError(''); }, (e) => setError(errorText(e)));
  }, [path]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, reload };
}
