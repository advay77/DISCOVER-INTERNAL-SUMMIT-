'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { updateEventDetails } from '@/app/actions';

type Details = {
  name: string;
  description: string;
  venue: string;
  guest: string;
  guestTitle: string;
  ownerId: string;
  workstreamId: string;
  date: string | null;
  time: string;
};
type Option = { id: string; name: string };

/** Everything about one event that its team can change. */
export function EventSettingsForm({
  eventId,
  status,
  meetingUrl,
  capacity,
  details,
  people,
  workstreams,
}: {
  eventId: string;
  status: string;
  meetingUrl: string | null;
  capacity: number | null;
  details: Details;
  people: Option[];
  workstreams: Option[];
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
      className="w-full space-y-3 border-t border-line pt-4"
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
      <div>
        <label className="label" htmlFor="ev-name">Name</label>
        <input id="ev-name" name="name" required defaultValue={details.name} className="input mt-1.5" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {details.date && (
          <>
            <div>
              <label className="label" htmlFor="ev-date">Date</label>
              <input id="ev-date" name="date" type="date" required defaultValue={details.date} className="input mt-1.5" />
            </div>
            <div>
              <label className="label" htmlFor="ev-time">Start time</label>
              <input id="ev-time" name="time" type="time" required defaultValue={details.time} className="input mt-1.5" />
            </div>
            <p className="-mt-1 text-[12px] text-ink-muted sm:col-span-2">Moving the date also moves the unfinished checklist steps.</p>
          </>
        )}
        <div>
          <label className="label" htmlFor="ev-owner">Owner</label>
          <select id="ev-owner" name="ownerId" defaultValue={details.ownerId} className="input mt-1.5">
            <option value="">Unassigned</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="ev-ws">Workstream</label>
          <select id="ev-ws" name="workstreamId" defaultValue={details.workstreamId} className="input mt-1.5">
            <option value="">None</option>
            {workstreams.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="ev-venue">Where</label>
          <input id="ev-venue" name="venue" defaultValue={details.venue} className="input mt-1.5" />
        </div>
        <div>
          <label className="label" htmlFor="ev-guest">Guest</label>
          <input id="ev-guest" name="guest" defaultValue={details.guest} className="input mt-1.5" />
        </div>
        <div>
          <label className="label" htmlFor="ev-gt">Their title</label>
          <input id="ev-gt" name="guestTitle" defaultValue={details.guestTitle} className="input mt-1.5" />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="ev-desc">What it is</label>
          <textarea id="ev-desc" name="description" rows={2} defaultValue={details.description} className="input mt-1.5" />
        </div>
      </div>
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
