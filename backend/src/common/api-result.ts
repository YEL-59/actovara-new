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

export function paginate<T>(items: readonly T[], page = 1, limit = 25): { items: T[]; meta: PageMeta } {
  const total = items.length;
  const totalPage = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(Math.max(1, page), totalPage);
  return {
    items: items.slice((safePage - 1) * limit, safePage * limit),
    meta: { page: safePage, limit, total, totalPage },
  };
}
