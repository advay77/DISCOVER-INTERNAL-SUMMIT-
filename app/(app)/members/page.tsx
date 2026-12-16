import Link from 'next/link';
import clsx from 'clsx';
import { requireCan, can } from '@/lib/authz';
import { db } from '@/lib/db';
import { PageHeader, Card, Pill, StatTile, Empty } from '@/components/ui';
import { IconMembers, IconCheck, IconTeam, IconSponsor } from '@/components/icons';
import { CONTACT_ROLES, ROLE_LABEL, ROLE_TONE, SOURCES, SOURCE_LABEL, splitTags } from '@/lib/members';
import { memberWhere, pickFilters } from '@/lib/memberQuery';
import { shortDate } from '@/lib/format';
import { ContactForm } from './ContactForm';
import { OrgEditor } from './OrgEditor';

/**
 * The membership database: everyone connected to DISCOVER — students,
 * attendees, members, volunteers, speakers, sponsor contacts — and how that
 * connection changed over time. Filters are plain query-string fields, so a
 * filtered view can be bookmarked or shared, and Export downloads exactly it.
 */
export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireCan('members:view');
  const sp = await searchParams;
  const view = sp.view === 'orgs' ? 'orgs' : 'people';
  const f = pickFilters(sp);
  const showEmail = can(user, 'members:contact');
  const canEdit = can(user, 'members:edit');

  const [contacts, orgs, totals] = await Promise.all([
    db.contact.findMany({
      where: memberWhere(f),
      orderBy: { name: 'asc' },
      take: 500,
      include: { organization: true, roles: { orderBy: { startedAt: 'asc' } } },
    }),
    db.organization.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { contacts: true } } } }),
    Promise.all([
      db.contact.count(),
      db.contactRole.groupBy({ by: ['role'], where: { endedAt: null }, _count: { _all: true } }),
      db.contact.count({ where: { optIn: true } }),
      db.organization.count({ where: { isMember: true } }),
    ]),
  ]);
  const [total, currentByRole, optedIn, memberOrgs] = totals;
  const current = (r: string) => currentByRole.find((x) => x.role === r)?._count._all ?? 0;

  const qs = new URLSearchParams(
    Object.entries(f).filter(([, v]) => v) as [string, string][],
  ).toString();
  const filtered = !!qs;

  return (
    <div className="mx-auto max-w-[1440px]">
      <PageHeader
        title="Members"
        subtitle="Everyone connected to DISCOVER and how that has changed over time — from student to volunteer to member. Filter to find a group to reach out to."
        action={canEdit ? <ContactForm orgs={orgs.map((o) => o.name)} showEmail={showEmail} /> : undefined}
      />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile value={total} label="People in the database" tone="navy" icon={<IconMembers size={17} />} />
        <StatTile value={current('member')} label="Current members" tone="brand" icon={<IconCheck size={17} />} />
        <StatTile value={current('volunteer')} label="Active volunteers" tone="ok" icon={<IconTeam size={17} />} />
        <StatTile value={optedIn} label="Opted in to hear from us" tone="warn" icon={<IconSponsor size={17} />} hint={`${memberOrgs} member orgs`} />
      </div>

      <div className="chip-row mb-4 flex gap-2">
        {(['people', 'orgs'] as const).map((v) => (
          <Link
            prefetch={false}
            key={v}
            href={v === 'people' ? '/members' : '/members?view=orgs'}
            className={clsx(
              'rounded-full px-3.5 py-1.5 text-[13px] font-medium',
              view === v ? 'bg-navy font-semibold text-white' : 'bg-white text-ink-muted shadow-card hover:text-ink',
            )}
          >
            {v === 'people' ? 'People' : `Organisations — ${orgs.length}`}
          </Link>
        ))}
      </div>

      {view === 'orgs' ? (
        <Card title="Organisations" bodyClass="p-0">
          {orgs.length === 0 ? (
            <div className="p-5">
              <Empty title="No organisations yet" hint="They are added as people are entered with a company or school." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px]">
                <thead className="border-y border-line">
                  <tr>
                    <th className="th">Name</th>
                    <th className="th">Kind</th>
                    <th className="th">People</th>
                    <th className="th">Member</th>
                    {canEdit && <th className="th w-px" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {orgs.map((o) => (
                    <tr key={o.id}>
                      <td className="td font-medium text-ink">
                        <Link prefetch={false} href={`/members?org=${o.id}`} className="hover:text-brand">{o.name}</Link>
                      </td>
                      <td className="td capitalize text-ink-muted">{o.kind}</td>
                      <td className="td">{o._count.contacts}</td>
                      <td className="td">
                        {o.isMember ? <Pill tone="ok">Since {o.memberSince ? shortDate(o.memberSince) + ' ' + o.memberSince.getFullYear() : '—'}</Pill> : <span className="text-ink-faint">No</span>}
                      </td>
                      {canEdit && (
                        <td className="td text-right">
                          <OrgEditor
                            org={{ id: o.id, name: o.name, kind: o.kind, isMember: o.isMember, memberSince: o.memberSince?.toISOString().slice(0, 10) ?? '', notes: o.notes ?? '' }}
                          />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <section className="card overflow-hidden">
          {/* A plain GET form: filters live in the URL, so a view can be shared. */}
          <form method="get" className="grid gap-2 border-b border-line p-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_repeat(4,1fr)_auto] sm:p-5">
            <input name="q" defaultValue={f.q ?? ''} placeholder="Search name, email, company" className="input" aria-label="Search" />
            <select name="role" defaultValue={f.role ?? ''} className="input" aria-label="Role">
              <option value="">Any role</option>
              {CONTACT_ROLES.map((r) => (
                <option key={r} value={r}>{ROLE_LABEL[r]}</option>
              ))}
            </select>
            <select name="current" defaultValue={f.current ?? ''} className="input" aria-label="Current or ever">
              <option value="">Ever held it</option>
              <option value="1">Holds it now</option>
            </select>
            <select name="source" defaultValue={f.source ?? ''} className="input" aria-label="Source">
              <option value="">Any source</option>
              {SOURCES.map((s) => (
                <option key={s} value={s}>{SOURCE_LABEL[s]}</option>
              ))}
            </select>
            <select name="optin" defaultValue={f.optin ?? ''} className="input" aria-label="Opt-in">
              <option value="">Opted in or not</option>
              <option value="1">Opted in only</option>
            </select>
            <div className="flex gap-2">
              <button className="btn-primary">Filter</button>
              {filtered && (
                <Link prefetch={false} href="/members" className="btn-ghost">Clear</Link>
              )}
            </div>
            {f.org && <input type="hidden" name="org" value={f.org} />}
            {f.tag && <input type="hidden" name="tag" value={f.tag} />}
          </form>

          <header className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 sm:px-5">
            <p className="text-[12.5px] text-ink-muted">
              {contacts.length} {contacts.length === 1 ? 'person' : 'people'}
              {filtered ? ' match' : ''}
              {f.org && ` · ${orgs.find((o) => o.id === f.org)?.name ?? 'organisation'}`}
              {f.tag && ` · tagged “${f.tag}”`}
            </p>
            {can(user, 'members:export') && contacts.length > 0 && (
              <a href={`/api/members/export${qs ? `?${qs}` : ''}`} className="btn-ghost btn-sm">
                Export this list (CSV)
              </a>
            )}
          </header>

          {contacts.length === 0 ? (
            <div className="p-5">
              <Empty
                title={filtered ? 'Nobody matches those filters' : 'The database is empty'}
                hint={filtered ? 'Loosen a filter or clear them.' : 'Add people by hand, or they appear automatically when someone registers for an event with an email.'}
              />
            </div>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[820px]">
                <thead className="border-y border-line">
                  <tr>
                    <th className="th">Name</th>
                    <th className="th">Organisation</th>
                    {showEmail && <th className="th">Email</th>}
                    <th className="th">Connection over time</th>
                    <th className="th">Source</th>
                    <th className="th">Opted in</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {contacts.map((c) => (
                    <tr key={c.id} className="hover:bg-panel/60">
                      <td className="td">
                        <Link prefetch={false} href={`/members/${c.id}`} className="font-medium text-ink hover:text-brand">
                          {c.name}
                        </Link>
                        {splitTags(c.tags).length > 0 && (
                          <span className="mt-0.5 flex flex-wrap gap-1">
                            {splitTags(c.tags).map((t) => (
                              <Link prefetch={false} key={t} href={`/members?tag=${encodeURIComponent(t)}`} className="text-[11px] text-ink-faint hover:text-brand">
                                #{t}
                              </Link>
                            ))}
                          </span>
                        )}
                      </td>
                      <td className="td text-ink-muted">{c.organization?.name ?? '—'}</td>
                      {showEmail && <td className="td text-[12.5px] text-ink-muted">{c.email ?? '—'}</td>}
                      <td className="td">
                        <span className="flex flex-wrap items-center gap-1">
                          {/* One chip per distinct role, oldest first: the journey reads left to right. */}
                          {Array.from(new Map(c.roles.map((r) => [r.role, r])).values()).map((r, i, arr) => (
                            <span key={r.id} className="inline-flex items-center gap-1">
                              <Pill tone={r.endedAt ? 'neutral' : ROLE_TONE[r.role] ?? 'neutral'} dot={!r.endedAt}>
                                {ROLE_LABEL[r.role] ?? r.role} {r.startedAt.getFullYear()}
                              </Pill>
                              {i < arr.length - 1 && <span className="text-ink-faint">›</span>}
                            </span>
                          ))}
                        </span>
                      </td>
                      <td className="td text-[12.5px] text-ink-muted">{SOURCE_LABEL[c.source] ?? c.source}</td>
                      <td className="td text-[13px]">{c.optIn ? <span className="font-medium text-forest">Yes</span> : <span className="text-ink-faint">No</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {!showEmail && (
        <p className="mt-4 text-[12.5px] text-ink-faint">Email addresses are personal data and are not part of your access.</p>
      )}
    </div>
  );
}
