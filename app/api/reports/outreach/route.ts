import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { can } from '@/lib/authz';
import { db } from '@/lib/db';
import { outreachList } from '@/lib/reports';
import { csv } from '@/lib/csv';

/** The opted-in past attendees who are not members yet. Emails need members:contact. */
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  if (!can(user, 'reports:view') || !can(user, 'members:export')) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  const rows = await outreachList();
  const withEmail = can(user, 'members:contact');
  const body = csv(
    ['Name', ...(withEmail ? ['Email'] : []), 'Organisation', 'Events attended or registered', 'Last event', 'Opted in on'],
    rows.map((c) => [
      c.name,
      ...(withEmail ? [c.email ?? ''] : []),
      c.organization?.name ?? '',
      c.registrations.length,
      c.registrations[0]?.event?.name ?? '',
      c.optInAt ? c.optInAt.toISOString().slice(0, 10) : '',
    ]),
  );
  await db.auditLog.create({ data: { actorId: user.id, action: 'reports.outreach', target: `${rows.length} rows` } });
  return new NextResponse(body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="discover-outreach-list.csv"',
    },
  });
}
