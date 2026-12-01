import { randomUUID } from 'node:crypto';

export type Outgoing = { to: string; sender: string; message: string };
export type Outcome =
  | { result: 'ACCEPTED'; id: string | null; cost: number | null }
  | { result: 'TEMPORARY' | 'PERMANENT' | 'UNCERTAIN'; id: string | null; code: string; detail: string };
export type Account = { vendor: 'SMSLENZ' | 'TEXTLK'; baseUrl: string; userId: string; apiKey: string; timeoutMs: number };

/** Practice sender. Never touches the network. Some endings act out a problem, for testing. */
export async function practiceSend(m: Outgoing): Promise<Outcome> {
  if (m.to.endsWith('0000')) return { result: 'PERMANENT', id: null, code: 'INVALID_NUMBER', detail: 'Practice: number refused' };
  if (m.to.endsWith('9999')) return { result: 'TEMPORARY', id: null, code: 'UNAVAILABLE', detail: 'Practice: service is down' };
  if (m.to.endsWith('8888')) return { result: 'UNCERTAIN', id: null, code: 'TIMEOUT', detail: 'Practice: no answer' };
  return { result: 'ACCEPTED', id: `practice-${randomUUID()}`, cost: 0 };
}

const hide = (text: string, secret: string) => (secret ? text.split(secret).join('[hidden]') : text).slice(0, 300);
const str = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : null);

/** Accepted means the company took the message, not that the phone received it. */
export async function liveSend(account: Account, m: Outgoing, fetcher: typeof fetch = fetch): Promise<Outcome> {
  if (!account.apiKey) return { result: 'PERMANENT', id: null, code: 'NO_ACCOUNT', detail: 'The SMS account is not set up' };
  const lenz = account.vendor === 'SMSLENZ';
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (!lenz) headers.Authorization = `Bearer ${account.apiKey}`;
  try {
    const res = await fetcher(`${account.baseUrl}${lenz ? '/api/send-sms' : '/api/v3/sms/send'}`, {
      method: 'POST',
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(account.timeoutMs),
      body: JSON.stringify(
        lenz
          ? { user_id: account.userId, api_key: account.apiKey, sender_id: m.sender, contact: m.to, message: m.message }
          : { recipient: m.to.replace(/^\+/, ''), sender_id: m.sender, type: 'plain', message: m.message },
      ),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const data = (body?.data ?? {}) as Record<string, unknown>;
    const detail = hide(str(body?.message) ?? `HTTP ${res.status}`, account.apiKey);
    if (!res.ok) {
      const busy = res.status >= 500 || res.status === 429;
      return { result: busy ? 'TEMPORARY' : 'PERMANENT', id: null, code: busy ? 'SERVICE_DOWN' : 'REFUSED', detail };
    }
    if (lenz ? body?.success !== true : body === null || body.status === 'error') return { result: 'PERMANENT', id: null, code: 'REFUSED', detail };
    const cost = Number(data.cost);
    return {
      result: 'ACCEPTED',
      id: str(lenz ? data.campaign_id : (data.uid ?? data.sms_id)),
      cost: data.cost !== undefined && Number.isFinite(cost) ? cost : null,
    };
  } catch (error) {
    // After a timeout the message may have gone out, so it must not be sent again automatically.
    const slow = error instanceof Error && error.name === 'TimeoutError';
    return { result: slow ? 'UNCERTAIN' : 'TEMPORARY', id: null, code: slow ? 'TIMEOUT' : 'NETWORK', detail: slow ? 'No answer in time' : 'Could not connect' };
  }
}

/** Asks for the account status. Sends no message. */
export async function checkAccount(account: Account, fetcher: typeof fetch = fetch): Promise<{ ok: boolean; message: string }> {
  const lenz = account.vendor === 'SMSLENZ';
  try {
    const res = await fetcher(`${account.baseUrl}${lenz ? '/api/account-status' : '/api/v3/balance'}`, {
      method: lenz ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(lenz ? {} : { Authorization: `Bearer ${account.apiKey}` }) },
      redirect: 'error',
      signal: AbortSignal.timeout(account.timeoutMs),
      body: lenz ? JSON.stringify({ user_id: account.userId, api_key: account.apiKey }) : undefined,
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const ok = res.ok && (lenz ? body?.success === true : body !== null && body.status !== 'error');
    return { ok, message: ok ? 'The account answered. It is ready to use.' : hide(str(body?.message) ?? `HTTP ${res.status}`, account.apiKey) };
  } catch (error) {
    return { ok: false, message: error instanceof Error && error.name === 'TimeoutError' ? 'No answer in time.' : 'Could not connect. Check the web address.' };
  }
}
