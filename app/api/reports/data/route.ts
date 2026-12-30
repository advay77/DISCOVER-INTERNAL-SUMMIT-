import { NextResponse, type NextRequest } from 'next/server';
import { currentUser } from '@/lib/auth';
import { can, restrictionFilter } from '@/lib/authz';
import { db } from '@/lib/db';
import { csv } from '@/lib/csv';
import { DATASETS } from '@/lib/datasets';
import { ASSOCIATION_LABEL, ROLE_LABEL, SOURCE_LABEL } from '@/lib/members';
import { engagement, yearRange } from '@/lib/reports';

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : '');

/** The downloads on Reports that have no older route of their own. */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  const set = DATASETS.find((d) => d.key === req.nextUrl.searchParams.get('set'));
  if (!set) return NextResponse.json({ error: 'unknown dataset' }, { status: 404 });
  if (!can(user, 'reports:view') || !can(user, set.capability)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const y = Number(req.nextUrl.searchParams.get('year'));
  const year = Number.isInteger(y) && y >= 2015 && y <= 2100 ? y : new Date().getFullYear();
  const restriction = restrictionFilter(user);

  let header: string[];
  let rows: unknown[][];
  if (set.key === 'roles') {
    const email = can(user, 'members:contact');
    const data = await db.contactRole.findMany({
      orderBy: [{ contact: { name: 'asc' } }, { startedAt: 'asc' }],
      include: { contact: { select: { name: true, email, organization: { select: { name: true } } } }, event: { select: { name: true } } },
    });
    header = ['Name', ...(email ? ['Email'] : []), 'Organisation', 'Role', 'From', 'Until', 'Event'];
    rows = data.map((r) => [r.contact.name, ...(email ? [r.contact.email ?? ''] : []), r.contact.organization?.name ?? '', ROLE_LABEL[r.role] ?? r.role, day(r.startedAt), day(r.endedAt), r.event?.name ?? '']);
  } else if (set.key === 'companies') {
    const data = await db.organization.findMany({ orderBy: { name: 'asc' }, include: { associations: { orderBy: { startedAt: 'asc' } }, _count: { select: { contacts: true } } } });
    header = ['Company', 'Kind', 'Member now', 'Member since', 'History', 'People linked'];
    rows = data.map((o) => [
      o.name, o.kind, o.isMember ? 'Yes' : 'No', day(o.memberSince),
      o.associations.map((a) => `${ASSOCIATION_LABEL[a.kind] ?? a.kind} ${day(a.startedAt)} to ${a.endedAt ? day(a.endedAt) : 'now'}`).join('; '),
      o._count.contacts,
    ]);
  } else if (set.key === 'registrations') {
    const email = can(user, 'attendees:contact');
    const data = await db.attendee.findMany({
      where: { event: { is: { AND: [{ startDate: yearRange(year) }, ...(restriction ? [restriction as any] : [])] } } },
      orderBy: [{ event: { startDate: 'asc' } }, { name: 'asc' }],
      include: { event: { select: { name: true, startDate: true } } },
    });
    header = ['Event', 'Date', 'Name', ...(email ? ['Email'] : []), 'Company', 'Ticket', 'Status', 'Attended', 'Opted in', 'Heard through'];
    rows = data.map((a) => [
      a.event?.name ?? '', day(a.event?.startDate), a.name, ...(email ? [a.email ?? ''] : []), a.company ?? '', a.ticketType, a.status,
      a.attended ? 'Yes' : 'No', a.optIn ? 'Yes' : 'No', a.source ? SOURCE_LABEL[a.source] ?? a.source : '',
    ]);
  } else if (set.key === 'engagement') {
    const e = await engagement(year, restriction, { id: '__none__' }, null);
    header = ['Name', 'Organisation', `Events attended in ${year}`, 'Came back'];
    rows = e.people.map((p) => [p.name, p.org ?? '', p.events, p.returning ? 'Yes' : 'No']);
  } else {
    return NextResponse.json({ error: 'unknown dataset' }, { status: 404 });
  }

  await db.auditLog.create({ data: { actorId: user.id, action: `reports.${set.key}`, target: `${rows.length} rows${set.yearly ? ` ${year}` : ''}` } });
  return new NextResponse(csv(header, rows), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="discover-${set.key}${set.yearly ? `-${year}` : ''}.csv"`,
    },
  });
}
