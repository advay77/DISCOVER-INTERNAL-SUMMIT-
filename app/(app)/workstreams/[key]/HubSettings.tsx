'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { updateWorkstreamHub } from '@/app/actions';

/** The lead (or the board) sets the team's mission and which goals it serves. */
export function HubSettings({
  workstreamId,
  mission,
  goals,
  selected,
}: {
  workstreamId: string;
  mission: string;
  goals: { id: string; title: string }[];
  selected: string[];
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <>
      <button className="btn-ghost btn-sm" onClick={() => setOpen(true)}>Edit mission & goals</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy/45 p-4 py-10" role="dialog" aria-modal="true" aria-label="Mission and goals">
          <div className="card my-auto w-full max-w-lg p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="display text-[22px] text-ink">Mission & goals</h2>
              <button type="button" onClick={() => setOpen(false)} className="text-ink-faint hover:text-ink" aria-label="Close">✕</button>
            </div>
            <form
              className="space-y-4"
              action={(fd) =>
                start(async () => {
                  const res: any = await updateWorkstreamHub(fd);
                  if (res?.error) return setError(res.error);
                  setOpen(false);
                  router.refresh();
                })
              }
            >
              <input type="hidden" name="workstreamId" value={workstreamId} />
              <div>
                <label className="label" htmlFor="hub-mission">Mission</label>
                <textarea id="hub-mission" name="mission" rows={3} defaultValue={mission} className="input mt-1.5" placeholder="What this team exists to do, in one or two lines." />
              </div>
              <fieldset>
                <legend className="label">DISCOVER goals this team serves</legend>
                {goals.length === 0 ? (
                  <p className="mt-1.5 text-[12.5px] text-ink-faint">No goals yet — the board adds them on the Workstreams page.</p>
                ) : (
                  <div className="mt-1.5 space-y-1.5">
                    {goals.map((g) => (
                      <label key={g.id} className="flex items-center gap-2.5 text-[13.5px] text-ink">
                        <input type="checkbox" name="goalIds" value={g.id} defaultChecked={selected.includes(g.id)} className="h-4 w-4 accent-brand" />
                        {g.title}
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>
              {error && <p className="text-[12.5px] font-medium text-brick">{error}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
                <button className="btn-primary" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
