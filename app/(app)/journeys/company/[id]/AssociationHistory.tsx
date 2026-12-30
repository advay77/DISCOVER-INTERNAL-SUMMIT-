'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { addOrgAssociation, deleteOrgAssociation, endOrgAssociation } from '@/app/actions';
import { ASSOCIATIONS, ASSOCIATION_LABEL } from '@/lib/members';

type Row = { id: string; kind: string; from: string; to: string | null; note: string | null; fixed: boolean };

/** A company's stretches as member, sponsor, partner or host. Newest first. */
export function AssociationHistory({ organizationId, rows, canEdit }: { organizationId: string; rows: Row[]; canEdit: boolean }) {
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<any>, after?: () => void) =>
    start(async () => {
      const res = await fn();
      if (res?.error) return setError(res.error);
      setError(null);
      after?.();
      router.refresh();
    });

  return (
    <div>
      {rows.length === 0 && <p className="text-[13.5px] text-ink-muted">No association recorded yet.</p>}
      <ol className="relative space-y-4 border-l border-line pl-5">
        {rows.map((r) => (
          <li key={r.id} className="relative">
            <span className={clsx('absolute -left-[26px] top-1 h-3 w-3 rounded-full border-2 border-white', r.to ? 'bg-line-strong' : 'bg-accent')} />
            <p className="text-[14px] font-semibold text-ink">
              {ASSOCIATION_LABEL[r.kind] ?? r.kind}
              <span className="ml-2 text-[12.5px] font-normal text-ink-muted">{r.from} to {r.to ?? 'now'}</span>
            </p>
            {r.note && <p className="mt-0.5 text-[12.5px] text-ink-muted">{r.note}</p>}
            {canEdit && !r.fixed && (
              <span className="flex gap-4 text-[12.5px]">
                <button type="button" disabled={pending} className="min-h-[32px] font-medium text-ink-muted hover:text-ink" onClick={() => run(() => endOrgAssociation(r.id))}>
                  {r.to ? 'Reopen' : 'Mark as ended'}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  className="min-h-[32px] font-medium text-ink-muted hover:text-brick"
                  onClick={() => confirm('Remove this entry from their history?') && run(() => deleteOrgAssociation(r.id))}
                >
                  Remove
                </button>
              </span>
            )}
          </li>
        ))}
      </ol>
      {canEdit && !adding && (
        <button type="button" className="btn-ghost btn-sm mt-5" onClick={() => setAdding(true)}>+ Add an association</button>
      )}
      {canEdit && adding && (
        <form
          className="mt-5 grid gap-3 rounded-tile bg-panel/70 p-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            run(() => addOrgAssociation(fd), () => setAdding(false));
          }}
        >
          <input type="hidden" name="organizationId" value={organizationId} />
          <div>
            <label className="label" htmlFor="ah-kind">Associated as</label>
            <select id="ah-kind" name="kind" className="input mt-1.5" defaultValue="sponsor">
              {ASSOCIATIONS.map((k) => <option key={k} value={k}>{ASSOCIATION_LABEL[k]}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ah-note">Note</label>
            <input id="ah-note" name="note" className="input mt-1.5" />
          </div>
          <div>
            <label className="label" htmlFor="ah-start">From</label>
            <input id="ah-start" name="startedAt" type="date" required className="input mt-1.5" />
          </div>
          <div>
            <label className="label" htmlFor="ah-end">Until (blank = still)</label>
            <input id="ah-end" name="endedAt" type="date" className="input mt-1.5" />
          </div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" className="btn-ghost btn-sm" onClick={() => setAdding(false)}>Cancel</button>
            <button className="btn-primary btn-sm" disabled={pending}>Add association</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-[12.5px] font-medium text-brick">{error}</p>}
    </div>
  );
}
