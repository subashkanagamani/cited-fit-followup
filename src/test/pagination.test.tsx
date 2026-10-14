import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { usePagination } from '@/hooks/usePagination';
describe('list pagination', () => {
 const rows=Array.from({length:63},(_,i)=>i+1);
 it('pages without dropping records',()=>{
  const {result}=renderHook(()=>usePagination(rows));
  expect(result.current.pageRows).toHaveLength(25);
  act(()=>result.current.setPage(3));
  expect(result.current.pageRows).toEqual(rows.slice(50));
  act(()=>result.current.setPage(10));expect(result.current.page).toBe(3);
 });
 it('resets filters and page size; clamps after deletion',()=>{
  const {result,rerender}=renderHook(({data,key})=>usePagination(data,key),{initialProps:{data:rows,key:'all'}});
  act(()=>result.current.setPage(3));rerender({data:rows,key:'filtered'});expect(result.current.page).toBe(1);
  act(()=>result.current.setPage(3));rerender({data:rows.slice(0,10),key:'filtered'});expect(result.current.page).toBe(1);
  act(()=>result.current.setPageSize(10));rerender({data:rows,key:'filtered'});expect(result.current.pageCount).toBe(7);expect(result.current.pageRows).toHaveLength(10);
 });
});
