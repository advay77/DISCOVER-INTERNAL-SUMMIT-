import clsx from 'clsx';
import { SPAN_COLOR, monthYear, type Span } from '@/lib/stages';

/**
 * A journey drawn to scale. Every row on a screen shares one Axis, so a longer
 * line really does mean a longer time with DISCOVER. Roles held at the same time
 * sit on separate tracks; events are dots because they last a day, not a season.
 */
export type Axis = { start: number; end: number; years: { label: string; at: number }[] };

export function makeAxis(starts: (Date | null)[]): Axis {
  const end = Date.now();
  const known = starts.filter(Boolean).map((d) => d!.getTime());
  const firstYear = new Date(known.length ? Math.min(...known) : end).getUTCFullYear();
  const start = Date.UTC(firstYear, 0, 1);
  const lastYear = new Date(end).getUTCFullYear();
  // At most six labels, so they never collide on a phone.
  const step = Math.max(1, Math.ceil((lastYear - firstYear + 1) / 6));
  const years = [];
  for (let y = firstYear; y <= lastYear; y += step) {
    years.push({ label: String(y), at: ((Date.UTC(y, 0, 1) - start) / (end - start)) * 100 });
  }
  return { start, end, years };
}

/** Year labels, drawn once above the rows. */
export function AxisLabels({ axis }: { axis: Axis }) {
  return (
    <div className="relative h-4" aria-hidden>
      {axis.years.map((y) => (
        // A year that has only just begun has no room for its label.
        y.at < 94 && (
          <span key={y.label} className="absolute top-0 pl-1 text-[11.5px] font-medium leading-4 text-ink-muted" style={{ left: `${y.at}%` }}>
            {y.label}
          </span>
        )
      ))}
    </div>
  );
}

export function Lifeline({ spans, axis, labels }: { spans: Span[]; axis: Axis; labels: Record<string, string> }) {
  const pos = (t: number) => Math.min(100, Math.max(0, ((t - axis.start) / (axis.end - axis.start)) * 100));
  const moments = spans.filter((s) => s.role === 'attendee');
  const bars = spans.filter((s) => s.role !== 'attendee');

  // Put each bar on the first track that is free when it starts.
  const trackEnds: number[] = [];
  const placed = bars.map((s) => {
    const from = s.from.getTime();
    const to = s.to?.getTime() ?? axis.end;
    let track = trackEnds.findIndex((e) => e <= from);
    if (track < 0) track = trackEnds.push(0) - 1;
    trackEnds[track] = to;
    return { s, track, left: pos(from), right: pos(to) };
  });
  const tracks = Math.max(1, trackEnds.length);
  const say = (s: Span) => `${labels[s.role] ?? s.role}, ${monthYear(s.from)}${s.role === 'attendee' ? '' : ` to ${s.to ? monthYear(s.to) : 'now'}`}`;

  return (
    <div
      role="img"
      aria-label={spans.length ? spans.map(say).join('. ') : 'No dates recorded'}
      className="relative w-full"
      style={{ height: tracks * 11 + 5 }}
    >
      {axis.years.map((y) => (
        <span key={y.label} className="absolute inset-y-0 w-px bg-line" style={{ left: `${y.at}%` }} />
      ))}
      {placed.map(({ s, track, left, right }) => (
        <span
          key={s.id}
          title={say(s)}
          className={clsx('absolute h-2 min-w-[8px]', s.to ? 'rounded-full opacity-55' : 'rounded-l-full', SPAN_COLOR[s.role] ?? 'bg-ink-faint')}
          style={{ left: `min(${left}%, calc(100% - 8px))`, width: `${right - left}%`, top: track * 11 + 4 }}
        />
      ))}
      {moments.map((s) => (
        <span
          key={s.id}
          title={say(s)}
          className="absolute top-1 h-2 w-2 rounded-full border-2 border-ink-muted bg-white"
          style={{ left: `min(${pos(s.from.getTime())}%, calc(100% - 8px))` }}
        />
      ))}
    </div>
  );
}
