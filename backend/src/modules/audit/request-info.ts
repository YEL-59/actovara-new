import type { Request } from 'express';

export interface RequestInfo {
  ip: string;
  requestId: string;
}

export function requestInfo(req: Request & { id?: unknown }): RequestInfo {
  return { ip: req.ip ?? 'unknown', requestId: typeof req.id === 'string' ? req.id : 'unknown' };
}

/** For background jobs, which have no HTTP request. */
export const jobRequestInfo = (jobId: string): RequestInfo => ({ ip: 'internal', requestId: jobId });
