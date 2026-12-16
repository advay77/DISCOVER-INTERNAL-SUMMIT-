'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveOrganization } from '@/app/actions';

export function OrgEditor({
  org,
}: {
  org: { id: string; name: string; kind: string; isMember: boolean; memberSince: string; notes: string };
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <>
      <button className="btn-ghost btn-sm" onClick={() => setOpen(true)} aria-label={`Edit ${org.name}`}>Edit</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy/45 p-4 py-10 text-left" role="dialog" aria-modal="true" aria-label={`Edit ${org.name}`}>
          <div className="card my-auto w-full max-w-md p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="display text-[20px] text-ink">{org.name}</h2>
              <button type="button" onClick={() => setOpen(false)} className="text-ink-faint hover:text-ink" aria-label="Close">✕</button>
            </div>
            <form
              className="space-y-3.5"
              action={(fd) =>
                start(async () => {
                  const res: any = await saveOrganization(fd);
                  if (res?.error) return setError(res.error);
                  setOpen(false);
                  router.refresh();
                })
              }
            >
              <input type="hidden" name="id" value={org.id} />
              <div>
                <label className="label" htmlFor="org-kind">Kind</label>
                <select id="org-kind" name="kind" defaultValue={org.kind} className="input mt-1.5">
                  <option value="company">Company</option>
                  <option value="university">University / school</option>
                  <option value="nonprofit">Non-profit</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <label className="flex items-center gap-2.5 text-[13.5px] text-ink">
                <input type="checkbox" name="isMember" defaultChecked={org.isMember} className="h-4 w-4 accent-brand" />
                Member organisation
              </label>
              <div>
                <label className="label" htmlFor="org-since">Member since</label>
                <input id="org-since" name="memberSince" type="date" defaultValue={org.memberSince} className="input mt-1.5" />
              </div>
              <div>
                <label className="label" htmlFor="org-notes">Notes</label>
                <textarea id="org-notes" name="notes" rows={2} defaultValue={org.notes} className="input mt-1.5" />
              </div>
              {error && <p className="text-[13px] font-medium text-brick">{error}</p>}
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
