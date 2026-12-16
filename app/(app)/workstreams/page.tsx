import Link from 'next/link';
import { requireCan, can, visibleWorkstreams, scopeFilter } from '@/lib/authz';
import { db } from '@/lib/db';
import { PageHeader, Card, Avatar, Pill, Empty } from '@/components/ui';
import { relativeTime } from '@/lib/format';
import { GoalsEditor } from './GoalsEditor';

/**
 * The shared space for volunteers: what each workstream is working on, who
 * owns what, the resources it has shared, and how it ties to DISCOVER's goals.
 */
export default async function WorkstreamsHub() {
  const user = await requireCan('team:view');
  const [goals, workstreams, openTasks] = await Promise.all([
    db.orgGoal.findMany({ orderBy: { order: 'asc' }, include: { workstreams: { include: { workstream: true } } } }),
    db.workstream.findMany({
      where: visibleWorkstreams(user),
      orderBy: { order: 'asc' },
      include: {
        lead: true,
        members: { include: { user: true } },
        goals: { include: { goal: true } },
        posts: { orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }], take: 1, include: { author: true } },
        _count: { select: { posts: true } },
      },
    }),
    can(user, 'tasks:view')
      ? db.task.groupBy({
          by: ['workstreamId'],
          where: { AND: [scopeFilter(user, 'tasks:view'), { status: { not: 'done' } }] },
          _count: { _all: true },
        })
      : [],
  ]);
  const open = (id: string) => openTasks.find((t) => t.workstreamId === id)?._count._all ?? 0;

  return (
    <div className="mx-auto max-w-[1440px]">
      <PageHeader
        title="Workstreams"
        subtitle="What every team is working on, who owns what, and how it ties back to DISCOVER’s goals. Post updates and resources so the whole organisation can see them."
      />

      <Card
        title="DISCOVER’s goals"
        className="mb-5"
        action={can(user, 'goals:edit') ? <GoalsEditor goals={goals.map((g) => ({ id: g.id, title: g.title, description: g.description ?? '' }))} /> : undefined}
      >
        {goals.length === 0 ? (
          <Empty
            title="No goals written down yet"
            hint={can(user, 'goals:edit') ? 'Add the three or four goals the board is working towards; each workstream can then say which it serves.' : 'The board will add the organisation’s goals here.'}
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {goals.map((g, i) => (
              <div key={g.id} className="subcard p-4">
                <p className="text-[11.5px] font-semibold text-accent">Goal {i + 1}</p>
                <p className="mt-1 text-[14px] font-semibold leading-snug text-ink">{g.title}</p>
                {g.description && <p className="mt-1 text-[12.5px] leading-snug text-ink-muted">{g.description}</p>}
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {g.workstreams
                    .filter((w) => workstreams.some((x) => x.id === w.workstreamId))
                    .map((w) => (
                      <span key={w.id} className="inline-flex items-center gap-1.5 rounded-full bg-white px-2 py-0.5 text-[11.5px] text-ink-muted">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: w.workstream.color }} />
                        {w.workstream.name}
                      </span>
                    ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {workstreams.map((w) => {
          const latest = w.posts[0];
          return (
            <Link prefetch={false} key={w.id} href={`/workstreams/${w.key}`} className="card flex flex-col p-5 transition hover:ring-1 hover:ring-line-strong">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: w.color }} />
                <h2 className="text-[16px] font-semibold text-ink">{w.name}</h2>
                {w.restricted && <Pill tone="neutral">Board only</Pill>}
              </div>
              <p className="mt-1.5 text-[13px] leading-snug text-ink-muted">{w.mission ?? w.description ?? 'No mission written yet.'}</p>
              <div className="mt-3 flex items-center gap-2 text-[12.5px] text-ink-muted">
                {w.lead ? (
                  <>
                    <Avatar name={w.lead.name} accent={w.lead.accent} size={22} />
                    <span>Led by {w.lead.name}</span>
                  </>
                ) : (
                  <span className="text-brass">No lead</span>
                )}
                <span className="text-ink-faint">· {w.members.length} people</span>
              </div>
              {w.goals.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {w.goals.map((g) => (
                    <Pill key={g.id} tone="brand">{g.goal.title}</Pill>
                  ))}
                </div>
              )}
              <div className="mt-auto pt-4">
                <div className="flex items-center justify-between border-t border-line pt-3 text-[12.5px]">
                  {can(user, 'tasks:view') && <span className="text-ink-muted">{open(w.id)} open tasks</span>}
                  <span className="text-ink-faint">{w._count.posts} posts</span>
                </div>
                {latest && (
                  <p className="mt-2 truncate text-[12.5px] text-ink">
                    <span className="text-ink-faint">Latest:</span> {latest.title}
                    <span className="text-ink-faint"> · {relativeTime(latest.createdAt)}</span>
                  </p>
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
