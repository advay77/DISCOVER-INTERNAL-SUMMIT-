import Link from 'next/link';
import clsx from 'clsx';
import { requireCan, can, allows, scopeOf, visibleWorkstreams, scopeFilter, workstreamIds } from '@/lib/authz';
import { db } from '@/lib/db';
import { PageHeader, Card, Avatar, Pill, Empty } from '@/components/ui';
import { TaskProgress, byDue, countTasks } from '@/components/TaskProgress';
import { plural, relativeTime, shortDate } from '@/lib/format';
import { GoalsEditor } from './GoalsEditor';
import { PostComposer } from './[key]/Posts';
import { PostCard } from './PostCard';

/**
 * The volunteers' shared workspace. Four questions, one tab each: how is each
 * team doing, who is doing what, what is new, and where are the files.
 */
const VIEWS = [
  ['teams', 'Teams'],
  ['people', 'Who does what'],
  ['updates', 'Updates'],
  ['resources', 'Resources'],
] as const;

export default async function WorkstreamsHub({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const user = await requireCan('team:view');
  const asked = (await searchParams).view;
  const view = VIEWS.find(([k]) => k === asked)?.[0] ?? 'teams';
  const seesTasks = can(user, 'tasks:view');
  const visible = visibleWorkstreams(user);

  const [goals, workstreams, tasks, posts, users] = await Promise.all([
    db.orgGoal.findMany({ orderBy: { order: 'asc' }, include: { workstreams: { select: { workstreamId: true } } } }),
    db.workstream.findMany({
      where: visible,
      orderBy: { order: 'asc' },
      include: {
        lead: { select: { id: true, name: true, accent: true } },
        members: { select: { userId: true, user: { select: { id: true, name: true, accent: true, title: true, isActive: true } } } },
      },
    }),
    seesTasks
      ? db.task.findMany({
          where: scopeFilter(user, 'tasks:view') as any,
          orderBy: { dueDate: 'asc' },
          select: { id: true, title: true, status: true, dueDate: true, workstreamId: true, ownerId: true },
        })
      : [],
    db.workstreamPost.findMany({
      where: { workstream: { is: visible } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { author: { select: { name: true, accent: true } }, goal: { select: { title: true } } },
    }),
    db.user.findMany({ where: { isActive: true }, select: { id: true, name: true, accent: true, title: true } }),
  ]);

  const mine = new Set([...workstreamIds(user), ...workstreams.filter((w) => w.leadId === user.id).map((w) => w.id)]);
  // Your own teams first; everyone else keeps the usual order.
  const teams = [...workstreams].sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)));
  const canPostTo = (w: (typeof workstreams)[number]) => allows(user, 'updates:write', { workstreamId: w.id, workstream: w });
  const postable = teams.filter(canPostTo).map((w) => ({ id: w.id, name: w.name }));
  const removesAny = scopeOf(user, 'updates:write') === 'all';
  const goalOptions = goals.map((g) => ({ id: g.id, title: g.title }));
  const team = (id: string) => workstreams.find((w) => w.id === id)!;
  const now = new Date();

  const feed = posts.filter((p) => (view === 'resources' ? p.kind === 'resource' : p.kind !== 'resource'));
  const list = (rows: typeof posts) => (
    <ul className="space-y-3">
      {rows.map((p) => (
        <PostCard key={p.id} post={p} team={team(p.workstreamId)} canPin={canPostTo(team(p.workstreamId))} canDelete={p.authorId === user.id || removesAny} />
      ))}
    </ul>
  );

  // One row per active person who is in a team or owns a task.
  const roster = users
    .map((p) => {
      const open = tasks.filter((t) => t.ownerId === p.id && t.status !== 'done').sort(byDue);
      return {
        ...p,
        teams: workstreams.filter((w) => w.leadId === p.id || w.members.some((m) => m.userId === p.id)),
        counts: countTasks(tasks.filter((t) => t.ownerId === p.id), now),
        open,
      };
    })
    .filter((p) => p.teams.length > 0 || p.open.length > 0)
    .sort((a, b) => b.open.length - a.open.length || a.name.localeCompare(b.name));
  const unowned = tasks.filter((t) => t.status !== 'done' && !t.ownerId);

  return (
    <div className="mx-auto max-w-[1240px]">
      <PageHeader title="Workstreams" subtitle="The shared workspace for every volunteer team: progress, who does what, updates and resources." />

      {postable.length > 0 && (
        <div className="card mb-4 p-4 sm:p-5">
          <PostComposer teams={postable} goals={goalOptions} />
        </div>
      )}

      <nav aria-label="Workspace sections" className="mb-5 flex flex-wrap gap-2">
        {VIEWS.map(([k, label]) => (
          <Link
            prefetch={false}
            key={k}
            href={k === 'teams' ? '/workstreams' : `/workstreams?view=${k}`}
            aria-current={view === k ? 'page' : undefined}
            className={clsx(
              'inline-flex min-h-[38px] items-center rounded-full px-4 text-[13.5px] font-medium',
              view === k ? 'bg-navy text-white' : 'bg-white text-ink-muted shadow-card hover:text-ink',
            )}
          >
            {label}
          </Link>
        ))}
      </nav>

      {view === 'teams' && (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {teams.map((w) => {
              const latest = posts.find((p) => p.workstreamId === w.id);
              const next = tasks.find((t) => t.workstreamId === w.id && t.status !== 'done' && t.dueDate && t.dueDate >= now);
              const crew = w.members.filter((m) => m.user.isActive);
              return (
                <Link prefetch={false} key={w.id} href={`/workstreams/${w.key}`} className="card flex flex-col p-5 transition hover:ring-1 hover:ring-line-strong">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="h-3 w-3 rounded-full" style={{ background: w.color }} />
                    <span className="text-[16.5px] font-semibold text-ink">{w.name}</span>
                    {mine.has(w.id) && <Pill tone="brand" dot={false}>Your team</Pill>}
                    {w.restricted && <Pill dot={false}>Board only</Pill>}
                  </span>
                  <span className="mt-1.5 line-clamp-2 text-[13px] leading-snug text-ink-muted">{w.mission ?? w.description ?? 'No mission written yet.'}</span>
                  <span className="mt-4 flex items-center justify-between gap-3">
                    <span className={clsx('min-w-0 truncate text-[13px]', w.lead ? 'text-ink' : 'font-medium text-brass')}>
                      {w.lead ? `Led by ${w.lead.name}` : 'Needs a lead'}
                    </span>
                    <span className="flex shrink-0 -space-x-1.5" aria-label={plural(crew.length, 'person', 'people')}>
                      {crew.slice(0, 4).map((m) => <Avatar key={m.userId} name={m.user.name} accent={m.user.accent} size={26} ring />)}
                      {crew.length > 4 && (
                        <span className="inline-flex h-[26px] items-center rounded-full bg-panel px-2 text-[11.5px] font-semibold text-ink-muted ring-2 ring-white">+{crew.length - 4}</span>
                      )}
                    </span>
                  </span>
                  {seesTasks && <div className="mt-4"><TaskProgress counts={countTasks(tasks.filter((t) => t.workstreamId === w.id), now)} /></div>}
                  <span className="mt-auto block space-y-1 pt-4 text-[12.5px] text-ink-muted">
                    {next && <span className="block truncate">Next due {shortDate(next.dueDate)}: <span className="text-ink">{next.title}</span></span>}
                    <span className="block truncate">
                      {latest ? <>Posted {relativeTime(latest.createdAt)}: <span className="text-ink">{latest.title}</span></> : 'Nothing posted yet'}
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>

          <Card
            title="How the work serves DISCOVER’s goals"
            className="mt-5"
            action={can(user, 'goals:edit') ? <GoalsEditor goals={goals.map((g) => ({ id: g.id, title: g.title, description: g.description ?? '' }))} /> : undefined}
          >
            {goals.length === 0 ? (
              <Empty
                title="No goals written down yet"
                hint={can(user, 'goals:edit') ? 'Add the three or four goals the board is working towards. Each team can then say which it serves.' : 'The board will add the organisation’s goals here.'}
              />
            ) : (
              <ul className="divide-y divide-line">
                {goals.map((g) => {
                  const serving = workstreams.filter((w) => g.workstreams.some((x) => x.workstreamId === w.id));
                  return (
                    <li key={g.id} className="grid gap-x-8 gap-y-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[1.2fr_1fr]">
                      <div>
                        <p className="text-[14.5px] font-semibold text-ink">{g.title}</p>
                        {g.description && <p className="mt-0.5 text-[13px] text-ink-muted">{g.description}</p>}
                        <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12.5px]">
                          {serving.map((w) => (
                            <span key={w.id} className="inline-flex items-center gap-1.5 text-ink-muted">
                              <span className="h-2 w-2 rounded-full" style={{ background: w.color }} />{w.name}
                            </span>
                          ))}
                          {serving.length === 0 && <span className="font-medium text-brass">No team is working on this yet</span>}
                        </p>
                      </div>
                      {seesTasks && serving.length > 0 && (
                        <div>
                          <p className="mb-2 text-[12.5px] text-ink-muted">All tasks in these teams</p>
                          <TaskProgress counts={countTasks(tasks.filter((t) => serving.some((w) => w.id === t.workstreamId)), now)} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </>
      )}

      {view === 'people' && (
        <section className="card overflow-hidden">
          {unowned.length > 0 && (
            <Link prefetch={false} href="/tasks?filter=unassigned" className="flex min-h-[48px] items-center justify-between gap-3 border-b border-line bg-brass-100 px-4 py-3 text-[13.5px] font-medium text-brass sm:px-5">
              {plural(unowned.length, 'task needs', 'tasks need')} an owner
              <span className="underline">See them</span>
            </Link>
          )}
          <ul className="divide-y divide-line">
            {roster.map((p) => (
              <li key={p.id} className="grid gap-x-6 gap-y-3 px-4 py-4 sm:px-5 lg:grid-cols-[250px_1fr_260px]">
                <div className="flex min-w-0 items-center gap-3 self-start">
                  <Avatar name={p.name} accent={p.accent} size={38} />
                  <div className="min-w-0">
                    <p className="truncate text-[14.5px] font-semibold text-ink">
                      {can(user, 'journeys:view') ? <Link prefetch={false} href={`/journeys/${p.id}`} className="hover:text-brand">{p.name}</Link> : p.name}
                    </p>
                    <p className="truncate text-[12.5px] text-ink-muted">{p.title ?? 'No title yet'}</p>
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="flex flex-wrap gap-x-3 gap-y-1 text-[12.5px] text-ink-muted">
                    {p.teams.map((w) => (
                      <Link prefetch={false} key={w.id} href={`/workstreams/${w.key}`} className="inline-flex items-center gap-1.5 hover:text-brand">
                        <span className="h-2 w-2 rounded-full" style={{ background: w.color }} />
                        {w.name}{w.leadId === p.id && <span className="font-semibold text-ink">leads</span>}
                      </Link>
                    ))}
                  </p>
                  {p.open.length > 0 && (
                    <ul className="mt-1.5">
                      {p.open.slice(0, 3).map((t) => (
                        <li key={t.id}>
                          <Link prefetch={false} href={`/tasks/${t.id}`} className="flex min-h-[30px] items-center justify-between gap-3 text-[13.5px] text-ink hover:text-brand">
                            <span className="min-w-0 truncate">{t.title}</span>
                            {t.dueDate && <span className={clsx('shrink-0 text-[12px]', t.dueDate < now ? 'font-semibold text-brick' : 'text-ink-muted')}>{t.dueDate < now ? 'Late, ' : ''}{shortDate(t.dueDate)}</span>}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                  {p.open.length > 3 && <p className="text-[12.5px] text-ink-muted">and {p.open.length - 3} more</p>}
                </div>
                {seesTasks && <TaskProgress counts={p.counts} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(view === 'updates' || view === 'resources') && (
        <div className="card p-4 sm:p-5">
          {feed.length === 0 ? (
            <Empty
              title={view === 'updates' ? 'No updates yet' : 'No resources yet'}
              hint={view === 'updates' ? 'Share what your team is working on, using the box above.' : 'Share a template, guide or folder link as a “Resource” and it stays here.'}
            />
          ) : list(feed)}
        </div>
      )}
    </div>
  );
}
