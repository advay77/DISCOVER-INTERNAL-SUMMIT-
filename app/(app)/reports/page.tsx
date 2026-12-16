import Link from 'next/link';
import clsx from 'clsx';
import { requireCan, can, restrictionFilter } from '@/lib/authz';
import { db } from '@/lib/db';
import { PageHeader, Card, StatTile, Empty, Bar, Pill } from '@/components/ui';
import { IconAttendees, IconCheck, IconMembers, IconSponsor } from '@/components/icons';
import { attendanceByEvent, outreachList, sourceBreakdown } from '@/lib/reports';
import { SOURCE_LABEL } from '@/lib/members';
import { KIND_LABEL } from '@/lib/eventKinds';
import { longDate, shortDate, pct } from '@/lib/format';
import { CopyButton } from './CopyButton';

/**
 * Figures without the spreadsheet: attendance for a Board update, the
 * outreach list of opted-in past attendees, and which outreach brought new
 * members in.
 */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const user = await requireCan('reports:view');
  const sp = await searchParams;
  const thisYear = new Date().getFullYear();
  const year = Number(sp.year) >= 2015 && Number(sp.year) <= thisYear + 1 ? Number(sp.year) : thisYear;

  const [events, outreach, sources, years] = await Promise.all([
    attendanceByEvent(year, restrictionFilter(user)),
    outreachList(),
    sourceBreakdown(year),
    db.event.findMany({ select: { cycle: true }, distinct: ['cycle'], orderBy: { cycle: 'desc' } }),
  ]);
  const yearOptions = Array.from(new Set([thisYear, ...years.map((y) => y.cycle)])).sort((a, b) => b - a);

  const t = events.reduce(
    (acc, e) => ({
      registered: acc.registered + e.registered,
      attended: acc.attended + e.attended,
      optedIn: acc.optedIn + e.optedIn,
    }),
    { registered: 0, attended: 0, optedIn: 0 },
  );
  const held = events.filter((e) => e.startDate < new Date()).length;
  const newMembers = sources.members.reduce((n, s) => n + s.n, 0);

  // A paragraph the President can paste straight into a Board update.
  const summary =
    `In ${year} DISCOVER ran ${held} event${held === 1 ? '' : 's'}` +
    (events.length > held ? ` (with ${events.length - held} more scheduled)` : '') +
    `, with ${t.registered} registrations and ${t.attended} people attending on the day` +
    (t.registered ? ` (${pct(t.attended, t.registered)}% turnout)` : '') +
    `. ${t.optedIn} registrants opted in to hear from us` +
    (newMembers ? `, and ${newMembers} new member${newMembers === 1 ? '' : 's'} joined` : '') +
    (sources.members[0] ? ` — most through ${SOURCE_LABEL[sources.members[0].source]?.toLowerCase() ?? sources.members[0].source}.` : '.');

  const showEmail = can(user, 'members:contact');
  const canExportMembers = can(user, 'members:export');
  const canExportAttendance = can(user, 'attendees:export');

  const Breakdown = ({ rows, empty }: { rows: { source: string; n: number }[]; empty: string }) => {
    const max = Math.max(1, ...rows.map((r) => r.n));
    return rows.length === 0 ? (
      <p className="text-[13px] text-ink-faint">{empty}</p>
    ) : (
      <ul className="space-y-2.5">
        {rows.map((r) => (
          <li key={r.source}>
            <div className="flex items-baseline justify-between text-[13px]">
              <span className="text-ink">{r.source === 'unknown' ? 'Not recorded' : SOURCE_LABEL[r.source] ?? r.source}</span>
              <span className="font-semibold tabular-nums text-ink">{r.n}</span>
            </div>
            <div className="mt-1">
              <Bar value={(r.n / max) * 100} tone={r.source === 'unknown' ? '#B8BCC8' : '#1270BA'} />
            </div>
          </li>
        ))}
      </ul>
    );
  };

  return (
    <div className="mx-auto max-w-[1440px]">
      <PageHeader
        title="Reports"
        subtitle="Figures pulled straight from events, registrations and the membership database — for Board updates and membership outreach."
      />

      <div className="chip-row mb-5 flex gap-2">
        {yearOptions.map((y) => (
          <Link
            prefetch={false}
            key={y}
            href={`/reports?year=${y}`}
            className={clsx(
              'rounded-full px-3.5 py-1.5 text-[13px] font-medium',
              y === year ? 'bg-navy font-semibold text-white' : 'bg-white text-ink-muted shadow-card hover:text-ink',
            )}
          >
            {y}
          </Link>
        ))}
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile value={t.registered} label={`Registrations in ${year}`} tone="navy" icon={<IconAttendees size={17} />} />
        <StatTile value={t.attended} label="Attended" tone="ok" icon={<IconCheck size={17} />} hint={t.registered ? `${pct(t.attended, t.registered)}% turnout` : undefined} />
        <StatTile value={newMembers} label="New members" tone="brand" icon={<IconMembers size={17} />} />
        <StatTile value={outreach.length} label="On the outreach list" tone="warn" icon={<IconSponsor size={17} />} highlight />
      </div>

      <Card title="For the Board update" className="mb-5" action={<CopyButton text={summary} />}>
        <p className="text-[14px] leading-relaxed text-ink">{summary}</p>
        <p className="mt-2 text-[12px] text-ink-faint">
          Attendance counts people marked “Attended” on each event’s registration list; registrations exclude cancellations.
        </p>
      </Card>

      <Card
        title={`Attendance by event — ${year}`}
        className="mb-5"
        bodyClass="p-0"
        action={
          canExportAttendance && events.length > 0 ? (
            <a href={`/api/reports/attendance?year=${year}`} className="btn-ghost btn-sm">Export CSV</a>
          ) : undefined
        }
      >
        {events.length === 0 ? (
          <div className="p-5">
            <Empty title={`No events in ${year}`} hint="Pick another year above." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead className="border-y border-line">
                <tr>
                  <th className="th">Event</th>
                  <th className="th">Date</th>
                  <th className="th text-right">Registered</th>
                  <th className="th text-right">Attended</th>
                  <th className="th text-right">Organisations</th>
                  <th className="th text-right">Opted in</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {events.map((e) => (
                  <tr key={e.id} className="hover:bg-panel/60">
                    <td className="td">
                      <Link prefetch={false} href={`/events/${e.id}`} className="font-medium text-ink hover:text-brand">{e.name}</Link>
                      <span className="ml-2 text-[11.5px] text-ink-faint">{KIND_LABEL[e.kind] ?? e.kind}</span>
                    </td>
                    <td className="td text-ink-muted">{shortDate(e.startDate)}</td>
                    <td className="td text-right tabular-nums">{e.registered}</td>
                    <td className="td text-right tabular-nums">{e.attended}</td>
                    <td className="td text-right tabular-nums">{e.organisations}</td>
                    <td className="td text-right tabular-nums">{e.optedIn}</td>
                  </tr>
                ))}
                <tr className="bg-panel/60 font-semibold">
                  <td className="td" colSpan={2}>Total</td>
                  <td className="td text-right tabular-nums">{t.registered}</td>
                  <td className="td text-right tabular-nums">{t.attended}</td>
                  <td className="td text-right text-ink-faint">—</td>
                  <td className="td text-right tabular-nums">{t.optedIn}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="mb-5 grid gap-5 lg:grid-cols-3">
        <Card title={`New members by source — ${year}`}>
          <Breakdown rows={sources.members} empty="No one became a member this year yet. Members are counted when a “Member” role starts in the year." />
        </Card>
        <Card title={`New contacts by source — ${year}`}>
          <Breakdown rows={sources.contacts} empty="No new people in the database this year." />
        </Card>
        <Card title={`Registrations by source — ${year}`}>
          <Breakdown rows={sources.registrations} empty="No registrations this year." />
        </Card>
      </div>

      <Card
        title={`Membership outreach list — ${outreach.length}`}
        bodyClass="p-0"
        action={
          canExportMembers && outreach.length > 0 ? (
            <a href="/api/reports/outreach" className="btn-accent btn-sm">Export CSV</a>
          ) : undefined
        }
      >
        <p className="px-5 pb-3 text-[12.5px] text-ink-muted">
          Past attendees who opted in to hear from DISCOVER and are not a member today. Nobody who did not opt in is ever on this list.
        </p>
        {outreach.length === 0 ? (
          <div className="p-5 pt-0">
            <Empty title="Nobody on the list yet" hint="Tick “Happy to hear from DISCOVER” on a registration (with an email) and the person appears here after the event." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="border-y border-line">
                <tr>
                  <th className="th">Name</th>
                  <th className="th">Organisation</th>
                  {showEmail && <th className="th">Email</th>}
                  <th className="th">Last event</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {outreach.slice(0, 25).map((c) => (
                  <tr key={c.id}>
                    <td className="td">
                      <Link prefetch={false} href={`/members/${c.id}`} className="font-medium text-ink hover:text-brand">{c.name}</Link>
                    </td>
                    <td className="td text-ink-muted">{c.organization?.name ?? '—'}</td>
                    {showEmail && <td className="td text-[12.5px] text-ink-muted">{c.email ?? '—'}</td>}
                    <td className="td text-[12.5px] text-ink-muted">
                      {c.registrations[0]?.event ? `${c.registrations[0].event.name} · ${longDate(c.registrations[0].event.startDate)}` : '—'}
                      {c.registrations.length > 1 && <Pill tone="neutral" className="ml-2">{c.registrations.length} events</Pill>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {outreach.length > 25 && <p className="px-5 py-3 text-[12.5px] text-ink-faint">Showing 25 of {outreach.length}. Export for the full list.</p>}
          </div>
        )}
      </Card>
    </div>
  );
}
