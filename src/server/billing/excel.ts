import 'server-only';
import writeExcelFile from 'write-excel-file/node';
import { REPORTS, type Report } from '@/lib/reports';
import { showRangeOfDays } from '@/lib/time';

type Value = { value: string | number; type?: StringConstructor | NumberConstructor; format?: string; fontWeight?: 'bold' } | null;

/** Text cells are stored as text, so a spreadsheet never runs them. */
export async function excelOf(r: Report, clinic: string): Promise<Buffer> {
  const bold = (value: string): Value => ({ value, type: String, fontWeight: 'bold' });
  const text = (value: string): Value => ({ value, type: String });
  const data: Value[][] = [
    [bold(`${clinic}: ${REPORTS[r.kind]}`)],
    [text(showRangeOfDays(r.from, r.to))],
    [],
    r.columns.map((c) => bold(c.as === 'money' ? `${c.label} (Rs)` : c.label)),
    ...r.rows.map((row) =>
      r.columns.map((c): Value => {
        const v = row[c.key] ?? null;
        if (v === null || v === '') return null;
        if (c.as === 'money') return { value: Number(v), type: Number, format: '#,##0.00' };
        if (c.as === 'number' || c.as === 'percent') return { value: Number(v), type: Number };
        return text(String(v));
      }),
    ),
    [],
    ...r.summary.map((s): Value[] => [bold(s.label), s.as === 'money' ? { value: Number(s.value), type: Number, format: '#,##0.00' } : text(s.value)]),
  ];
  return writeExcelFile(data, { columns: r.columns.map((c) => ({ width: c.as ? 14 : 22 })), sheet: REPORTS[r.kind].slice(0, 31) }).toBuffer();
}
