import Link from 'next/link';
import clsx from 'clsx';
import { requireCan, can, restrictionFilter, scopeFilter, visibleWorkstreams } from '@/lib/authz';
import { db } from '@/lib/db';
import { PageHeader, Card, StatTile, Empty, Pill } from '@/components/ui';
import { Columns, Rows } from '@/components/Charts';
import { IconAttendees, IconCheck, IconMembers, IconSponsor } from '@/components/icons';
import { attendanceByEvent, attendanceTrend, engagement, membershipByYear, outreachList, sourceBreakdown } from '@/lib/reports';
import { DATASETS } from '@/lib/datasets';
import { ROLE_LABEL, SOURCE_LABEL } from '@/lib/members';
import { KIND_LABEL } from '@/lib/eventKinds';
import { longDate, shortDate, pct, plural } from '@/lib/format';
import { monthYear } from '@/lib/stages';
import { CopyButton } from './CopyButton';

/**
 * Figures without the spreadsheet, in one place: membership, event attendance
 * and engagement, plus every list the team can download. Each tab loads only
 * its own numbers, and nothing is stored: it is all counted from the records.
 */
const TABS = [
  ['overview', 'Overview'],
  ['membership', 'Membership'],
  ['attendance', 'Event attendance'],
  ['engagement', 'Engagement'],
  ['downloads', 'Downloads'],
] as const;

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ year?: string; tab?: string }> }) {
  const user = await requireCan('reports:view');
  const sp = await searchParams;
  const tab = TABS.find(([k]) => k === sp.tab)?.[0] ?? 'overview';
  const thisYear = new Date().getFullYear();
  const year = Number(sp.year) >= 2015 && Number(sp.year) <= thisYear + 1 ? Number(sp.year) : thisYear;
  const restriction = restrictionFilter(user);
  const on = (...tabs: string[]) => tabs.includes(tab);

  const [events, outreach, sources, years, trend, membership, engaged] = await Promise.all([
    on('overview', 'attendance') ? attendanceByEvent(year, restriction) : [],
    on('overview', 'membership') ? outreachList() : [],
    on('overview', 'membership', 'attendance') ? sourceBreakdown(year) : { members: [], contacts: [], registrations: [] },
    db.event.findMany({ select: { cycle: true }, distinct: ['cycle'], orderBy: { cycle: 'desc' } }),
    on('attendance') ? attendanceTrend(year, restriction) : [],
    on('overview', 'membership') ? membershipByYear(year) : null,
    on('overview', 'engagement') ? engagement(year, restriction, visibleWorkstreams(user), can(user, 'tasks:view') ? scopeFilter(user, 'tasks:view') : null) : null,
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
  const bySource = (rows: { source: string; n: number }[]) =>
    rows.map((r) => ({ key: r.source, label: r.source === 'unknown' ? 'Not recorded' : SOURCE_LABEL[r.source] ?? r.source, value: r.n }));
  const href = (p: { tab?: string; year?: number }) => `/reports?tab=${p.tab ?? tab}&year=${p.year ?? year}`;
  const chip = (active: boolean) =>
    clsx('inline-flex min-h-[38px] items-center whitespace-nowrap rounded-full px-4 text-[13.5px] font-medium', active ? 'bg-navy text-white' : 'bg-white text-ink-muted shadow-card hover:text-ink');
  const downloads = DATASETS.filter((d) => can(user, d.capability));

  return (
    <div className="mx-auto max-w-[1240px]">
      <PageHeader
        title="Data and reports"
        subtitle="Membership, event attendance and engagement in one place, counted straight from the records the team already keeps."
      />

      <nav aria-label="Reports" className="mb-3 flex flex-wrap gap-2">
        {TABS.map(([k, label]) => (
          <Link prefetch={false} key={k} href={href({ tab: k })} aria-current={tab === k ? 'page' : undefined} className={chip(tab === k)}>{label}</Link>
        ))}
      </nav>
      <div className="mb-5 flex flex-wrap items-center gap-1.5" aria-label="Year">
        {yearOptions.map((y) => (
          <Link
            prefetch={false}
            key={y}
            href={href({ year: y })}
            aria-current={y === year ? 'true' : undefined}
            className={clsx('inline-flex min-h-[34px] items-center rounded-full px-3 text-[13px] font-medium', y === year ? 'bg-brand-100 font-semibold text-brand' : 'text-ink-muted hover:text-ink')}
          >
            {y}
          </Link>
        ))}
      </div>

      {tab === 'overview' && membership && engaged && (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatTile href={href({ tab: 'attendance' })} value={t.registered} label={`Registrations in ${year}`} tone="navy" icon={<IconAttendees size={17} />} />
            <StatTile href={href({ tab: 'attendance' })} value={t.attended} label="Attended" tone="ok" icon={<IconCheck size={17} />} hint={t.registered ? `${pct(t.attended, t.registered)}% turnout` : undefined} />
            <StatTile href={href({ tab: 'membership' })} value={newMembers} label="New members" tone="brand" icon={<IconMembers size={17} />} />
            <StatTile href={href({ tab: 'membership' })} value={outreach.length} label="On the outreach list" tone="warn" icon={<IconSponsor size={17} />} />
          </div>
          <Card title="For the Board update" className="mb-5" action={<CopyButton text={summary} />}>
            <p className="text-[14px] leading-relaxed text-ink">{summary}</p>
            <p className="mt-2 text-[12px] text-ink-faint">
              Attendance counts people marked “Attended” on each event’s registration list; registrations exclude cancellations.
            </p>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card title={`Membership at the end of ${year}`.replace(`at the end of ${thisYear}`, 'today')} action={<Link prefetch={false} href={href({ tab: 'membership' })} className="text-[13px] font-semibold text-brand hover:underline">See membership</Link>}>
              <Rows rows={membership.groups.map((g) => ({ key: g.stage, label: g.label, value: g.counts[g.counts.length - 1] }))} empty="" />
              <Undated n={membership.undated} />
            </Card>
            <Card title="Coming back" action={<Link prefetch={false} href={href({ tab: 'engagement' })} className="text-[13px] font-semibold text-brand hover:underline">See engagement</Link>}>
              {engaged.people.length === 0 ? (
                <p className="text-[13.5px] text-ink-muted">Nobody is marked as attended in {year} yet.</p>
              ) : (
                <>
                  <p className="text-[14px] leading-relaxed text-ink">
                    <span className="display text-[30px]">{engaged.returning}</span> of {plural(engaged.people.length, 'person', 'people')} who attended in {year} had been before or came more than once.
                  </p>
                  <div className="mt-4"><Rows rows={engaged.byVisits.map((v) => ({ key: v.label, label: v.label, value: v.n, text: plural(v.n, 'person', 'people') }))} empty="" /></div>
                </>
              )}
            </Card>
          </div>
        </>
      )}

      {tab === 'membership' && membership && (
        <div className="space-y-5">
          <Card title="People in each role, year by year">
            <div className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-5">
              {[...membership.groups.map((g) => ({ title: g.label, counts: g.counts })), { title: 'Member companies', counts: membership.memberCompanies }].map((g) => (
                <Columns key={g.title} title={g.title} points={membership.years.map((y, i) => ({ label: String(y), value: g.counts[i] }))} />
              ))}
            </div>
            <p className="mt-5 max-w-[75ch] text-[12.5px] leading-relaxed text-ink-muted">
              Counted at the end of each year{membership.years.includes(thisYear) ? `, and today for ${thisYear}` : ''}. Someone who is both a member and a volunteer is in both. Each chart has its own scale.
            </p>
            <Undated n={membership.undated} />
          </Card>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card title={`Movement in ${year}`}>
              <p className="text-[14px] text-ink">
                {plural(membership.started, 'person', 'people')} started a role and {plural(membership.ended, 'person', 'people')} ended one.
              </p>
              <h3 className="mb-1 mt-4 text-[13.5px] font-semibold text-ink">Stepped up to a bigger role, {membership.steps.length}</h3>
              {membership.steps.length === 0 ? (
                <p className="text-[13.5px] text-ink-muted">Nobody recorded in {year}.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {membership.steps.slice(0, 12).map((s, i) => (
                    <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 text-[13.5px]">
                      <Link prefetch={false} href={`/journeys/${s.contactId}`} className="font-medium text-ink hover:text-brand">{s.name}</Link>
                      <span className="text-[12.5px] text-ink-muted">{ROLE_LABEL[s.from] ?? s.from} to {ROLE_LABEL[s.to]?.toLowerCase() ?? s.to}, {monthYear(s.when)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title={`How new people found DISCOVER, ${year}`}>
              <h3 className="mb-2.5 text-[13.5px] font-semibold text-ink">New members</h3>
              <Rows rows={bySource(sources.members)} empty="Nobody became a member this year yet." />
              <h3 className="mb-2.5 mt-6 text-[13.5px] font-semibold text-ink">Everyone added to the database</h3>
              <Rows rows={bySource(sources.contacts)} empty="No new people in the database this year." />
            </Card>
          </div>
          <Card
            title={`Membership outreach list, ${outreach.length}`}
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
      )}

      {tab === 'attendance' && (
        <div>
          <div className="mb-5 grid gap-5 lg:grid-cols-2">
            <Card title="People attending, year by year">
              <Columns title="Attended" points={trend.map((r) => ({ label: String(r.year), value: r.attended }))} />
            </Card>
            <Card title={`Who came, out of who registered, ${year}`}>
              <Rows
                rows={events.filter((e) => e.registered > 0).map((e) => ({ key: e.id, label: <Link prefetch={false} href={`/events/${e.id}`} className="hover:text-brand">{e.name}</Link>, value: e.attended, of: e.registered, text: `${e.attended} of ${e.registered}` }))}
                empty={`No registrations recorded in ${year}.`}
              />
            </Card>
          </div>
          <Card
            title={`Attendance by event, ${year}`}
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
                      <td className="td text-right text-ink-faint"></td>
                      <td className="td text-right tabular-nums">{t.optedIn}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card title={`How registrants heard about events, ${year}`}>
            <Rows rows={bySource(sources.registrations)} empty="No registrations this year." />
          </Card>
        </div>
      )}

      {tab === 'engagement' && engaged && (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <Card title={`How often people came in ${year}`}>
              {engaged.people.length === 0 ? (
                <Empty title="No attendance recorded" hint="Mark people as “Attended” on an event’s registration list and they are counted here." />
              ) : (
                <>
                  <Rows rows={engaged.byVisits.map((v) => ({ key: v.label, label: v.label, value: v.n, text: plural(v.n, 'person', 'people') }))} empty="" />
                  <p className="mt-4 text-[13.5px] text-ink-muted">
                    {engaged.returning} of {engaged.people.length} ({pct(engaged.returning, engaged.people.length)}%) had been before or came more than once.
                  </p>
                </>
              )}
            </Card>
            <Card title="From attending to joining in">
              <p className="text-[14px] leading-relaxed text-ink">
                <span className="display text-[30px]">{engaged.joined}</span> of the {plural(engaged.everCame, 'person', 'people')} who had come to an event by the end of {year} went on to become a member, volunteer or leader.
              </p>
              <p className="mt-2 text-[12.5px] text-ink-muted">Counts people with a record in Members whose role started after their first event.</p>
            </Card>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card title={`Most active people, ${year}`}>
              <Rows
                rows={engaged.people.slice(0, 10).map((p, i) => ({
                  key: p.contactId ?? `${p.name}${i}`,
                  label: <>{p.contactId ? <Link prefetch={false} href={`/journeys/${p.contactId}`} className="font-medium hover:text-brand">{p.name}</Link> : p.name}{p.org && <span className="text-ink-muted">, {p.org}</span>}</>,
                  value: p.events,
                  text: plural(p.events, 'event'),
                }))}
                empty="Nobody is marked as attended yet."
              />
            </Card>
            <Card title={`Most active companies, ${year}`}>
              <Rows rows={engaged.orgs.slice(0, 10).map((o) => ({ key: o.name, label: o.name, value: o.visits, text: `${plural(o.visits, 'visit')} by ${plural(o.people, 'person', 'people')}` }))} empty="No companies recorded on attendance yet." />
            </Card>
          </div>
          <Card title={`What the teams did in ${year}`} bodyClass="p-0">
            <table className="w-full">
              <thead className="border-y border-line">
                <tr>
                  <th className="th sm:pl-5">Workstream</th>
                  <th className="th px-2 text-right">Tasks done</th>
                  <th className="th px-2 text-right">Events run</th>
                  <th className="th px-2 pr-4 text-right sm:pr-5">Posts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {engaged.teams.map((w) => (
                  <tr key={w.id}>
                    <td className="td sm:pl-5"><Link prefetch={false} href={`/workstreams/${w.key}`} className="font-medium text-ink hover:text-brand">{w.name}</Link></td>
                    <td className="td px-2 text-right">{w.tasks}</td>
                    <td className="td px-2 text-right">{w.events}</td>
                    <td className="td px-2 pr-4 text-right sm:pr-5">{w.posts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {tab === 'downloads' && (
        <Card title="Download the data" bodyClass="p-0">
          <p className="px-5 pb-4 text-[13.5px] text-ink-muted">Each file opens in Excel or Google Sheets. Every download is recorded in the audit log.</p>
          {downloads.length === 0 ? (
            <div className="p-5 pt-0"><Empty title="Downloads are not part of your access" hint="The President can turn on member or attendee exports for your role in Admin." /></div>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {downloads.map((d) => (
                <li key={d.key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 px-5 py-4">
                  <span className="min-w-0 flex-1 basis-[240px]">
                    <span className="block text-[14.5px] font-semibold text-ink">{d.label}{d.yearly && `, ${year}`}</span>
                    <span className="block text-[13px] text-ink-muted">{d.what}</span>
                  </span>
                  <a href={d.href(year)} className="btn-ghost min-h-[40px]">Download CSV</a>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}

function Undated({ n }: { n: number }) {
  if (!n) return null;
  return (
    <p className="mt-3 text-[12.5px] text-ink-muted">
      {plural(n, 'team member is', 'team members are')} not counted because no start date is recorded. <Link prefetch={false} href="/journeys" className="font-medium text-brand hover:underline">Add dates in Member journeys</Link>
    </p>
  );
}
