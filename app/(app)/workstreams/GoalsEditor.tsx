'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveGoal, deleteGoal } from '@/app/actions';

type Goal = { id: string; title: string; description: string };

export function GoalsEditor({ goals }: { goals: Goal[] }) {
  const [open, setOpen] = useState(false);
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
    <>
      <button className="text-[13px] font-semibold text-brand hover:underline" onClick={() => setOpen(true)}>Edit goals</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy/45 p-4 py-10" role="dialog" aria-modal="true" aria-label="Edit goals">
          <div className="card my-auto w-full max-w-lg p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="display text-[22px] text-ink">DISCOVER’s goals</h2>
              <button type="button" onClick={() => setOpen(false)} className="text-ink-faint hover:text-ink" aria-label="Close">✕</button>
            </div>
            <div className="space-y-3">
              {goals.map((g) => (
                <form key={g.id} className="subcard space-y-2 p-3" action={(fd) => run(() => saveGoal(fd))}>
                  <input type="hidden" name="id" value={g.id} />
                  <input name="title" defaultValue={g.title} className="input" aria-label="Goal" required />
                  <input name="description" defaultValue={g.description} className="input" aria-label="Description" placeholder="One line on what success looks like" />
                  <div className="flex justify-between">
                    <button type="button" className="text-[12.5px] text-ink-faint hover:text-brick" onClick={() => confirm('Remove this goal?') && run(() => deleteGoal(g.id))}>Remove</button>
                    <button className="btn-ghost btn-sm" disabled={pending}>Save</button>
                  </div>
                </form>
              ))}
              <form className="space-y-2 rounded-tile border border-dashed border-line-strong p-3" action={(fd) => run(() => saveGoal(fd))}>
                <input name="title" className="input" placeholder="New goal, e.g. Grow the student pipeline" aria-label="New goal" required />
                <input name="description" className="input" placeholder="One line on what success looks like" aria-label="New goal description" />
                <div className="flex justify-end">
                  <button className="btn-primary btn-sm" disabled={pending}>Add goal</button>
                </div>
              </form>
            </div>
            {error && <p className="mt-2 text-[12.5px] font-medium text-brick">{error}</p>}
          </div>
        </div>
      )}
    </>
  );
}
