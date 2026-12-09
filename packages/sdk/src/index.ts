import type { ApiResponse, HealthStatus } from '../../types/src/index';

export interface SicClientOptions {
  baseUrl: string;
  getAccessToken?: () => string | null | Promise<string | null>;
}

export class SicApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'SicApiError';
    this.code = code;
    this.status = status;
  }
}

export class SicClient {
  private readonly baseUrl: string;
  private readonly getAccessToken?: SicClientOptions['getAccessToken'];

  constructor(options: SicClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.getAccessToken = options.getAccessToken;
  }

  async health(): Promise<HealthStatus> {
    return this.request<HealthStatus>('/api/v1/health');
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');

    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const token = this.getAccessToken ? await this.getAccessToken() : null;
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });

    const payload = (await response.json()) as ApiResponse<T>;

    if (!payload.success) {
      throw new SicApiError(
        payload.error.code,
        payload.error.message,
        response.status,
      );
    }

    return payload.data;
  }
}
