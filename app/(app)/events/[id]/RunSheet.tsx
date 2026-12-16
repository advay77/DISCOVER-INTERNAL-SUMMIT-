'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import {
  toggleChecklistItem,
  addChecklistItem,
  deleteChecklistItem,
  addStandardChecklist,
  assignChecklistItem,
} from '@/app/actions';
import { Bar, Pill } from '@/components/ui';

export type ChecklistRow = {
  id: string;
  stage: string;
  label: string;
  done: boolean;
  dueDate: string | null;
  ownerId: string | null;
};

const STAGES: [string, string][] = [
  ['setup', 'Setup'],
  ['promotion', 'Promotion'],
  ['delivery', 'On the day'],
  ['followup', 'Follow-up'],
];

const short = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/**
 * The event's run-sheet: four stages from setup to follow-up, each step ticked
 * off as it is done. Late and unowned steps are what "needs attention" means.
 */
export function RunSheet({
  eventId,
  items,
  people,
  canEdit,
  meId,
}: {
  eventId: string;
  items: ChecklistRow[];
  people: { id: string; name: string }[];
  canEdit: boolean;
  meId: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const now = Date.now();

  const run = (fn: () => Promise<any>) =>
    start(async () => {
      const res = await fn();
      if (res?.error) setError(res.error);
      else {
        setError(null);
        router.refresh();
      }
    });

  const done = items.filter((i) => i.done).length;
  const late = items.filter((i) => !i.done && i.dueDate && +new Date(i.dueDate) < now).length;
  const unowned = items.filter((i) => !i.done && !i.ownerId).length;
  const name = (id: string | null) => people.find((p) => p.id === id)?.name ?? null;

  if (items.length === 0) {
    return (
      <div className="rounded-tile border border-dashed border-line-strong bg-panel/60 px-5 py-8 text-center">
        <p className="text-[14px] font-semibold text-ink">No checklist yet</p>
        <p className="mx-auto mt-1 max-w-sm text-[13px] text-ink-muted">
          Add the standard run-sheet — setup, promotion, the day itself and follow-up — with dates counted from the event.
        </p>
        {canEdit && (
          <button className="btn-primary mt-4" disabled={pending} onClick={() => run(() => addStandardChecklist(eventId))}>
            Add the standard checklist
          </button>
        )}
        {error && <p className="mt-2 text-[12.5px] font-medium text-brick">{error}</p>}
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={done === items.length ? 'ok' : 'brand'}>
          {done} of {items.length} done
        </Pill>
        {late > 0 && <Pill tone="bad">{late} late</Pill>}
        {unowned > 0 && <Pill tone="warn">{unowned} without an owner</Pill>}
        {late === 0 && unowned === 0 && done < items.length && <Pill tone="ok">On track</Pill>}
      </div>
      <div className="mt-3">
        <Bar value={items.length ? Math.round((done / items.length) * 100) : 0} />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {STAGES.map(([key, label]) => {
          const rows = items.filter((i) => i.stage === key);
          const stageDone = rows.filter((r) => r.done).length;
          return (
            <section key={key} className="rounded-tile bg-panel/70 p-3.5">
              <header className="mb-2 flex items-center justify-between">
                <h3 className="text-[13.5px] font-semibold text-ink">{label}</h3>
                <span
                  className={clsx(
                    'text-[12px] font-medium',
                    rows.length && stageDone === rows.length ? 'text-forest' : 'text-ink-faint',
                  )}
                >
                  {rows.length ? `${stageDone}/${rows.length}` : '—'}
                </span>
              </header>
              <ul className="space-y-1.5">
                {rows.map((r) => {
                  const isLate = !r.done && r.dueDate && +new Date(r.dueDate) < now;
                  const mayTick = canEdit || r.ownerId === meId;
                  return (
                    <li key={r.id} className="group flex items-start gap-2.5 rounded-xl bg-white px-3 py-2">
                      <input
                        type="checkbox"
                        checked={r.done}
                        disabled={!mayTick || pending}
                        onChange={() => run(() => toggleChecklistItem(r.id))}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-brand"
                        aria-label={`Mark “${r.label}” ${r.done ? 'not done' : 'done'}`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className={clsx('block text-[13px] leading-snug', r.done ? 'text-ink-faint line-through' : 'text-ink')}>
                          {r.label}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11.5px]">
                          {r.dueDate && (
                            <span className={clsx(isLate ? 'font-semibold text-brick' : 'text-ink-faint')}>
                              {isLate ? 'Late · ' : ''}
                              {short(r.dueDate)}
                            </span>
                          )}
                          {canEdit ? (
                            <select
                              aria-label="Owner"
                              value={r.ownerId ?? ''}
                              disabled={pending}
                              onChange={(e) => run(() => assignChecklistItem(r.id, e.target.value))}
                              className={clsx(
                                'max-w-[9.5rem] truncate rounded-md bg-transparent py-0 text-[11.5px] focus:outline-none',
                                r.ownerId ? 'text-ink-muted' : 'text-brass',
                              )}
                            >
                              <option value="">No owner</option>
                              {people.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className={r.ownerId ? 'text-ink-muted' : 'text-brass'}>{name(r.ownerId) ?? 'No owner'}</span>
                          )}
                        </span>
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          className="text-[12px] text-ink-faint opacity-60 hover:text-brick group-hover:opacity-100"
                          aria-label={`Remove “${r.label}”`}
                          onClick={() => run(() => deleteChecklistItem(r.id))}
                        >
                          ✕
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {canEdit &&
                (adding === key ? (
                  <form
                    className="mt-2 flex gap-2"
                    action={(fd) => {
                      run(() => addChecklistItem(fd));
                      setAdding(null);
                    }}
                  >
                    <input type="hidden" name="eventId" value={eventId} />
                    <input type="hidden" name="stage" value={key} />
                    <input name="label" className="input py-1.5 text-[13px]" placeholder="What needs doing" autoFocus required />
                    <button className="btn-primary btn-sm">Add</button>
                  </form>
                ) : (
                  <button
                    type="button"
                    className="mt-2 text-[12.5px] font-medium text-brand hover:underline"
                    onClick={() => setAdding(key)}
                  >
                    + Add a step
                  </button>
                ))}
            </section>
          );
        })}
      </div>
      {error && <p className="mt-2 text-[12.5px] font-medium text-brick">{error}</p>}
    </div>
  );
}
