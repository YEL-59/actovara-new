export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPage: number;
}

/** Return this from a controller to set a message or pagination. Plain values become `data`. */
export class ApiResult<T> {
  constructor(
    readonly data: T,
    readonly message = 'OK',
    readonly meta?: PageMeta,
  ) {}
}
