'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { addContactRole, endContactRole, deleteContactRole } from '@/app/actions';
import { CONTACT_ROLES, ROLE_LABEL } from '@/lib/members';
import { Pill } from '@/components/ui';

type Row = {
  id: string;
  role: string;
  startedAt: string;
  endedAt: string | null;
  note: string | null;
  event: { id: string; name: string } | null;
};

const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

/** A newest-first timeline of someone's roles, with add / end / remove. */
export function RoleHistory({ contactId, roles, canEdit }: { contactId: string; roles: Row[]; canEdit: boolean }) {
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const run = (fn: () => Promise<any>) =>
    start(async () => {
      const res = await fn();
      if (res?.error) setError(res.error);
      else {
        setError(null);
        router.refresh();
      }
    });

  return (
    <div>
      {roles.length === 0 && <p className="text-[13px] text-ink-faint">No history yet.</p>}
      <ol className="relative space-y-4 border-l border-line pl-5">
        {roles.map((r) => (
          <li key={r.id} className="relative">
            <span
              className={clsx(
                'absolute -left-[26px] top-1 h-3 w-3 rounded-full border-2 border-white',
                r.endedAt ? 'bg-line-strong' : 'bg-accent',
              )}
            />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-semibold text-ink">{ROLE_LABEL[r.role] ?? r.role}</span>
              {!r.endedAt && <Pill tone="ok">Current</Pill>}
              <span className="text-[12.5px] text-ink-muted">
                {fmt(r.startedAt)} – {r.endedAt ? fmt(r.endedAt) : 'now'}
              </span>
            </div>
            {r.event && (
              <Link prefetch={false} href={`/events/${r.event.id}`} className="text-[12.5px] text-brand hover:underline">
                {r.event.name}
              </Link>
            )}
            {r.note && <p className="mt-0.5 text-[12.5px] text-ink-muted">{r.note}</p>}
            {canEdit && (
              <span className="mt-1 flex gap-3 text-[12px]">
                <button type="button" disabled={pending} className="font-medium text-ink-muted hover:text-ink" onClick={() => run(() => endContactRole(r.id))}>
                  {r.endedAt ? 'Reopen' : 'Mark as ended'}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  className="font-medium text-ink-faint hover:text-brick"
                  onClick={() => confirm('Remove this entry from their history?') && run(() => deleteContactRole(r.id))}
                >
                  Remove
                </button>
              </span>
            )}
          </li>
        ))}
      </ol>

      {canEdit &&
        (adding ? (
          <form
            className="mt-5 grid gap-3 rounded-tile bg-panel/70 p-4 sm:grid-cols-2"
            action={(fd) => {
              run(() => addContactRole(fd));
              setAdding(false);
            }}
          >
            <input type="hidden" name="contactId" value={contactId} />
            <div>
              <label className="label" htmlFor="rh-role">Role</label>
              <select id="rh-role" name="role" className="input mt-1.5" defaultValue="volunteer">
                {CONTACT_ROLES.map((r) => (
                  <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="rh-note">Note</label>
              <input id="rh-note" name="note" className="input mt-1.5" placeholder="e.g. joined Academic Engagement" />
            </div>
            <div>
              <label className="label" htmlFor="rh-start">From</label>
              <input id="rh-start" name="startedAt" type="date" className="input mt-1.5" />
            </div>
            <div>
              <label className="label" htmlFor="rh-end">Until (blank = still)</label>
              <input id="rh-end" name="endedAt" type="date" className="input mt-1.5" />
            </div>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <button type="button" className="btn-ghost btn-sm" onClick={() => setAdding(false)}>Cancel</button>
              <button className="btn-primary btn-sm" disabled={pending}>Add to history</button>
            </div>
          </form>
        ) : (
          <button type="button" className="btn-ghost btn-sm mt-5" onClick={() => setAdding(true)}>
            + Add a role
          </button>
        ))}
      {error && <p className="mt-2 text-[12.5px] font-medium text-brick">{error}</p>}
    </div>
  );
}
