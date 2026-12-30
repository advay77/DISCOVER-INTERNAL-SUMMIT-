import Link from 'next/link';
import clsx from 'clsx';
import { STAGES, STAGE_LABEL } from '@/lib/checklist';
import { longDate, plural, shortDate } from '@/lib/format';

type Step = { id: string; stage: string; label: string; done: boolean; dueDate: Date | null; ownerId: string | null };
type Task = { id: string; title: string; status: string; dueDate: Date | null; owner: { name: string } | null };

/**
 * The event in one look: how far each stage has got, how many people are
 * coming, and the short list of things someone has to act on now.
 */
export function Overview({ steps, tasks, registered, attended, target, past, people }: {
  steps: Step[];
  tasks: Task[] | null;
  registered: number | null;
  attended: number;
  target: number | null;
  past: boolean;
  people: { id: string; name: string }[];
}) {
  const now = new Date();
  const soon = new Date(now.getTime() + 7 * 86_400_000);
  const cells = [
    ...STAGES.map((s) => {
      const rows = steps.filter((x) => x.stage === s);
      return { label: STAGE_LABEL[s], href: '#checklist', value: rows.filter((r) => r.done).length, of: rows.length, late: rows.filter((r) => !r.done && r.dueDate && r.dueDate < now).length };
    }),
    ...(tasks
      ? [{ label: 'Tasks', href: '#tasks', value: tasks.filter((t) => t.status === 'done').length, of: tasks.length, late: tasks.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < now).length }]
      : []),
  ];
  const act = [
    ...steps.filter((s) => !s.done && s.dueDate && s.dueDate < soon).map((s) => ({ id: s.id, title: s.label, due: s.dueDate!, who: people.find((p) => p.id === s.ownerId)?.name, href: '#checklist' })),
    ...(tasks ?? []).filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < soon).map((t) => ({ id: t.id, title: t.title, due: t.dueDate!, who: t.owner?.name, href: `/tasks/${t.id}` })),
  ].sort((a, b) => +a.due - +b.due);

  return (
    <section className="card mt-5 overflow-hidden" aria-label="Where this event stands">
      <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-3 lg:grid-cols-6">
        {cells.map((c) => (
          <a key={c.label} href={c.href} className="bg-white p-4 hover:bg-panel">
            <span className="block text-[13px] font-medium text-ink-muted">{c.label}</span>
            <span className="mt-1.5 flex h-6 items-baseline gap-1.5 text-[14px] text-ink-muted">
              {c.of ? <><span className="display text-[24px] leading-none text-ink">{c.value}</span>of {c.of}</> : 'None yet'}
            </span>
            <span className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-paper" aria-hidden>
              <span className={clsx('block h-full rounded-full', c.of && c.value === c.of ? 'bg-forest' : 'bg-brand')} style={{ width: `${c.of ? (c.value / c.of) * 100 : 0}%` }} />
            </span>
            <span className={clsx('mt-1.5 block text-[12px]', c.late ? 'font-semibold text-brick' : 'text-ink-muted')}>
              {c.late ? `${c.late} late` : c.of ? (c.value === c.of ? 'All done' : 'On track') : 'Nothing added'}
            </span>
          </a>
        ))}
        {registered !== null && (
          <a href="#registrations" className={clsx('bg-white p-4 hover:bg-panel', cells.length === 4 && 'lg:col-span-2')}>
            <span className="block text-[13px] font-medium text-ink-muted">Registrations</span>
            <span className="mt-1.5 flex h-6 items-baseline gap-1.5 text-[14px] text-ink-muted">
              <span className="display text-[24px] leading-none text-ink">{registered}</span>{target ? `of ${target}` : null}
            </span>
            <span className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-paper" aria-hidden>
              <span className="block h-full rounded-full bg-brand" style={{ width: `${past ? (registered ? (attended / registered) * 100 : 0) : target ? Math.min(100, (registered / target) * 100) : 0}%` }} />
            </span>
            <span className="mt-1.5 block text-[12px] text-ink-muted">{past ? `${attended} attended` : target ? `${Math.max(0, target - registered)} places to fill` : 'No limit set'}</span>
          </a>
        )}
      </div>
      <div className="border-t border-line p-4 sm:px-5">
        <h2 className="text-[14.5px] font-semibold text-ink">{act.length ? `Needs action, ${act.length}` : 'Nothing is late or due this week'}</h2>
        {act.length > 0 && (
          <ul className="mt-1 divide-y divide-line">
            {act.slice(0, 6).map((a) => (
              <li key={a.id}>
                <Link prefetch={false} href={a.href} className="flex min-h-[42px] flex-wrap items-center gap-x-4 gap-y-0.5 py-2 text-[13.5px] text-ink hover:text-brand">
                  <span className="min-w-[12rem] flex-1">{a.title}</span>
                  <span className={clsx('text-[12.5px]', a.who ? 'text-ink-muted' : 'font-medium text-brass')}>{a.who ?? 'No owner'}</span>
                  <span className={clsx('text-[12.5px]', a.due < now ? 'font-semibold text-brick' : 'text-ink-muted')}>{a.due < now ? 'Late, was due' : 'Due'} {a.due.getFullYear() === now.getFullYear() ? shortDate(a.due) : longDate(a.due)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {act.length > 6 && <p className="mt-1 text-[12.5px] text-ink-muted">{plural(act.length - 6, 'more item')} in the checklist and tasks below.</p>}
      </div>
    </section>
  );
}
