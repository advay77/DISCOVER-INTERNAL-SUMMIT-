import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCan, can, scopeOf, scopeFilter, allows } from '@/lib/authz';
import { db } from '@/lib/db';
import { Card, Avatar, Pill, Empty, StatusPill } from '@/components/ui';
import { dueLabel, relativeTime } from '@/lib/format';
import { Markdown } from '@/components/Markdown';
import { PostComposer, PostActions } from './Posts';
import { HubSettings } from './HubSettings';

const KIND: Record<string, { label: string; tone: string }> = {
  update: { label: 'Update', tone: 'brand' },
  resource: { label: 'Resource', tone: 'ok' },
  decision: { label: 'Decision', tone: 'warn' },
};

export default async function WorkstreamPage({ params }: { params: Promise<{ key: string }> }) {
  const user = await requireCan('team:view');
  const { key } = await params;
  const ws = await db.workstream.findUnique({
    where: { key },
    include: {
      lead: true,
      members: { include: { user: true } },
      goals: { include: { goal: true } },
    },
  });
  if (!ws) notFound();
  if (ws.restricted && scopeOf(user, 'finance:view') === 'none') notFound();

  const [posts, tasks, goals, pages] = await Promise.all([
    db.workstreamPost.findMany({
      where: { workstreamId: ws.id },
      orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
      take: 60,
      include: { author: true, goal: true },
    }),
    can(user, 'tasks:view')
      ? db.task.findMany({
          where: { AND: [scopeFilter(user, 'tasks:view'), { workstreamId: ws.id, status: { not: 'done' } }] },
          orderBy: [{ dueDate: 'asc' }],
          include: { owner: true },
          take: 200,
        })
      : [],
    db.orgGoal.findMany({ orderBy: { order: 'asc' } }),
    db.page.findMany({ where: { workstreamId: ws.id, status: 'published' }, select: { slug: true, title: true } }),
  ]);

  const canPost = allows(user, 'updates:write', { workstreamId: ws.id, workstream: ws });
  const canSettings = ws.leadId === user.id || can(user, 'goals:edit');
  const resources = posts.filter((p) => p.kind === 'resource');
  const feed = posts.filter((p) => p.kind !== 'resource');

  // Who owns what: open tasks grouped by owner, unowned last.
  const byOwner = new Map<string, { name: string; accent: string; tasks: (typeof tasks)[number][] }>();
  for (const t of tasks) {
    const k = t.owner?.id ?? '__none__';
    if (!byOwner.has(k)) byOwner.set(k, { name: t.owner?.name ?? 'Nobody yet', accent: t.owner?.accent ?? '#8F8F89', tasks: [] });
    byOwner.get(k)!.tasks.push(t);
  }
  const owners = Array.from(byOwner.entries()).sort(([a], [b]) => (a === '__none__' ? 1 : b === '__none__' ? -1 : 0));

  return (
    <div className="mx-auto max-w-[1440px]">
      <Link prefetch={false} href="/workstreams" className="mb-3 inline-block text-[13px] font-medium text-ink-muted hover:text-brand">← All workstreams</Link>

      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 max-w-3xl">
            <p className="flex items-center gap-2 text-[12.5px] font-medium text-ink-faint">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: ws.color }} /> Workstream
            </p>
            <h1 className="display mt-2 text-[30px] leading-tight text-ink sm:text-[34px]">{ws.name}</h1>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">{ws.mission ?? ws.description ?? 'No mission written yet.'}</p>
          </div>
          {canSettings && (
            <HubSettings
              workstreamId={ws.id}
              mission={ws.mission ?? ''}
              goals={goals.map((g) => ({ id: g.id, title: g.title }))}
              selected={ws.goals.map((g) => g.goalId)}
            />
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
          <span className="flex items-center gap-2 text-[13px]">
            {ws.lead ? (
              <>
                <Avatar name={ws.lead.name} accent={ws.lead.accent} size={26} />
                <span><span className="text-ink-faint">Lead</span> <span className="font-medium text-ink">{ws.lead.name}</span></span>
              </>
            ) : (
              <span className="text-brass">No lead yet</span>
            )}
          </span>
          <span className="flex -space-x-1.5">
            {ws.members.slice(0, 12).map((m) => (
              <Avatar key={m.id} name={m.user.name} accent={m.user.accent} size={26} ring />
            ))}
          </span>
          <span className="text-[12.5px] text-ink-faint">{ws.members.length} people</span>
        </div>
        {ws.goals.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] text-ink-faint">Serves:</span>
            {ws.goals.map((g) => (
              <Pill key={g.id} tone="brand">{g.goal.title}</Pill>
            ))}
          </div>
        )}
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0 space-y-5">
          <Card title="Updates and decisions">
            {canPost && <PostComposer workstreamId={ws.id} goals={goals.map((g) => ({ id: g.id, title: g.title }))} />}
            {feed.length === 0 ? (
              <Empty title="Nothing posted yet" hint={canPost ? 'Share what the team is working on this month.' : 'Updates from this team will appear here.'} />
            ) : (
              <ul className="mt-4 space-y-3">
                {feed.map((p) => (
                  <li key={p.id} className="subcard p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Pill tone={KIND[p.kind]?.tone ?? 'neutral'}>{KIND[p.kind]?.label ?? p.kind}</Pill>
                      {p.pinned && <Pill tone="navy">Pinned</Pill>}
                      {p.goal && <span className="text-[11.5px] text-ink-faint">→ {p.goal.title}</span>}
                    </div>
                    <p className="mt-2 text-[14.5px] font-semibold text-ink">{p.title}</p>
                    {p.body && <Markdown source={p.body} className="page-prose mt-1 text-[13.5px] leading-relaxed" />}
                    {p.link && (
                      <a href={p.link} target="_blank" rel="noreferrer noopener" className="mt-1 inline-block text-[12.5px] font-medium text-brand hover:underline">
                        Open link ↗
                      </a>
                    )}
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-faint">
                      <span className="flex items-center gap-1.5">
                        {p.author && <Avatar name={p.author.name} accent={p.author.accent} size={18} />}
                        {p.author?.name ?? 'Someone'} · {relativeTime(p.createdAt)}
                      </span>
                      <PostActions
                        postId={p.id}
                        pinned={p.pinned}
                        canPin={canPost}
                        canDelete={p.authorId === user.id || scopeOf(user, 'updates:write') === 'all'}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-5">
          {can(user, 'tasks:view') && (
            <Card
              title={`Who owns what — ${tasks.length} open`}
              action={
                <Link prefetch={false} href={`/tasks?ws=${ws.id}`} className="text-[13px] font-semibold text-brand hover:underline">Tasks →</Link>
              }
            >
              {owners.length === 0 ? (
                <p className="text-[13px] text-ink-faint">No open tasks.</p>
              ) : (
                <div className="space-y-4">
                  {owners.map(([id, o]) => (
                    <div key={id}>
                      <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                        <Avatar name={o.name} accent={o.accent} size={20} />
                        {o.name}
                        <span className="font-normal text-ink-faint">· {o.tasks.length}</span>
                      </p>
                      <ul className="mt-1.5 space-y-1 pl-7">
                        {o.tasks.slice(0, 5).map((t) => {
                          const due = dueLabel(t.dueDate);
                          return (
                            <li key={t.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <Link prefetch={false} href={`/tasks/${t.id}`} className="min-w-[10rem] flex-1 truncate text-[12.5px] text-ink-muted hover:text-brand">{t.title}</Link>
                              <StatusPill status={t.status} />
                              <Pill tone={due.tone}>{due.text}</Pill>
                            </li>
                          );
                        })}
                        {o.tasks.length > 5 && <li className="text-[12px] text-ink-faint">+{o.tasks.length - 5} more</li>}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          <Card title={`Resources — ${resources.length}`}>
            {resources.length === 0 ? (
              <p className="text-[13px] text-ink-faint">Templates, guides and links the team uses. Post one as a “Resource”.</p>
            ) : (
              <ul className="space-y-2.5">
                {resources.map((r) => (
                  <li key={r.id} className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      {r.link ? (
                        <a href={r.link} target="_blank" rel="noreferrer noopener" className="block truncate text-[13.5px] font-medium text-brand hover:underline">{r.title} ↗</a>
                      ) : (
                        <span className="block text-[13.5px] font-medium text-ink">{r.title}</span>
                      )}
                      {r.body && <span className="block text-[12px] text-ink-muted">{r.body}</span>}
                    </span>
                    <PostActions postId={r.id} pinned={r.pinned} canPin={false} canDelete={r.authorId === user.id || scopeOf(user, 'updates:write') === 'all'} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {pages.length > 0 && (
            <Card title="Public pages">
              <ul className="space-y-1.5">
                {pages.map((p) => (
                  <li key={p.slug}>
                    <a href={`/p/${p.slug}`} target="_blank" rel="noreferrer" className="text-[13.5px] font-medium text-brand hover:underline">{p.title} ↗</a>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
