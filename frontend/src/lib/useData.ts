import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../api/client';
import { ApiError } from '../api/errors';

const fieldLabels: Record<string, string> = {
  fullName: 'Full name', matricNo: 'Matric number', department: 'Department', level: 'Level', email: 'Email', phone: 'Phone number',
  password: 'Password', confirmPassword: 'Confirm password', currentPassword: 'Current password', identifier: 'Email or matric number',
  code: 'Authenticator code', token: 'Reset token', dueId: 'Due', obligationId: 'Due', reason: 'Reason',
};
const fieldErrorText = (message: string) => {
  if (/^Required$/i.test(message)) return 'is required';
  if (/^Invalid email$/i.test(message)) return 'enter a valid email address';
  const min = /(?:String must contain at least|Too small: expected string to have >=?)\s*(\d+)\s*(?:character\(s\)|characters?)/i.exec(message);
  if (min) return `must be at least ${min[1]} characters`;
  return message.charAt(0).toLowerCase() + message.slice(1);
};
export const errorText = (e: unknown) => {
  if (e instanceof ApiError) {
    if (e.status && e.status >= 500) return e.message;
    const body = e.response as { message?: string; fields?: Record<string, string[] | undefined> } | undefined;
    const details = Object.entries(body?.fields ?? {}).flatMap(([field, messages]) => {
      const text = messages?.filter(Boolean).map(fieldErrorText).join(' ');
      return text ? [`${fieldLabels[field] ?? field}: ${text}`] : [];
    });
    if (details.length) return details.join('. ');
    return body?.message ?? e.message;
  }
  return e instanceof Error ? e.message : 'Something went wrong. Please try again.';
};
export type Due = { obligationId: number; name: string; amountKobo: number; session: string; paid: number; receiptCode: string | null; pendingReference?: string | null; legacy?: number };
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
