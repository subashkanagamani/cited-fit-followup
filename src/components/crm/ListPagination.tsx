import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export function ListPagination({ page, pageSize, pageCount, total, setPage, setPageSize }: {
  page: number; pageSize: number; pageCount: number; total: number; setPage: (page: number) => void; setPageSize: (size: number) => void;
}) {
  if (!total) return null;
  return <nav aria-label="List pagination" className="flex flex-wrap items-center justify-between gap-3 border-t py-4">
    <span className="text-xs tabular-nums text-muted-foreground">{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}</span>
    <div className="flex flex-wrap items-center gap-2"><Select value={String(pageSize)} onValueChange={value => setPageSize(Number(value))}><SelectTrigger aria-label="Rows per page" className="h-8 w-20 text-xs"><SelectValue /></SelectTrigger><SelectContent>{[10, 25, 50, 100].map(size => <SelectItem key={size} value={String(size)}>{size}</SelectItem>)}</SelectContent></Select>
      <span className="px-1 text-xs tabular-nums text-muted-foreground">{page} / {pageCount}</span>
      <Button variant="outline" size="icon" className="size-8" aria-label="First page" title="First page" disabled={page === 1} onClick={() => setPage(1)}><ChevronsLeft /></Button>
      <Button variant="outline" size="icon" className="size-8" aria-label="Previous page" title="Previous page" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft /></Button>
      <Button variant="outline" size="icon" className="size-8" aria-label="Next page" title="Next page" disabled={page === pageCount} onClick={() => setPage(page + 1)}><ChevronRight /></Button>
      <Button variant="outline" size="icon" className="size-8" aria-label="Last page" title="Last page" disabled={page === pageCount} onClick={() => setPage(pageCount)}><ChevronsRight /></Button>
    </div>
  </nav>;
}