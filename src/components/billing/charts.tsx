/** One measure, one colour. The numbers are always there as a table too. */
type Point = { key: string; label: string; value: number; text: string };

function ceiling(max: number) {
  if (max <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 2.5, 5, 10].map((n) => n * step).find((n) => n >= max) ?? max;
}

export function Columns({ title, points, format }: { title: string; points: Point[]; format: (n: number) => string }) {
  const top = ceiling(Math.max(0, ...points.map((p) => p.value)));
  const every = Math.max(1, Math.ceil(points.length / 5));
  return (
    <section className="panel min-w-0 p-pad">
      <h2 className="mb-4">{title}</h2>
      {points.some((p) => p.value > 0) ? (
        <>
          <div aria-hidden className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-[0.8125rem] text-mute">
            <div className="num flex h-40 flex-col justify-between text-end leading-none">
              <span className="-translate-y-1/2">{format(top)}</span>
              <span>{format(top / 2)}</span>
              <span className="translate-y-1/2">0</span>
            </div>
            <div className="relative flex h-40 items-stretch gap-[2px] border-b border-edge before:absolute before:inset-x-0 before:top-0 before:border-t before:border-base-300 after:absolute after:inset-x-0 after:top-1/2 after:border-t after:border-base-300">
              {points.map((p, i) => (
                <div key={p.key} className="group relative z-1 flex min-w-0 flex-1 items-end justify-center">
                  <div
                    className="w-full max-w-6 rounded-t-[4px] bg-primary group-hover:opacity-80"
                    style={{ height: p.value > 0 ? `max(2px, ${(p.value / top) * 100}%)` : 0 }}
                  />
                  <span
                    className={`num pointer-events-none absolute bottom-full z-5 mb-1 hidden rounded-md bg-neutral px-2 py-1 whitespace-nowrap text-neutral-content group-hover:block ${i < points.length / 3 ? 'start-0' : i > (points.length * 2) / 3 ? 'end-0' : 'start-1/2 -translate-x-1/2'}`}
                  >
                    {p.label}: {p.text}
                  </span>
                </div>
              ))}
            </div>
            <span />
            <div className="mt-1.5 flex gap-[2px]">
              {points.map((p, i) => (
                <span key={p.key} className="relative h-4 min-w-0 flex-1">
                  {i % every === 0 ? <span className="absolute start-1/2 -translate-x-1/2 whitespace-nowrap">{p.label}</span> : null}
                </span>
              ))}
            </div>
          </div>
          <Numbers title={title} points={points} />
        </>
      ) : (
        <p className="text-mute">Nothing in these days.</p>
      )}
    </section>
  );
}

/** Names with a bar behind their number, longest first. */
export function Bars({ title, points, sub }: { title: string; points: (Point & { sub?: string })[]; sub?: string }) {
  const top = Math.max(1, ...points.map((p) => p.value));
  return (
    <section className="panel min-w-0 p-pad">
      <h2>{title}</h2>
      {sub ? <p className="text-sm text-mute">{sub}</p> : null}
      <ul className="mt-4 grid gap-4">
        {points.map((p) => (
          <li key={p.key}>
            <div className="flex justify-between gap-4">
              <span className="min-w-0 font-semibold break-words">{p.label}</span>
              <span className="num">{p.text}</span>
            </div>
            {/* A faint track under every bar, so a zero still reads as a row of the chart. */}
            <div className="mt-1.5 h-2 overflow-hidden rounded-[4px] bg-base-200" aria-hidden>
              <div className="h-full rounded-e-[4px] bg-primary" style={{ width: p.value > 0 ? `max(2px, ${(p.value / top) * 100}%)` : 0 }} />
            </div>
            {p.sub ? <p className="mt-1 text-sm text-mute">{p.sub}</p> : null}
          </li>
        ))}
      </ul>
      {points.length ? null : <p className="text-mute">Nobody yet.</p>}
    </section>
  );
}

function Numbers({ title, points }: { title: string; points: Point[] }) {
  return (
    <details className="mt-2">
      <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">
        Show numbers<span className="sr-only"> for {title}</span>
      </summary>
      <table className="num w-full text-sm">
        <caption className="sr-only">{title}</caption>
        <tbody className="rows">
          {points.map((p) => (
            <tr key={p.key}>
              <th scope="row" className="py-1.5 text-start font-normal text-mute">
                {p.label}
              </th>
              <td className="py-1.5 text-end">{p.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
