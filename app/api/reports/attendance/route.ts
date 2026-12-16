import { NextResponse, type NextRequest } from 'next/server';
import { currentUser } from '@/lib/auth';
import { can, restrictionFilter } from '@/lib/authz';
import { db } from '@/lib/db';
import { attendanceByEvent } from '@/lib/reports';
import { csv } from '@/lib/csv';

/** Attendance per event for one year — aggregate figures only, no personal data. */
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  if (!can(user, 'reports:view') || !can(user, 'attendees:export')) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  const y = Number(req.nextUrl.searchParams.get('year'));
  const year = Number.isInteger(y) && y >= 2015 && y <= 2100 ? y : new Date().getFullYear();
  const rows = await attendanceByEvent(year, restrictionFilter(user));
  const body = csv(
    ['Event', 'Kind', 'Date', 'Registered', 'Confirmed', 'Attended', 'Organisations', 'Opted in'],
    rows.map((r) => [r.name, r.kind, r.startDate.toISOString().slice(0, 10), r.registered, r.confirmed, r.attended, r.organisations, r.optedIn]),
  );
  await db.auditLog.create({ data: { actorId: user.id, action: 'reports.attendance', target: String(year) } });
  return new NextResponse(body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="discover-attendance-${year}.csv"`,
    },
  });
}
