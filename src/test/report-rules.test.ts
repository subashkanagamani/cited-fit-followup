import {it,expect} from 'vitest';
import {reportMatches} from '@/lib/report-rules';
it('filters all records by campaign and inclusive dates',()=>{const r={id:'a',created_at:'2026-10-20T09:00:00Z'};expect(reportMatches(r,{campaign:'a',from:'2026-10-20',to:'2026-10-20'})).toBe(true);expect(reportMatches(r,{campaign:'b',from:'',to:''})).toBe(false);expect(reportMatches(r,{campaign:'all',from:'2026-10-21',to:''})).toBe(false);expect(reportMatches(r,{campaign:'all',from:'',to:'2026-10-19'})).toBe(false);});
