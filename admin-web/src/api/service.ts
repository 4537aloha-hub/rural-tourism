import { api as rawApi, management as rawManagement, errorMessage, queryString } from './client';
import { handlePreviewRequest, previewSession } from './previewData';

export { errorMessage, queryString };

export async function adminApi<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (previewSession.isEnabled()) {
    return handlePreviewRequest<T>(path, method, body);
  }
  return rawApi<T>(path, method, body);
}

export async function adminManagement<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (previewSession.isEnabled()) {
    return handlePreviewRequest<T>(`/admin/management${path}`, method, body);
  }
  return rawManagement<T>(path, method, body);
}
