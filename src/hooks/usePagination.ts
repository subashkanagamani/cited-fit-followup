import { useState } from 'react';

export function usePagination<T>(rows: T[], resetKey = '', initialPageSize = 25) {
  const [state, setState] = useState({ page: 1, pageSize: initialPageSize, key: resetKey });
  const pageSize = state.pageSize;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = state.key === resetKey ? Math.min(state.page, pageCount) : 1;
  const setPage = (next: number) => setState({ page: Math.max(1, Math.min(next, pageCount)), pageSize, key: resetKey });
  const setPageSize = (next: number) => setState({ page: 1, pageSize: next, key: resetKey });
  return { page, pageSize, pageCount, total: rows.length, setPage, setPageSize, pageRows: rows.slice((page - 1) * pageSize, page * pageSize) };
}