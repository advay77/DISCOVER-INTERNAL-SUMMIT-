import Link from 'next/link';
import clsx from 'clsx';
import { requireCan, can } from '@/lib/authz';
import { PageHeader, Pill, Avatar, Empty } from '@/components/ui';
import { AxisLabels, Lifeline, makeAxis } from '@/components/Lifeline';
import { loadCompanies, loadPeople, type Person } from '@/lib/journeys';
import { LADDER, SPAN_COLOR, STAGES, duration, monthYear, served, spell, stageOf, type Span, type StageKey } from '@/lib/stages';
import { ASSOCIATION_LABEL, ROLE_LABEL, ROLE_TONE } from '@/lib/members';

/**
 * Member Journeys: who is who at DISCOVER, how long they have been here, how
 * their role has changed and what they have done. Everyone shares one time axis,
 * so the page can be read by eye before any of it is read as text.
 *
 * Open to the whole team, which is why it carries no emails, notes or opt-ins;
 * those stay on Members.
 */
const PAGE = 60;

const SORTS = {
  longest: 'Longest with us',
  newest: 'Newest first',
  active: 'Most work done',
  name: 'Name A to Z',
} as const;

const work = (p: Person) => p.tasksDone + p.eventsRun * 5 + p.talks * 3 + p.eventsAttended;

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** What someone has done, in words. Only what is recorded, so zeros are left out. */
function done(p: Person) {
  const [ws] = p.workstreams;
  return [
    ws && `${ws.leads ? 'Leads' : 'In'} ${ws.name}${p.workstreams.length > 1 ? ` and ${p.workstreams.length - 1} more` : ''}`,
    p.tasksDone > 0 && `${plural(p.tasksDone, 'task')} done`,
    p.eventsRun > 0 && `${plural(p.eventsRun, 'event')} run`,
    p.talks > 0 && plural(p.talks, 'talk'),
    p.eventsAttended > 0 && `${plural(p.eventsAttended, 'event')} attended`,
  ].filter(Boolean) as string[];
}

const ROW = 'lg:grid-cols-[minmax(0,270px)_minmax(0,1fr)_minmax(0,190px)]';

export default async function JourneysPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireCan('journeys:view');
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string).trim().slice(0, 80) : '');
  const view = one('view') === 'companies' ? 'companies' : 'people';
  const q = one('q');
  const stage = one('stage') in STAGES ? (one('stage') as StageKey) : null;
  const sort = one('sort') in SORTS ? (one('sort') as keyof typeof SORTS) : 'longest';
  const show = Math.min(2000, Math.max(PAGE, Number(one('show')) || PAGE));

  const href = (patch: Record<string, string | null>) => {
    const next = { view: view === 'companies' ? view : null, q, stage, sort: sort === 'longest' ? null : sort, ...patch };
    const qs = new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][]).toString();
    return qs ? `/journeys?${qs}` : '/journeys';
  };

  const [people, companies] = await Promise.all([loadPeople(user), loadCompanies()]);
  const needle = q.toLowerCase();
  const now = new Date();
  // "Longest" ranks by time actually served, not by the oldest first contact.
  const byTime = (a: { since: Date | null; spans: Span[] }, b: { since: Date | null; spans: Span[] }) =>
    sort === 'newest'
      ? (b.since?.getTime() ?? 0) - (a.since?.getTime() ?? 0)
      : served(b.spans, now).ms - served(a.spans, now).ms;

  const foundCompanies = companies
    .filter((c) => !needle || c.name.toLowerCase().includes(needle))
    .sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name)
        : Number(!a.since) - Number(!b.since) ||
          byTime(a, b) ||
          a.name.localeCompare(b.name),
    );

  const found = people
    .filter((p) => !stage || p.stage === stage)
    .filter((p) => !needle || [p.name, p.org, p.title, ...p.workstreams.map((w) => w.name)].some((s) => s?.toLowerCase().includes(needle)))
    .sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'active') return work(b) - work(a) || a.name.localeCompare(b.name);
      // People without a recorded start go last either way, then event guests.
      return (
        Number(a.stage === 'guest') - Number(b.stage === 'guest') ||
        Number(!a.since) - Number(!b.since) ||
        byTime(a, b) ||
        a.name.localeCompare(b.name)
      );
    });

  const shown = found.slice(0, show);
  const axis = makeAxis(view === 'people' ? shown.map((p) => p.since) : foundCompanies.map((c) => c.since));
  const count = (s: StageKey) => people.filter((p) => p.stage === s).length;
  const rest = (['friend', 'guest', 'past'] as StageKey[]).filter((s) => count(s) > 0);
  const undated = people.filter((p) => !p.since).length;
  const chip = (on: boolean) =>
    clsx(
      'inline-flex min-h-[36px] items-center whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium',
      on ? 'bg-navy text-white' : 'bg-white text-ink-muted shadow-card hover:text-ink',
    );

  return (
    <div className="mx-auto max-w-[1240px]">
      <PageHeader
        title="Member journeys"
        subtitle="Who has been with DISCOVER, for how long, and what they have done along the way."
        action={can(user, 'members:view') ? <Link prefetch={false} href="/members" className="btn-ghost">Manage records in Members</Link> : undefined}
      />

      <nav aria-label="People or companies" className="mb-4 flex gap-2">
        <Link prefetch={false} href={href({ view: null, stage: null })} aria-current={view === 'people' ? 'page' : undefined} className={chip(view === 'people')}>
          People, {people.length}
        </Link>
        <Link prefetch={false} href={href({ view: 'companies', stage: null })} aria-current={view === 'companies' ? 'page' : undefined} className={chip(view === 'companies')}>
          Companies, {companies.length}
        </Link>
      </nav>

      {view === 'people' && (
        <>
          {/* The ladder: each step is also the filter for the people on it. */}
          <ol className="card mb-4 grid grid-cols-2 overflow-hidden lg:grid-cols-4">
            {LADDER.map((s, i) => {
              const grew = people.filter((p) => p.stage === s && p.grewFrom).length;
              const on = stage === s;
              return (
                <li key={s} className={clsx('border-line', i % 2 === 1 && 'border-l', i > 1 && 'border-t lg:border-t-0', i === 2 && 'lg:border-l')}>
                  <Link
                    prefetch={false}
                    href={href({ stage: on ? null : s })}
                    aria-current={on ? 'true' : undefined}
                    className={clsx('block h-full px-4 py-3.5 sm:px-5', on ? 'bg-panel' : 'hover:bg-panel/60')}
                  >
                    <span className={clsx('mb-3 block h-1.5 rounded-full', SPAN_COLOR[s === 'leadership' ? 'board' : s], !on && stage && 'opacity-30')} />
                    <span className="flex items-baseline gap-2">
                      <span className="display text-[26px] leading-none text-ink">{count(s)}</span>
                      <span className="text-[13.5px] font-medium text-ink">{STAGES[s].label}</span>
                    </span>
                    <span className="mt-1.5 block text-[12px] text-ink-muted">
                      {s === 'student' ? 'Where many journeys begin' : grew ? `${grew} grew into it` : 'None moved up from an earlier role yet'}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
          {(rest.length > 0 || stage) && (
            <div className="mb-4 flex flex-wrap gap-2">
              {rest.map((s) => (
                <Link prefetch={false} key={s} href={href({ stage: stage === s ? null : s })} aria-current={stage === s ? 'true' : undefined} className={chip(stage === s)}>
                  {STAGES[s].label}, {count(s)}
                </Link>
              ))}
              {stage && <Link prefetch={false} href={href({ stage: null })} className={chip(false)}>Show everyone</Link>}
            </div>
          )}
        </>
      )}

      <section className="card overflow-hidden">
        <form method="get" className="grid gap-2 p-4 sm:grid-cols-[1fr_200px_auto] sm:px-5">
          {view === 'companies' && <input type="hidden" name="view" value="companies" />}
          {stage && <input type="hidden" name="stage" value={stage} />}
          <input
            name="q"
            defaultValue={q}
            placeholder={view === 'people' ? 'Search a name, company or workstream' : 'Search a company'}
            aria-label="Search"
            className="input"
          />
          <select name="sort" defaultValue={sort} aria-label="Sort by" className="input">
            {Object.entries(SORTS).filter(([k]) => view === 'people' || k !== 'active').map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
          <div className="flex gap-2">
            <button className="btn-primary flex-1">Search</button>
            {q && <Link prefetch={false} href={href({ q: null })} className="btn-ghost">Clear</Link>}
          </div>
        </form>

        {(view === 'people' ? shown.length : foundCompanies.length) === 0 ? (
          <div className="p-5 pt-1">
            <Empty
              title={q || stage ? 'Nobody matches that' : view === 'people' ? 'No journeys yet' : 'No companies yet'}
              hint={q || stage ? 'Try another name, or show everyone.' : 'Add people and companies in Members and their journeys appear here.'}
            />
          </div>
        ) : (
          <>
            <div className={clsx('grid border-t border-line px-4 pb-1.5 pt-3 sm:px-5 lg:gap-x-6', ROW)}>
              <span className="hidden text-[12.5px] text-ink-muted lg:block">
                {view === 'people' ? plural(found.length, 'person', 'people') : plural(foundCompanies.length, 'company', 'companies')}
              </span>
              <AxisLabels axis={axis} />
              <span className="hidden text-[12.5px] text-ink-muted lg:block">Time with DISCOVER</span>
            </div>

            <ul className="divide-y divide-line border-t border-line">
              {view === 'people'
                ? shown.map((p) => {
                    const facts = done(p);
                    return (
                      <li key={p.id}>
                        <Link prefetch={false} href={`/journeys/${p.id}`} className={clsx('grid items-center gap-x-6 gap-y-2.5 px-4 py-3.5 hover:bg-panel/60 sm:px-5', ROW)}>
                          <span className="flex min-w-0 items-center gap-3">
                            <Avatar name={p.name} accent={p.accent ?? undefined} size={38} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[14.5px] font-semibold text-ink">{p.name}</span>
                              <span className="block truncate text-[12.5px] text-ink-muted">
                                {[p.title, p.org].filter(Boolean).join(', ') || 'No title yet'}
                              </span>
                            </span>
                            <Tenure p={p} now={now} className="text-right lg:hidden" />
                          </span>

                          <span className="min-w-0">
                            {p.since ? (
                              <Lifeline spans={p.spans} axis={axis} labels={ROLE_LABEL} />
                            ) : (
                              <span className="block border-b border-dashed border-line-strong pb-1 text-[12px] text-ink-muted">Start date not recorded</span>
                            )}
                            <span className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                              {p.now.map((r) => (
                                <Pill key={r} tone={ROLE_TONE[r] ?? 'neutral'} dot={false}>{ROLE_LABEL[r] ?? r}</Pill>
                              ))}
                              {p.stage === 'past' && <Pill dot={false}>No current role</Pill>}
                              {p.grewFrom && p.stage !== 'past' && (
                                <span className="text-[12px] font-medium text-forest">Started as {ROLE_LABEL[p.spans.find((s) => stageOf(s.role) === p.grewFrom)!.role]?.toLowerCase()}</span>
                              )}
                              {facts.length > 0 && <span className="text-[12px] text-ink-muted">{facts.join(', ')}</span>}
                            </span>
                          </span>

                          <Tenure p={p} now={now} className="hidden lg:block" />
                        </Link>
                      </li>
                    );
                  })
                : foundCompanies.map((c) => (
                    <li key={c.id}>
                      <Link prefetch={false} href={`/journeys/company/${c.id}`} className={clsx('grid items-center gap-x-6 gap-y-2.5 px-4 py-3.5 hover:bg-panel/60 sm:px-5', ROW)}>
                        <span className="min-w-0">
                          <span className="block truncate text-[14.5px] font-semibold text-ink">{c.name}</span>
                          <span className="block text-[12.5px] text-ink-muted">
                            <span className="capitalize">{c.kind}</span>
                            {c.people.length > 0 && `, ${plural(c.people.length, 'person', 'people')}`}
                          </span>
                        </span>
                        <span className="min-w-0">
                          {c.since ? (
                            <Lifeline spans={c.spans} axis={axis} labels={ASSOCIATION_LABEL} />
                          ) : (
                            <span className="block border-b border-dashed border-line-strong pb-1 text-[12px] text-ink-muted">No association dates recorded</span>
                          )}
                          <span className="mt-2 flex flex-wrap gap-1.5">
                            {Array.from(new Set(c.spans.filter((s) => !s.to).map((s) => s.role))).map((k) => (
                              <Pill key={k} tone="brand" dot={false}>{ASSOCIATION_LABEL[k] ?? k}</Pill>
                            ))}
                          </span>
                        </span>
                        <Length spans={c.spans} since={c.since} until={c.until} now={now} />
                      </Link>
                    </li>
                  ))}
            </ul>

            {view === 'people' && found.length > shown.length && (
              <div className="border-t border-line p-4 text-center">
                <Link prefetch={false} scroll={false} href={href({ show: String(show + PAGE) })} className="btn-ghost">
                  Show more, {found.length - shown.length} left
                </Link>
              </div>
            )}
          </>
        )}
      </section>

      <p className="mt-4 max-w-[75ch] text-[12.5px] leading-relaxed text-ink-muted">
        A solid line runs to today. A faded line has ended. Rings are events attended.
        {view === 'people' && undated > 0 && can(user, 'members:edit') &&
          ` ${plural(undated, 'person has', 'people have')} no start date yet: open them to add one.`}
      </p>
    </div>
  );
}

function Tenure({ p, now, className }: { p: Person; now: Date; className?: string }) {
  // Coming to an event or two is not time served, so guests get a date only.
  if (p.stage === 'guest' && p.since) {
    return (
      <span className={clsx('shrink-0 text-[12.5px] text-ink-muted', className)}>
        First came
        <span className="block font-medium text-ink">{monthYear(p.since)}</span>
      </span>
    );
  }
  return <Length spans={p.spans} since={p.since} until={p.until} now={now} className={className} />;
}

function Length({ spans, since, until, now, className }: { spans: Span[]; since: Date | null; until: Date | null; now: Date; className?: string }) {
  if (!since) return <span className={clsx('text-[12.5px] text-ink-muted', className)}>Not known</span>;
  return (
    <span className={clsx('shrink-0', className)}>
      <span className="display block text-[17px] leading-tight text-ink">{duration(served(spans, now).ms)}</span>
      <span className="text-[12.5px] text-ink-muted">{spell(spans, since, until, now)}</span>
    </span>
  );
}
