'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveContact } from '@/app/actions';
import { CONTACT_ROLES, ROLE_LABEL, SOURCES, SOURCE_LABEL } from '@/lib/members';

export type ContactDraft = {
  id: string;
  name: string;
  email: string;
  title: string;
  organization: string;
  source: string;
  sourceDetail: string;
  optIn: boolean;
  tags: string;
  notes: string;
};

/** Add a person (with their first role), or edit one. */
export function ContactForm({
  contact,
  orgs,
  showEmail,
}: {
  contact?: ContactDraft;
  orgs: string[];
  showEmail: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <>
      <button className={contact ? 'btn-ghost btn-sm' : 'btn-primary'} onClick={() => setOpen(true)}>
        {contact ? 'Edit details' : '+ Add person'}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy/45 p-4 py-10" role="dialog" aria-modal="true" aria-label={contact ? 'Edit person' : 'Add person'}>
          <div className="card my-auto w-full max-w-lg p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="display text-[22px] text-ink">{contact ? 'Edit person' : 'Add a person'}</h2>
              <button type="button" onClick={() => setOpen(false)} className="text-ink-faint hover:text-ink" aria-label="Close">✕</button>
            </div>
            <form
              className="space-y-3.5"
              action={(fd) =>
                start(async () => {
                  const res: any = await saveContact(fd);
                  if (res?.error) return setError(res.error);
                  setError(null);
                  setOpen(false);
                  if (!contact && res?.id) router.push(`/members/${res.id}`);
                  else router.refresh();
                })
              }
            >
              {contact && <input type="hidden" name="id" value={contact.id} />}
              <div>
                <label className="label" htmlFor="ct-name">Full name</label>
                <input id="ct-name" name="name" required defaultValue={contact?.name} className="input mt-1.5" autoFocus />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {showEmail && (
                  <div>
                    <label className="label" htmlFor="ct-email">Email</label>
                    <input id="ct-email" name="email" type="email" defaultValue={contact?.email} className="input mt-1.5" />
                  </div>
                )}
                <div>
                  <label className="label" htmlFor="ct-title">Job title</label>
                  <input id="ct-title" name="title" defaultValue={contact?.title} className="input mt-1.5" />
                </div>
                <div className="sm:col-span-2">
                  <label className="label" htmlFor="ct-org">Company or school</label>
                  <input id="ct-org" name="organization" list="ct-orgs" defaultValue={contact?.organization} className="input mt-1.5" />
                  <datalist id="ct-orgs">
                    {orgs.map((o) => (
                      <option key={o} value={o} />
                    ))}
                  </datalist>
                </div>
                {!contact && (
                  <>
                    <div>
                      <label className="label" htmlFor="ct-role">Connected as</label>
                      <select id="ct-role" name="role" className="input mt-1.5" defaultValue="attendee">
                        {CONTACT_ROLES.map((r) => (
                          <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="label" htmlFor="ct-since">Since</label>
                      <input id="ct-since" name="since" type="date" className="input mt-1.5" />
                    </div>
                  </>
                )}
                <div>
                  <label className="label" htmlFor="ct-source">How they found DISCOVER</label>
                  <select id="ct-source" name="source" className="input mt-1.5" defaultValue={contact?.source ?? 'other'}>
                    {SOURCES.map((s) => (
                      <option key={s} value={s}>{SOURCE_LABEL[s]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="ct-sd">Detail</label>
                  <input id="ct-sd" name="sourceDetail" defaultValue={contact?.sourceDetail} placeholder="Which event, post or person" className="input mt-1.5" />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="ct-tags">Tags</label>
                <input id="ct-tags" name="tags" defaultValue={contact?.tags} placeholder="mentoring, pharma, nyc" className="input mt-1.5" />
              </div>
              <div>
                <label className="label" htmlFor="ct-notes">Notes</label>
                <textarea id="ct-notes" name="notes" rows={2} defaultValue={contact?.notes} className="input mt-1.5" />
              </div>
              <label className="flex items-start gap-2.5 text-[13.5px] text-ink">
                <input type="checkbox" name="optIn" defaultChecked={contact?.optIn ?? false} className="mt-0.5 h-4 w-4 accent-brand" />
                <span>
                  Agreed to hear from DISCOVER
                  <span className="block text-[12px] text-ink-faint">Only tick this if they said yes — it puts them on outreach lists.</span>
                </span>
              </label>
              {error && <p className="text-[13px] font-medium text-brick">{error}</p>}
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
                <button className="btn-primary" disabled={pending}>{pending ? 'Saving…' : contact ? 'Save' : 'Add person'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
