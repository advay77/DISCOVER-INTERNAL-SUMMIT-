import { requireUser, can } from '@/lib/authz';
import { currentEvent } from '@/lib/event';
import { WorkstreamCards } from '@/components/WorkstreamCards';
import { Greeting } from '@/components/Greeting';
import { dateRange, daysUntil } from '@/lib/format';

/**
 * The first page after sign-in: a greeting, then every workstream, who leads
 * it, who is in it and how far its tasks have got.
 */
export default async function Dashboard() {
  const user = await requireUser();
  const event = await currentEvent();
  const first = user.name.split(' ')[0];
  // First paint uses the summit's time zone; the browser switches to local time.
  const serverHour = Number(
    new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/New_York' }).format(new Date()),
  );
  const days = event ? daysUntil(event.startDate) : null;

  return (
    <div className="mx-auto max-w-[1440px] space-y-4">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 max-w-2xl">
          <Greeting first={first} serverHour={serverHour} />
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] leading-relaxed text-ink-muted">
            {event ? (
              <>
                <span className="font-medium text-ink">{event.name}</span>
                <span className="text-ink-faint">·</span>
                <span>{dateRange(event.startDate, event.endDate)}</span>
                {event.city && (<><span className="text-ink-faint">·</span><span>{event.city}</span></>)}
                {days !== null && days > 0 && (<><span className="text-ink-faint">·</span><span>{days} days to go</span></>)}
              </>
            ) : (
              <span>No active summit yet.</span>
            )}
          </p>
        </div>
      </div>
      <h2 className="display text-[20px] leading-tight text-ink">Workstreams</h2>
      {can(user, 'tasks:view') && <p className="-mt-2 text-[13px] text-ink-muted">Tap a workstream’s progress bar to open its tasks.</p>}
      <WorkstreamCards user={user} />
    </div>
  );
}
