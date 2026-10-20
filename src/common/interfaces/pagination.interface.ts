export interface PagePaginationOptions {
  page: number;
  limit: number;
}

export interface CursorPaginationOptions {
  limit: number;
  direction: 'forward' | 'backward';
  // A null cursor starts at the beginning (forward) or end (backward).
  cursor: string | null;
}

export type PaginationOptions =
  | (PagePaginationOptions & { mode: 'page' })
  | (CursorPaginationOptions & { mode: 'cursor' });

export interface PagePaginationMetadata extends PagePaginationOptions {
  mode: 'page';
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface CursorPaginationMetadata {
  mode: 'cursor';
  limit: number;
  startCursor: string | null;
  endCursor: string | null;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  // Null when an exact total was not calculated.
  total: number | null;
}

export type PaginationMetadata = PagePaginationMetadata | CursorPaginationMetadata;

export interface PaginationLinks {
  self: string;
  first: string | null;
  last: string | null;
  next: string | null;
  prev: string | null;
}

export interface PagePaginatedResult<T> extends PagePaginationMetadata {
  items: T[];
  links?: PaginationLinks;
}

export interface CursorPaginatedResult<T> extends CursorPaginationMetadata {
  items: T[];
  links?: PaginationLinks;
}

export type PaginatedResult<T> = PagePaginatedResult<T> | CursorPaginatedResult<T>;
