import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireCan, scopeOf, can, visibleWorkstreams } from '@/lib/authz';
import { db } from '@/lib/db';
import { PageHeader } from '@/components/ui';
import { PageEditor } from '../PageEditor';

export default async function NewPage() {
  const user = await requireCan('pages:view');
  if (scopeOf(user, 'pages:edit') === 'none') redirect('/no-access?c=pages:edit');
  const [workstreams, events] = await Promise.all([
    db.workstream.findMany({ where: visibleWorkstreams(user), orderBy: { order: 'asc' }, select: { id: true, name: true } }),
    db.event.findMany({ where: { status: { not: 'cancelled' } }, orderBy: { startDate: 'desc' }, take: 50, select: { id: true, name: true } }),
  ]);
  return (
    <div className="mx-auto max-w-[1440px]">
      <Link prefetch={false} href="/pages" className="mb-3 inline-block text-[13px] font-medium text-ink-muted hover:text-brand">← All pages</Link>
      <PageHeader title="New page" subtitle="Pick a template, write, save as a draft. Publishing puts it live at /p/<address>." />
      <PageEditor
        page={{ title: '', slug: '', summary: '', template: 'program', body: '', ctaLabel: '', ctaUrl: '', workstreamId: '', eventId: '', status: 'draft' }}
        workstreams={workstreams}
        events={events}
        canPublish={can(user, 'pages:publish')}
        canEdit
      />
    </div>
  );
}
