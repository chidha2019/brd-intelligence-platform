const API_ORIGIN = import.meta.env.VITE_API_BASE_URL || window.location.origin;
const API_ROOT = `${API_ORIGIN}/api/v1`;

export const appConfig = {
  apiOrigin: API_ORIGIN,
  tenantId:
    import.meta.env.VITE_TENANT_ID || '11111111-1111-4111-8111-111111111111',
  environmentId:
    import.meta.env.VITE_ENVIRONMENT_ID || '22222222-2222-4222-8222-222222222222',
  actorId: import.meta.env.VITE_ACTOR_ID || 'local-governance-admin',
};

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function headers(): HeadersInit {
  const result: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Tenant-ID': appConfig.tenantId,
    'X-Actor-ID': localStorage.getItem('semantic_actor') || appConfig.actorId,
  };
  const token = localStorage.getItem('semantic_access_token');
  if (token) result.Authorization = `Bearer ${token}`;
  return result;
}

export function queryString(values: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : '';
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_ROOT}${path}`, {
      ...options,
      headers: { ...headers(), ...options.headers },
    });
  } catch {
    throw new ApiError('The semantic hub API is unavailable. Verify the Python service is running.', 0);
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    const detail = typeof payload.detail === 'string' ? payload.detail : payload.detail?.message;
    throw new ApiError(
      payload.message || detail || `Request failed with HTTP ${response.status}`,
      response.status,
      payload.error,
      payload.requestId,
    );
  }
  return (await response.json()) as T;
}

export function post<T>(path: string, body: unknown): Promise<T> {
  return api<T>(path, { method: 'POST', body: JSON.stringify(body) });
}

export function patch<T>(path: string, body: unknown): Promise<T> {
  return api<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
}
