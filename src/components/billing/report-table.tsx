import { rupees } from '@/lib/money';
import type { Cell, Column, Report } from '@/lib/reports';
import { showDay } from '@/lib/time';

const right = (c: Column) => c.as === 'money' || c.as === 'number' || c.as === 'percent';
export function cell(c: Column, v: Cell): string {
  if (v === null || v === '') return '';
  if (c.as === 'money') return rupees(String(v)).replace('Rs ', '');
  if (c.as === 'percent') return `${v}%`;
  return c.as === 'day' ? showDay(String(v)) : String(v);
}

export function ReportTable({ r, most, plain }: { r: Report; most?: number; plain?: boolean }) {
  const rows = most ? r.rows.slice(0, most) : r.rows;
  const keys = rows.map((_, i) => i);
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a wide table must be scrollable with the keyboard
    <section aria-label="Report" tabIndex={0} className={plain ? 'overflow-x-auto print:overflow-visible' : 'panel overflow-x-auto'}>
      <table className={`num w-full border-collapse ${plain ? 'text-[0.7rem]' : 'text-sm'}`}>
        <thead>
          <tr className={plain ? 'border-b border-black' : 'border-b border-base-300'}>
            {r.columns.map((c, i) => (
              <th
                key={c.key}
                scope="col"
                className={`py-3 font-semibold ${plain ? 'px-1' : 'px-4 whitespace-nowrap'} ${right(c) ? 'text-end' : 'text-start'} ${i === 0 && !plain ? 'sticky start-0 bg-base-100' : ''}`}
              >
                {c.label}
                {c.as === 'money' ? ' (Rs)' : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={plain ? '' : 'rows'}>
          {keys.map((n) => (
            <tr key={n} className={plain ? 'border-b border-neutral-300 align-top' : 'border-b border-base-300 last:border-0'}>
              {r.columns.map((c, i) => (
                <td
                  key={c.key}
                  className={`${plain ? 'px-1 py-1' : 'px-4 py-2.5 whitespace-nowrap'} ${right(c) ? 'text-end' : ''} ${i === 0 && !plain ? 'sticky start-0 bg-base-100 font-semibold' : ''}`}
                >
                  {cell(c, rows[n]?.[c.key] ?? null)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
