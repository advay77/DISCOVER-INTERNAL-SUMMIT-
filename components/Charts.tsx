import clsx from 'clsx';

/**
 * The two chart shapes Reports uses, drawn in plain HTML so they cost phones
 * nothing. One hue throughout: every chart here shows a single measure, so
 * colour has no second job to do. Values are written on the marks.
 */

/** One column a year. Phones show the year as ’24 so the labels never touch. */
export function Columns({ title, points }: { title: string; points: { label: string; value: number }[] }) {
  const max = Math.max(1, ...points.map((p) => p.value));
  return (
    <figure>
      <figcaption className="text-[13.5px] font-semibold text-ink">{title}</figcaption>
      <ol className="mt-3 flex h-[132px] items-end gap-2 border-b border-line-strong">
        {points.map((p, i) => (
          <li key={p.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${p.label}: ${p.value}`}>
            <span className={clsx('mb-1 text-[12.5px]', i === points.length - 1 ? 'font-semibold text-ink' : 'text-ink-muted')}>
              <span className="sr-only">{p.label}: </span>{p.value}
            </span>
            <span className={clsx('w-full max-w-[24px] rounded-t bg-brand', i < points.length - 1 && 'opacity-60')} style={{ height: `${(p.value / max) * 100}px` }} />
          </li>
        ))}
      </ol>
      <div className="mt-1.5 flex gap-2" aria-hidden>
        {points.map((p) => <span key={p.label} className="min-w-0 flex-1 text-center text-[12px] text-ink-muted"><span className="hidden sm:inline">{p.label.slice(0, 2)}</span><span className="sm:hidden">’</span>{p.label.slice(2)}</span>)}
      </div>
    </figure>
  );
}

/** Ranked rows. With `of`, the pale track is the whole and the bar is the part. */
export function Rows({ rows, empty }: { rows: { label: React.ReactNode; key: string; value: number; of?: number; text?: string }[]; empty: string }) {
  if (rows.length === 0) return <p className="text-[13.5px] text-ink-muted">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.of ?? r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
            <span className="min-w-0 truncate text-ink">{r.label}</span>
            <span className="shrink-0 text-ink-muted">{r.text ?? <span className="font-semibold text-ink">{r.value}</span>}</span>
          </div>
          <div className="mt-1.5 h-2" aria-hidden>
            <div className="h-full rounded-r bg-brand/20" style={{ width: `${((r.of ?? r.value) / max) * 100}%` }}>
              <div className="h-full rounded-r bg-brand" style={{ width: `${r.of ? (r.value / r.of) * 100 : r.value ? 100 : 0}%` }} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
