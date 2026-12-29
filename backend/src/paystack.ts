import { HTTPException } from 'hono/http-exception';
export async function paystack<T>(key: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`https://api.paystack.co${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const json = (await r.json().catch(() => null)) as { status?: boolean; data: T } | null;
  if (!r.ok || !json?.status) throw new HTTPException(502, { message: 'Paystack could not complete the request. Try again' });
  return json.data;
}
