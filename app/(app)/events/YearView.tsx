import Link from 'next/link';
import clsx from 'clsx';
import { plural } from '@/lib/format';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

type Item = { id: string; name: string; startDate: Date; status: string; workstream: { color: string } | null };

/** The whole year on one card, so quiet months are as visible as busy ones. */
export function YearView({ year, years, events, href }: { year: number; years: number[]; events: Item[]; href: (y: number) => string }) {
  const now = new Date();
  const list = events.filter((e) => e.startDate.getFullYear() === year && e.status !== 'cancelled').sort((a, b) => +a.startDate - +b.startDate);
  return (
    <section className="card mb-5 p-4 sm:p-5" aria-label={`Events in ${year}`}>
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[16px] font-semibold text-ink">The year at a glance <span className="ml-1 text-[13px] font-normal text-ink-muted">{plural(list.length, 'event')} in {year}</span></h2>
        <div className="flex gap-1.5">
          {years.map((y) => (
            <Link
              prefetch={false}
              scroll={false}
              key={y}
              href={href(y)}
              aria-current={y === year ? 'true' : undefined}
              className={clsx('inline-flex min-h-[34px] items-center rounded-full px-3 text-[13px] font-medium', y === year ? 'bg-navy text-white' : 'bg-panel text-ink-muted hover:text-ink')}
            >
              {y}
            </Link>
          ))}
        </div>
      </header>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {MONTHS.map((m, i) => {
          const rows = list.filter((e) => e.startDate.getMonth() === i);
          const current = year === now.getFullYear() && i === now.getMonth();
          return (
            <li key={m} className={clsx('min-h-[84px] rounded-xl p-2.5', rows.length ? 'bg-panel' : 'border border-dashed border-line', current && 'ring-2 ring-accent')}>
              <p className={clsx('text-[12.5px] font-semibold', rows.length || current ? 'text-ink' : 'text-ink-muted')}>{m}</p>
              <ul className="mt-1">
                {rows.map((e) => (
                  <li key={e.id}>
                    <Link prefetch={false} href={`/events/${e.id}`} className="flex gap-1.5 py-1 text-[12.5px] leading-snug text-ink hover:text-brand">
                      <span className="mt-[5px] h-2 w-2 shrink-0 rounded-full" style={{ background: e.workstream?.color ?? '#8891A0' }} />
                      <span className="min-w-0"><span className="font-semibold">{e.startDate.getDate()}</span> <span className="line-clamp-2 break-words">{e.name}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
