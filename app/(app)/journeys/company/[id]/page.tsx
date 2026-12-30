import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireCan, can, restrictionFilter } from '@/lib/authz';
import { db } from '@/lib/db';
import { Avatar, Card, Empty, Pill } from '@/components/ui';
import { AxisLabels, Lifeline, makeAxis } from '@/components/Lifeline';
import { loadCompanies } from '@/lib/journeys';
import { duration, monthYear, served, spell } from '@/lib/stages';
import { ASSOCIATION_LABEL, ROLE_LABEL, ROLE_TONE } from '@/lib/members';
import { OrgEditor } from '../../../members/OrgEditor';
import { AssociationHistory } from './AssociationHistory';

/** One company's history with DISCOVER, and the people who connect the two. */
export default async function CompanyJourney({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireCan('journeys:view');
  const { id } = await params;
  const canEdit = can(user, 'members:edit');
  const seesNotes = can(user, 'members:view');
  const [[c], rows, org] = await Promise.all([
    loadCompanies(id),
    db.organizationRole.findMany({
      where: { organizationId: id },
      orderBy: { startedAt: 'desc' },
      select: { id: true, kind: true, startedAt: true, endedAt: true, note: seesNotes },
    }),
    canEdit ? db.organization.findUnique({ where: { id } }) : null,
  ]);
  if (!c) notFound();

  // Sponsorships are matched on the company name. No amounts are read here.
  const name = c.name.trim().toLowerCase();
  const sponsored = can(user, 'sponsors:view')
    ? (
        await db.sponsor.findMany({
          where: { AND: [(restrictionFilter(user) ?? {}) as any, { status: { in: ['Confirmed', 'Paid'] } }] },
          select: { id: true, company: true, event: { select: { id: true, name: true, startDate: true } } },
        })
      ).filter((s) => s.company.trim().toLowerCase() === name)
    : [];

  const now = new Date();
  const axis = makeAxis([c.since]);
  const current = Array.from(new Set(c.spans.filter((s) => !s.to).map((s) => s.role)));
  // A membership entered before history existed has a line but no row yet.
  const implied = c.spans.find((s) => s.id.startsWith('since-'));

  return (
    <div className="mx-auto max-w-[1080px]">
      <Link prefetch={false} href="/journeys?view=companies" className="mb-2 inline-flex min-h-[40px] items-center text-[13px] font-medium text-ink-muted hover:text-brand">Back to companies</Link>

      <section className="card p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-4">
          <div className="min-w-0">
            <h1 className="display break-words text-[28px] leading-tight text-ink sm:text-[32px]">{c.name}</h1>
            <p className="mt-1 text-[14px] capitalize text-ink-muted">{c.kind}</p>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {current.map((k) => <Pill key={k} tone="brand" dot={false}>{ASSOCIATION_LABEL[k] ?? k}</Pill>)}
              {current.length === 0 && <Pill dot={false}>No current association</Pill>}
              {org && (
                <OrgEditor
                  org={{ id: org.id, name: org.name, kind: org.kind, isMember: org.isMember, memberSince: org.memberSince?.toISOString().slice(0, 10) ?? '', notes: org.notes ?? '' }}
                />
              )}
            </div>
          </div>
          {c.since && (
            <div className="sm:text-right">
              <p className="display text-[26px] leading-tight text-ink">{duration(served(c.spans, now).ms)}</p>
              <p className="text-[13px] text-ink-muted">{spell(c.spans, c.since, c.until, now)}</p>
            </div>
          )}
        </div>
        {c.since && (
          <div className="mt-7">
            <AxisLabels axis={axis} />
            <Lifeline spans={c.spans} axis={axis} labels={ASSOCIATION_LABEL} />
          </div>
        )}
      </section>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
        <Card title="Association over time">
          <AssociationHistory
            organizationId={c.id}
            canEdit={canEdit}
            rows={[
              ...(implied ? [{ id: implied.id, kind: 'member', from: monthYear(implied.from), to: null, note: null, fixed: true }] : []),
              ...rows.map((r) => ({
                id: r.id,
                kind: r.kind,
                from: monthYear(r.startedAt),
                to: r.endedAt ? monthYear(r.endedAt) : null,
                note: (r as { note?: string | null }).note ?? null,
                fixed: false,
              })),
            ]}
          />
          {sponsored.length > 0 && (
            <div className="mt-6 border-t border-line pt-4">
              <h3 className="mb-1 text-[13px] font-semibold text-ink">Events sponsored</h3>
              <ul className="divide-y divide-line">
                {sponsored.map((s) => (
                  <li key={s.id} className="py-2 text-[13.5px] text-ink">
                    {s.event ? <Link prefetch={false} href={`/events/${s.event.id}`} className="hover:text-brand">{s.event.name}, {monthYear(s.event.startDate)}</Link> : 'Event not set'}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card title="Their people at DISCOVER" bodyClass="px-5 pb-3">
          {c.people.length === 0 ? (
            <div className="pb-2"><Empty title="Nobody linked yet" hint="People appear here when their record names this company." /></div>
          ) : (
            <ul className="divide-y divide-line">
              {c.people.map((p) => (
                <li key={p.id}>
                  <Link prefetch={false} href={`/journeys/${p.id}`} className="flex items-center gap-3 py-3 hover:text-brand">
                    <Avatar name={p.name} size={32} />
                    <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{p.name}</span>
                    <span className="flex flex-wrap justify-end gap-1">
                      {Array.from(new Set(p.now)).map((r) => <Pill key={r} tone={ROLE_TONE[r] ?? 'neutral'} dot={false}>{ROLE_LABEL[r] ?? r}</Pill>)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
