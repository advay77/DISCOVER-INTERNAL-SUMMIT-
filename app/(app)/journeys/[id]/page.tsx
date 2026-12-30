import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requireCan, can, scopeFilter, restrictionFilter } from '@/lib/authz';
import { db } from '@/lib/db';
import { Avatar, Card, Empty, Pill } from '@/components/ui';
import { AxisLabels, Lifeline, makeAxis } from '@/components/Lifeline';
import { loadPeople } from '@/lib/journeys';
import { duration, monthYear, served, spell } from '@/lib/stages';
import { ROLE_LABEL, ROLE_TONE } from '@/lib/members';
import { longDate } from '@/lib/format';
import { RoleHistory } from '../../members/[id]/RoleHistory';
import { StartJourney } from '../StartJourney';

/** One person's journey: how their role changed, and what they did in it. */
export default async function JourneyPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireCan('journeys:view');
  const { id } = await params;
  const p = (await loadPeople(user)).find((x) => x.id === id || x.userId === id);
  if (!p) notFound();
  // Once a team member has a membership record, that is their one address.
  if (p.id !== id) redirect(`/journeys/${p.id}`);

  const canEdit = can(user, 'members:edit');
  const seesNotes = can(user, 'members:view');
  const now = new Date();
  const restriction = (restrictionFilter(user) ?? {}) as any;

  const [roles, tasks, run, attended] = await Promise.all([
    p.contactId
      ? db.contactRole.findMany({
          where: { contactId: p.contactId },
          orderBy: { startedAt: 'desc' },
          select: {
            id: true, role: true, startedAt: true, endedAt: true,
            // Notes are written for the people who keep the records.
            note: seesNotes,
            event: { select: { id: true, name: true } },
          },
        })
      : [],
    p.userId && can(user, 'tasks:view')
      ? db.task.findMany({
          where: { AND: [scopeFilter(user, 'tasks:view') as any, { ownerId: p.userId, status: 'done' }] },
          orderBy: [{ completedAt: 'desc' }, { updatedAt: 'desc' }],
          take: 8,
          select: { id: true, title: true, completedAt: true },
        })
      : [],
    p.userId
      ? db.event.findMany({
          where: { AND: [restriction, { OR: [{ hostId: p.userId }, { ownerId: p.userId }], endDate: { lt: now }, status: { not: 'cancelled' } }] },
          orderBy: { startDate: 'desc' },
          select: { id: true, name: true, startDate: true },
        })
      : [],
    p.contactId && can(user, 'attendees:view')
      ? db.attendee.findMany({
          where: { contactId: p.contactId, attended: true, eventId: { not: null } },
          orderBy: { event: { startDate: 'desc' } },
          select: { id: true, event: { select: { id: true, name: true, startDate: true } } },
        })
      : [],
  ]);

  const axis = makeAxis([p.since]);
  const events = [
    ...run.map((e) => ({ ...e, how: 'Ran it' })),
    ...attended.filter((a) => a.event && !run.some((e) => e.id === a.event!.id)).map((a) => ({ ...a.event!, how: 'Attended' })),
  ].sort((a, b) => b.startDate.getTime() - a.startDate.getTime());
  const nothing = !p.workstreams.length && !p.tasksDone && !events.length && !p.talks;

  return (
    <div className="mx-auto max-w-[1080px]">
      <Link prefetch={false} href="/journeys" className="mb-2 inline-flex min-h-[40px] items-center text-[13px] font-medium text-ink-muted hover:text-brand">Back to everyone</Link>

      <section className="card p-5 sm:p-7">
        <div className="flex flex-wrap items-start gap-x-5 gap-y-4">
          <Avatar name={p.name} accent={p.accent ?? undefined} size={64} />
          <div className="min-w-0 flex-1 basis-[220px]">
            <h1 className="display break-words text-[28px] leading-tight text-ink sm:text-[32px]">{p.name}</h1>
            <p className="mt-1 text-[14px] text-ink-muted">
              {p.title}
              {p.title && p.org && ', '}
              {p.orgId ? <Link prefetch={false} href={`/journeys/company/${p.orgId}`} className="hover:text-brand hover:underline">{p.org}</Link> : p.org}
              {!p.title && !p.org && 'No title or company yet'}
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {p.now.map((r) => <Pill key={r} tone={ROLE_TONE[r] ?? 'neutral'} dot={false}>{ROLE_LABEL[r] ?? r}</Pill>)}
              {p.now.length === 0 && <Pill dot={false}>No current role</Pill>}
            </div>
          </div>
          {p.since && (
            <div className="sm:text-right">
              <p className="display text-[26px] leading-tight text-ink">{p.stage === 'guest' ? monthYear(p.since) : duration(served(p.spans, now).ms)}</p>
              <p className="text-[13px] text-ink-muted">
                {p.stage === 'guest'
                  ? 'First came to an event'
                  : spell(p.spans, p.since, p.until, now)}
              </p>
            </div>
          )}
        </div>
        {p.since && (
          <div className="mt-7">
            <AxisLabels axis={axis} />
            <Lifeline spans={p.spans} axis={axis} labels={ROLE_LABEL} />
          </div>
        )}
      </section>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
        <Card title="Roles over time">
          {p.contactId ? (
            <RoleHistory
              contactId={p.contactId}
              canEdit={canEdit}
              roles={roles.map((r) => ({
                id: r.id,
                role: r.role,
                startedAt: r.startedAt.toISOString(),
                endedAt: r.endedAt?.toISOString() ?? null,
                note: (r as { note?: string | null }).note ?? null,
                event: r.event,
              }))}
            />
          ) : canEdit && p.userId ? (
            <StartJourney userId={p.userId} name={p.name} role={p.now[0] ?? 'volunteer'} />
          ) : (
            <p className="text-[13.5px] text-ink-muted">Their start date has not been recorded yet.</p>
          )}
          {p.contactId && can(user, 'members:view') && (
            <p className="mt-5 border-t border-line pt-4 text-[13px]">
              <Link prefetch={false} href={`/members/${p.contactId}`} className="font-medium text-brand hover:underline">Open their full record in Members</Link>
            </p>
          )}
        </Card>

        <Card title="What they have done">
          {nothing ? (
            <Empty title="Nothing recorded yet" hint="Finished tasks, workstreams, events and talks show here on their own." />
          ) : (
            <div className="space-y-6">
              {p.workstreams.length > 0 && (
                <div>
                  <h3 className="mb-2 text-[13px] font-semibold text-ink">Workstreams</h3>
                  <ul className="flex flex-wrap gap-2">
                    {p.workstreams.map((w) => (
                      <li key={w.id} className="inline-flex items-center gap-2 rounded-full bg-panel px-3 py-1.5 text-[13px] text-ink">
                        <span className="h-2 w-2 rounded-full" style={{ background: w.color }} />
                        {w.name}
                        {w.leads && <span className="font-semibold text-brand">Leads it</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {p.tasksDone > 0 && (
                <div>
                  <h3 className="mb-1 text-[13px] font-semibold text-ink">{p.tasksDone} {p.tasksDone === 1 ? 'task' : 'tasks'} done</h3>
                  <ul className="divide-y divide-line">
                    {tasks.map((t) => (
                      <li key={t.id}>
                        <Link prefetch={false} href={`/tasks/${t.id}`} className="flex items-baseline justify-between gap-3 py-2 text-[13.5px] text-ink hover:text-brand">
                          <span className="min-w-0">{t.title}</span>
                          {t.completedAt && <span className="shrink-0 text-[12px] text-ink-muted">{longDate(t.completedAt)}</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {p.tasksDone > tasks.length && <p className="mt-1 text-[12px] text-ink-muted">Showing the latest {tasks.length}.</p>}
                </div>
              )}
              {events.length > 0 && (
                <div>
                  <h3 className="mb-1 text-[13px] font-semibold text-ink">Events</h3>
                  <ul className="divide-y divide-line">
                    {events.map((e) => (
                      <li key={e.id}>
                        <Link prefetch={false} href={`/events/${e.id}`} className="flex items-baseline justify-between gap-3 py-2 text-[13.5px] text-ink hover:text-brand">
                          <span className="min-w-0">{e.name}</span>
                          <span className="shrink-0 text-[12px] text-ink-muted">{e.how}, {monthYear(e.startDate)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {p.talks > 0 && (
                <p className="text-[13.5px] text-ink">
                  <span className="font-semibold">{p.talks} {p.talks === 1 ? 'talk' : 'talks'}</span> given at DISCOVER.
                </p>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
