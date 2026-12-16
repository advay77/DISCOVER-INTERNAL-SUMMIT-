'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { updateEventDetails } from '@/app/actions';

/** Status, online meeting link and capacity for one event. */
export function EventSettingsForm({
  eventId,
  status,
  meetingUrl,
  capacity,
}: {
  eventId: string;
  status: string;
  meetingUrl: string | null;
  capacity: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  if (!open) {
    return (
      <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(true)}>
        Edit details
      </button>
    );
  }

  return (
    <form
      className="mt-4 space-y-3 border-t border-line pt-4"
      action={(fd) =>
        start(async () => {
          const res = await updateEventDetails(fd);
          if ((res as any)?.error) setError((res as any).error);
          else {
            setError(null);
            setOpen(false);
            router.refresh();
          }
        })
      }
    >
      <input type="hidden" name="eventId" value={eventId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="ev-status">Status</label>
          <select id="ev-status" name="status" defaultValue={status} className="input mt-1.5">
            <option value="planning">Planning</option>
            <option value="scheduled">Scheduled</option>
            <option value="complete">Complete</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="ev-cap">Capacity</label>
          <input id="ev-cap" name="capacity" type="number" min={1} defaultValue={capacity ?? ''} placeholder="No limit" className="input mt-1.5" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="ev-link">Online meeting link (optional)</label>
        <input
          id="ev-link"
          name="meetingUrl"
          type="url"
          defaultValue={meetingUrl ?? ''}
          placeholder="https://zoom.us/j/…"
          className="input mt-1.5"
        />
        <p className="mt-1 text-[11.5px] text-ink-faint">
          Paste the Zoom, Teams or Jitsi link. Zoom is not connected, so meetings are not created automatically.
        </p>
      </div>
      {error && <p className="text-[12.5px] font-medium text-brick">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button className="btn-primary btn-sm" disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}
