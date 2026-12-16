import { NextResponse, type NextRequest } from 'next/server';
import { currentUser } from '@/lib/auth';
import { can } from '@/lib/authz';
import { db } from '@/lib/db';
import { memberWhere, pickFilters } from '@/lib/memberQuery';
import { ROLE_LABEL, SOURCE_LABEL } from '@/lib/members';
import { csv } from '@/lib/csv';

/** The Members page's current filtered view as CSV. Emails only with members:contact. */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  if (!can(user, 'members:view') || !can(user, 'members:export')) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  const filters = pickFilters(Object.fromEntries(req.nextUrl.searchParams.entries()));
  const rows = await db.contact.findMany({
    where: memberWhere(filters),
    orderBy: { name: 'asc' },
    include: { organization: true, roles: { orderBy: { startedAt: 'asc' } } },
  });
  const withEmail = can(user, 'members:contact');
  const body = csv(
    ['Name', ...(withEmail ? ['Email'] : []), 'Title', 'Organisation', 'Current roles', 'History', 'Source', 'Source detail', 'Opted in', 'Tags'],
    rows.map((c) => [
      c.name,
      ...(withEmail ? [c.email ?? ''] : []),
      c.title ?? '',
      c.organization?.name ?? '',
      c.roles.filter((r) => !r.endedAt).map((r) => ROLE_LABEL[r.role] ?? r.role).join('; '),
      c.roles.map((r) => `${ROLE_LABEL[r.role] ?? r.role} ${r.startedAt.getFullYear()}${r.endedAt ? `–${r.endedAt.getFullYear()}` : '–'}`).join('; '),
      SOURCE_LABEL[c.source] ?? c.source,
      c.sourceDetail ?? '',
      c.optIn ? 'Yes' : 'No',
      c.tags ?? '',
    ]),
  );
  await db.auditLog.create({
    data: { actorId: user.id, action: 'members.export', target: `${rows.length} rows ${JSON.stringify(filters)}`.slice(0, 500) },
  });
  return new NextResponse(body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="discover-members.csv"',
    },
  });
}
