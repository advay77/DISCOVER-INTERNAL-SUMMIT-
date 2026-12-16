import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCan, can } from '@/lib/authz';
import { db } from '@/lib/db';
import { Card, Pill, Empty } from '@/components/ui';
import { ROLE_LABEL, ROLE_TONE, SOURCE_LABEL, splitTags } from '@/lib/members';
import { longDate } from '@/lib/format';
import { ContactForm } from '../ContactForm';
import { RoleHistory } from './RoleHistory';

export default async function MemberDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireCan('members:view');
  const { id } = await params;
  const [contact, orgs] = await Promise.all([
    db.contact.findUnique({
      where: { id },
      include: {
        organization: true,
        user: { select: { id: true, name: true } },
        roles: { orderBy: { startedAt: 'desc' }, include: { event: { select: { id: true, name: true } } } },
        registrations: { orderBy: { event: { startDate: 'desc' } }, include: { event: { select: { id: true, name: true, startDate: true } } } },
      },
    }),
    db.organization.findMany({ orderBy: { name: 'asc' }, select: { name: true } }),
  ]);
  if (!contact) notFound();
  const showEmail = can(user, 'members:contact');
  const canEdit = can(user, 'members:edit');
  const currentRoles = contact.roles.filter((r) => !r.endedAt);

  return (
    <div className="mx-auto max-w-[1180px]">
      <Link prefetch={false} href="/members" className="mb-3 inline-block text-[13px] font-medium text-ink-muted hover:text-brand">← Members</Link>

      <section className="card flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
        <div className="min-w-0">
          <h1 className="display text-[30px] leading-tight text-ink">{contact.name}</h1>
          <p className="mt-1 text-[13.5px] text-ink-muted">
            {[contact.title, contact.organization?.name].filter(Boolean).join(' · ') || 'No title or organisation yet'}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {currentRoles.length === 0 && <Pill tone="neutral">No current role</Pill>}
            {currentRoles.map((r) => (
              <Pill key={r.id} tone={ROLE_TONE[r.role] ?? 'neutral'}>
                {ROLE_LABEL[r.role] ?? r.role} now
              </Pill>
            ))}
            {contact.optIn ? <Pill tone="ok">Opted in</Pill> : <Pill tone="neutral" dot={false}>Not opted in</Pill>}
            {contact.organization?.isMember && <Pill tone="brand">Member organisation</Pill>}
          </div>
        </div>
        {canEdit && (
          <ContactForm
            orgs={orgs.map((o) => o.name)}
            showEmail={showEmail}
            contact={{
              id: contact.id,
              name: contact.name,
              email: showEmail ? contact.email ?? '' : '',
              title: contact.title ?? '',
              organization: contact.organization?.name ?? '',
              source: contact.source,
              sourceDetail: contact.sourceDetail ?? '',
              optIn: contact.optIn,
              tags: contact.tags ?? '',
              notes: contact.notes ?? '',
            }}
          />
        )}
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Card title="Connection over time">
          <RoleHistory
            contactId={contact.id}
            canEdit={canEdit}
            roles={contact.roles.map((r) => ({
              id: r.id,
              role: r.role,
              startedAt: r.startedAt.toISOString(),
              endedAt: r.endedAt?.toISOString() ?? null,
              note: r.note,
              event: r.event,
            }))}
          />
        </Card>

        <div className="min-w-0 space-y-5">
          <Card title="Details">
            <dl className="space-y-3 text-[13.5px]">
              {showEmail && (
                <div>
                  <dt className="label">Email</dt>
                  <dd className="mt-0.5">{contact.email ?? '—'}</dd>
                </div>
              )}
              <div>
                <dt className="label">Found DISCOVER through</dt>
                <dd className="mt-0.5">
                  {SOURCE_LABEL[contact.source] ?? contact.source}
                  {contact.sourceDetail && <span className="text-ink-muted"> — {contact.sourceDetail}</span>}
                </dd>
              </div>
              <div>
                <dt className="label">In the database since</dt>
                <dd className="mt-0.5">{longDate(contact.createdAt)}</dd>
              </div>
              {contact.optInAt && (
                <div>
                  <dt className="label">Opted in</dt>
                  <dd className="mt-0.5">{longDate(contact.optInAt)}</dd>
                </div>
              )}
              {contact.user && (
                <div>
                  <dt className="label">DISCOVER OS account</dt>
                  <dd className="mt-0.5">
                    <Link prefetch={false} href={`/profile/${contact.user.id}`} className="text-brand hover:underline">{contact.user.name}</Link>
                  </dd>
                </div>
              )}
              {splitTags(contact.tags).length > 0 && (
                <div>
                  <dt className="label">Tags</dt>
                  <dd className="mt-1 flex flex-wrap gap-1.5">
                    {splitTags(contact.tags).map((t) => (
                      <Link prefetch={false} key={t} href={`/members?tag=${encodeURIComponent(t)}`} className="rounded-full bg-panel px-2.5 py-0.5 text-[12px] text-ink-muted hover:text-brand">#{t}</Link>
                    ))}
                  </dd>
                </div>
              )}
              {contact.notes && (
                <div>
                  <dt className="label">Notes</dt>
                  <dd className="mt-0.5 whitespace-pre-wrap text-ink-muted">{contact.notes}</dd>
                </div>
              )}
            </dl>
          </Card>

          <Card title={`Event registrations — ${contact.registrations.length}`} bodyClass="divide-y divide-line p-0">
            {contact.registrations.length === 0 ? (
              <div className="p-5">
                <Empty title="No registrations" hint="Registrations with this email are linked here automatically." />
              </div>
            ) : (
              contact.registrations.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span className="min-w-0">
                    {r.event ? (
                      <Link prefetch={false} href={`/events/${r.event.id}`} className="block truncate text-[13.5px] font-medium text-ink hover:text-brand">{r.event.name}</Link>
                    ) : (
                      <span className="text-[13.5px] text-ink">Unassigned event</span>
                    )}
                    {r.event && <span className="text-[12px] text-ink-faint">{longDate(r.event.startDate)}</span>}
                  </span>
                  <Pill tone={r.attended ? 'ok' : 'neutral'}>{r.attended ? 'Attended' : r.status}</Pill>
                </div>
              ))
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
