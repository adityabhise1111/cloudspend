import { useAuth } from '@clerk/react';
import axios, { AxiosError } from 'axios';
import { useCallback, useMemo } from 'react';
import type { ApiErrorResponse } from '../types/api';

const rawBase =
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  'http://localhost:5000';

const trimmedBase = rawBase.replace(/\/+$/, '');
export const API_BASE_URL = trimmedBase.endsWith('/api/v1')
  ? trimmedBase
  : `${trimmedBase}/api/v1`;

export function extractApiErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const axiosErr = err as AxiosError<ApiErrorResponse>;
    const apiMsg = axiosErr.response?.data?.error?.message;
    if (apiMsg) return apiMsg;
    if (axiosErr.message) return axiosErr.message;
  }
  if (err instanceof Error) return err.message;
  return 'An unexpected error occurred';
}

export function useApiClient() {
  const { getToken } = useAuth();

  const client = useMemo(() => {
    const instance = axios.create({
      baseURL: API_BASE_URL,
      timeout: 30000,
    });
    return instance;
  }, []);

  const authHeaders = useCallback(async () => {
    const token = await getToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [getToken]);

  const get = useCallback(
    async <T>(url: string, params?: Record<string, unknown>): Promise<T> => {
      const headers = await authHeaders();
      const res = await client.get<{ data: T }>(url, { headers, params });
      return res.data.data;
    },
    [authHeaders, client]
  );

  const getWithMeta = useCallback(
    async <T, M = Record<string, unknown>>(
      url: string,
      params?: Record<string, unknown>
    ): Promise<{ data: T; meta: M }> => {
      const headers = await authHeaders();
      const res = await client.get<{ data: T; meta: M }>(url, { headers, params });
      return res.data;
    },
    [authHeaders, client]
  );

  const post = useCallback(
    async <T>(url: string, body?: unknown): Promise<T> => {
      const headers = await authHeaders();
      const res = await client.post<{ data: T }>(url, body, { headers });
      return res.data.data;
    },
    [authHeaders, client]
  );

  const postForm = useCallback(
    async <T>(
      url: string,
      formData: FormData,
      onProgress?: (pct: number) => void
    ): Promise<T> => {
      const headers = await authHeaders();
      const res = await client.post<{ data: T }>(url, formData, {
        headers: {
          ...headers,
          'Content-Type': 'multipart/form-data',
        },
        onUploadProgress: (evt) => {
          if (onProgress && evt.total) {
            onProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        },
      });
      return res.data.data;
    },
    [authHeaders, client]
  );

  const del = useCallback(
    async <T>(url: string): Promise<T> => {
      const headers = await authHeaders();
      const res = await client.delete<{ data: T }>(url, { headers });
      return res.data.data;
    },
    [authHeaders, client]
  );

  return { get, getWithMeta, post, postForm, del };
}
