/** Thrown for any non-2xx answer. `fields` holds per-field messages for a 400. */
export class ApiError extends Error {
  readonly status: number;
  readonly fields: Record<string, string>;

  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

/** How long to wait before the one automatic retry of a read that failed on the server's side. */
const RETRY_AFTER_MS = 700;

/**
 * Calls the API through this app's /api proxy. Mutations always send JSON: the API
 * refuses anything else, which is what keeps forms on other sites from posting here.
 * A read (GET) that fails with a server error or a dropped connection is tried once more,
 * so a server that is restarting or compiling doesn't put an error in front of anyone.
 */
export async function api<T>(path: string, init: { method?: Method; body?: unknown } = {}): Promise<T> {
  const method = init.method ?? (init.body === undefined ? 'GET' : 'POST');
  try {
    return await once<T>(path, method, init.body);
  } catch (e) {
    if (method !== 'GET' || !shouldRetry(e)) throw e;
    await new Promise((r) => setTimeout(r, RETRY_AFTER_MS));
    return once<T>(path, method, init.body);
  }
}

async function once<T>(path: string, method: Method, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: method === 'GET' ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, "We couldn't reach the server. Check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const data = text ? safeJson(text) : undefined;
  if (!res.ok) throw toApiError(res.status, data, res.headers.get('retry-after'));
  return data as T;
}

/** A dropped connection or a server error (not a "no" from the server) is worth one more try. */
export function shouldRetry(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 0 || e.status >= 500);
}

export function toApiError(status: number, data: unknown, retryAfter?: string | null): ApiError {
  const d = (data ?? {}) as { message?: unknown; fields?: Record<string, string> };
  let message = Array.isArray(d.message) ? d.message.join(' ') : typeof d.message === 'string' ? d.message : '';
  // Server errors and framework class names ("ThrottlerException: ...") are never shown as they are.
  if (status >= 500 || /exception|^internal server error$|^too many requests$/i.test(message)) message = '';
  if (!message) message = defaultMessage(status, retryAfter);
  return new ApiError(status, message, d.fields ?? {});
}

export function defaultMessage(status: number, retryAfter?: string | null): string {
  if (status === 401) return 'Please sign in again.';
  if (status === 403) return "You don't have permission to do that.";
  if (status === 404) return "We couldn't find that.";
  if (status === 429) {
    const s = Number(retryAfter);
    return s > 0 ? `Too many tries. Try again in ${s} second${s === 1 ? '' : 's'}.` : 'Too many tries. Wait a minute and try again.';
  }
  if (status >= 500) return 'Something went wrong on our side. Try again in a moment.';
  return "That didn't work. Check the form and try again.";
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // An HTML error page or plain text from a proxy: don't show it.
    return {};
  }
}
