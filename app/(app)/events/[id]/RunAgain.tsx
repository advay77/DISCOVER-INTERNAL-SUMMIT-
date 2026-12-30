'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { repeatEvent } from '@/app/actions';

/** Books the next one of a regular event, with the same team and checklist. */
export function RunAgain({ eventId }: { eventId: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!open) return <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(true)}>Run it again</button>;
  return (
    <form
      className="w-full rounded-tile bg-panel p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          const res: any = await repeatEvent(fd);
          if (res?.error) return setError(res.error);
          router.push(`/events/${res.id}`);
        });
      }}
    >
      <input type="hidden" name="eventId" value={eventId} />
      <label className="label" htmlFor="ra-date">Date of the next one</label>
      <div className="mt-1.5 flex flex-wrap gap-2">
        <input id="ra-date" name="date" type="date" required className="input w-auto flex-1" />
        <button className="btn-primary" disabled={pending}>{pending ? 'Creating…' : 'Create event'}</button>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      <p className="mt-2 text-[12.5px] text-ink-muted">Copies the name, team, place and checklist. The guest, meeting link and registrations start empty.</p>
      {error && <p role="alert" className="mt-2 text-[12.5px] font-medium text-brick">{error}</p>}
    </form>
  );
}
