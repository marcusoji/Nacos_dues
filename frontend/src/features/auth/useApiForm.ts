import { useEffect, useState, type FormEvent } from 'react';
import { apiClient } from '../../api/client';
import { ApiError } from '../../api/errors';

export type FormTone = 'error' | 'warning' | 'info';

const retrySeconds = (status: number | undefined, text: string) => {
  if (status !== 429) return 0;
  const match = /(?:in|after)\s+(\d+)\s*(second|minute|hour)s?/i.exec(text);
  if (!match) return 30;
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  return unit.startsWith('hour') ? value * 3600 : unit.startsWith('minute') ? value * 60 : value;
};

export function useApiForm(path: string, onDone: () => void, extra: Record<string, string> = {}) {
  const [message, setMessage] = useState('');
  const [tone, setTone] = useState<FormTone>('error');
  const [pending, setPending] = useState(false);
  const [retryUntil, setRetryUntil] = useState(0);
  const [retryIn, setRetryIn] = useState(0);
  const [errorSeq, setErrorSeq] = useState(0);

  useEffect(() => {
    if (!retryUntil) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((retryUntil - Date.now()) / 1000));
      setRetryIn(left);
      if (!left) {
        setRetryUntil(0);
        setMessage('');
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [retryUntil]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending || retryUntil > Date.now()) return;
    const body = { ...Object.fromEntries(new FormData(event.currentTarget)), ...extra };
    setPending(true);
    setMessage('');
    setTone('error');
    try {
      await apiClient.request(path, { method: 'POST', body });
      onDone();
    } catch (error) {
      const data = error instanceof ApiError ? (error.response as { message?: string } | undefined) : undefined;
      const text = data?.message ?? (error instanceof ApiError && error.message ? error.message : 'We could not reach the server. Try again.');
      const seconds = retrySeconds(error instanceof ApiError ? error.status : undefined, text);
      setTone(seconds ? 'warning' : 'error');
      setMessage(text);
      setErrorSeq((value) => value + 1);
      if (seconds) setRetryUntil(Date.now() + seconds * 1000);
    } finally {
      setPending(false);
    }
  };

  const retryLabel = retryIn ? `${Math.floor(retryIn / 60)}:${String(retryIn % 60).padStart(2, '0')}` : '';
  return { message, tone, pending, retryIn, retryLabel, errorSeq, submit };
}
