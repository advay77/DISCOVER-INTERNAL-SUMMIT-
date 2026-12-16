import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCan, can, allows, visibleWorkstreams } from '@/lib/authz';
import { db } from '@/lib/db';
import { PageHeader } from '@/components/ui';
import { PageEditor } from '../PageEditor';

export default async function EditPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireCan('pages:view');
  const { id } = await params;
  const page = await db.page.findUnique({ where: { id }, include: { author: true } });
  if (!page) notFound();
  const [workstreams, events] = await Promise.all([
    db.workstream.findMany({ where: visibleWorkstreams(user), orderBy: { order: 'asc' }, select: { id: true, name: true } }),
    db.event.findMany({ where: { status: { not: 'cancelled' } }, orderBy: { startDate: 'desc' }, take: 50, select: { id: true, name: true } }),
  ]);
  return (
    <div className="mx-auto max-w-[1440px]">
      <Link prefetch={false} href="/pages" className="mb-3 inline-block text-[13px] font-medium text-ink-muted hover:text-brand">← All pages</Link>
      <PageHeader
        title={page.title}
        subtitle={`${page.status === 'published' ? 'Live' : 'Draft'} · /p/${page.slug}${page.author ? ` · written by ${page.author.name}` : ''}`}
      />
      <PageEditor
        page={{
          id: page.id,
          title: page.title,
          slug: page.slug,
          summary: page.summary ?? '',
          template: page.template,
          body: page.body,
          ctaLabel: page.ctaLabel ?? '',
          ctaUrl: page.ctaUrl ?? '',
          workstreamId: page.workstreamId ?? '',
          eventId: page.eventId ?? '',
          status: page.status,
        }}
        workstreams={workstreams}
        events={events}
        canPublish={can(user, 'pages:publish')}
        canEdit={allows(user, 'pages:edit', { ownerId: page.authorId })}
      />
    </div>
  );
}
