import Link from 'next/link';
import { requireCan, can, scopeOf } from '@/lib/authz';
import { db } from '@/lib/db';
import { PageHeader, Card, Pill, Empty, Avatar } from '@/components/ui';
import { TEMPLATE_INFO, type Template } from '@/lib/pages';
import { relativeTime } from '@/lib/format';

/**
 * The page builder's index: every page staff have written, drafts first.
 * Published pages are live at /p/<slug> in the DISCOVER site layout.
 */
export default async function PagesIndex() {
  const user = await requireCan('pages:view');
  const pages = await db.page.findMany({
    orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
    include: { author: true, workstream: true },
  });
  const canWrite = scopeOf(user, 'pages:edit') !== 'none';
  const drafts = pages.filter((p) => p.status === 'draft');
  const live = pages.filter((p) => p.status === 'published');

  const Row = ({ p }: { p: (typeof pages)[number] }) => (
    <Link prefetch={false} href={`/pages/${p.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 hover:bg-panel/60">
      <span className="min-w-[12rem] flex-1">
        <span className="block text-[14.5px] font-semibold text-ink">{p.title}</span>
        <span className="text-[12px] text-ink-faint">
          /p/{p.slug} · updated {relativeTime(p.updatedAt)}
        </span>
      </span>
      {p.workstream && (
        <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-muted">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: p.workstream.color }} />
          {p.workstream.name}
        </span>
      )}
      <Pill tone="neutral">{TEMPLATE_INFO[p.template as Template]?.label ?? p.template}</Pill>
      {p.author && <Avatar name={p.author.name} accent={p.author.accent} size={22} />}
      <Pill tone={p.status === 'published' ? 'ok' : 'warn'}>{p.status === 'published' ? 'Live' : 'Draft'}</Pill>
    </Link>
  );

  return (
    <div className="mx-auto max-w-[1180px]">
      <PageHeader
        title="Pages"
        subtitle="Write a page for a programme or initiative and publish it yourself. Every page uses the DISCOVER layout and colours automatically — no developer needed."
        action={
          canWrite ? (
            <Link prefetch={false} href="/pages/new" className="btn-primary">
              + New page
            </Link>
          ) : undefined
        }
      />

      {pages.length === 0 ? (
        <Empty
          title="No pages yet"
          hint={canWrite ? 'Start with a programme page — say, the mentoring programme or a student chapter.' : 'Pages written by the team will appear here.'}
        />
      ) : (
        <div className="space-y-5">
          {drafts.length > 0 && (
            <Card title={`Drafts — ${drafts.length}`} bodyClass="divide-y divide-line p-0">
              {drafts.map((p) => (
                <Row key={p.id} p={p} />
              ))}
            </Card>
          )}
          {live.length > 0 && (
            <Card title={`Live — ${live.length}`} bodyClass="divide-y divide-line p-0">
              {live.map((p) => (
                <Row key={p.id} p={p} />
              ))}
            </Card>
          )}
        </div>
      )}
      {!can(user, 'pages:publish') && canWrite && (
        <p className="mt-4 text-[12.5px] text-ink-faint">You can write drafts; a board member or officer puts them live.</p>
      )}
    </div>
  );
}
