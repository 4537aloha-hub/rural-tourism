const TOKEN_KEY = 'rural-admin-token';
let identityRevision = 0;
export const tokenStorage = {
  get: () => sessionStorage.getItem(TOKEN_KEY),
  set: (token: string) => {
    identityRevision++;
    sessionStorage.setItem(TOKEN_KEY, token);
  },
  clear: () => {
    identityRevision++;
    sessionStorage.removeItem(TOKEN_KEY);
  },
};
export class SessionChangedError extends Error {
  constructor() {
    super('登录身份已变化，请在当前账号下重新操作');
    this.name = 'SessionChangedError';
  }
}
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const base = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:3000/api').replace(/\/$/, '');
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const token = tokenStorage.get();
  const revision = identityRevision;
  const current = () => revision === identityRevision && token === tokenStorage.get();
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    if (!current()) throw new SessionChangedError();
    throw new ApiError(0, '暂时无法连接 API，请确认后端已启动并检查网络');
  }
  const result = (await response.json().catch(() => null)) as {
    code: number;
    message: string;
    data: T;
  } | null;
  // JSON响应体也可能迟到；检查身份后才允许401清理和返回任何私有数据。
  if (!current()) throw new SessionChangedError();
  if (response.status === 401 && path !== '/admin/auth/login') {
    tokenStorage.clear();
    window.dispatchEvent(new Event('admin-session-expired'));
  }
  if (!response.ok || !result || result.code !== 0)
    throw new ApiError(response.status, result?.message || '服务响应异常，请稍后重试');
  return result.data;
}
export const management = <T>(path: string, method = 'GET', body?: unknown) =>
  api<T>(`/admin/management${path}`, method, body);
export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : '操作失败，请稍后重试';
export const queryString = (values: Record<string, string | number>) =>
  new URLSearchParams(Object.entries(values).map(([k, v]) => [k, String(v)])).toString();
