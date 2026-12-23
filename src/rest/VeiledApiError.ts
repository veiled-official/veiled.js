export type VeiledApiErrorData = {
  status: number;
  code?: string;
  retryAfterMs?: number;
  details?: unknown;
};

export class VeiledApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly retryAfterMs: number | undefined;
  readonly details: unknown;

  constructor(message: string, data: VeiledApiErrorData, options?: ErrorOptions) {
    super(message, options);
    this.name = 'VeiledApiError';
    this.status = data.status;
    this.code = data.code;
    this.retryAfterMs = data.retryAfterMs;
    this.details = data.details;
  }
}
