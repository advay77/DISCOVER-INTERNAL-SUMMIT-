import 'server-only';
import { db } from './db';

/**
 * The figures DISCOVER keeps being asked for, computed from the records the
 * team already keeps — so a Board update or an outreach list is a click, not
 * an afternoon in a spreadsheet. Shared by the Reports page and its exports.
 */

export function yearRange(year: number) {
  return { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) };
}

export async function attendanceByEvent(year: number, restriction: any) {
  const events = await db.event.findMany({
    where: { AND: [{ startDate: yearRange(year) }, { status: { not: 'cancelled' } }, ...(restriction ? [restriction] : [])] },
    orderBy: { startDate: 'asc' },
    include: { attendees: { select: { status: true, attended: true, optIn: true, company: true } } },
  });
  return events.map((e) => {
    const live = e.attendees.filter((a) => a.status !== 'Cancelled');
    return {
      id: e.id,
      name: e.name,
      kind: e.kind,
      startDate: e.startDate,
      registered: live.length,
      confirmed: live.filter((a) => a.status === 'Confirmed').length,
      attended: live.filter((a) => a.attended).length,
      optedIn: live.filter((a) => a.optIn).length,
      organisations: new Set(live.map((a) => a.company?.trim().toLowerCase()).filter(Boolean)).size,
    };
  });
}

/**
 * People who came to (or registered for) a past event and said yes to hearing
 * from DISCOVER, and who are not a member today — the membership outreach list.
 */
export async function outreachList() {
  const now = new Date();
  return db.contact.findMany({
    where: {
      optIn: true,
      registrations: { some: { event: { is: { endDate: { lt: now } } } } },
      NOT: { roles: { some: { role: 'member', endedAt: null } } },
    },
    orderBy: { name: 'asc' },
    include: {
      organization: true,
      registrations: {
        where: { event: { is: { endDate: { lt: now } } } },
        include: { event: { select: { name: true, startDate: true } } },
        orderBy: { event: { startDate: 'desc' } },
      },
    },
  });
}

/** Which outreach brought people in: new members and new contacts in the year, by source. */
export async function sourceBreakdown(year: number) {
  const range = yearRange(year);
  const [newMembers, newContacts, registrations] = await Promise.all([
    db.contactRole.findMany({
      where: { role: 'member', startedAt: range },
      select: { contact: { select: { source: true } } },
    }),
    db.contact.groupBy({ by: ['source'], where: { createdAt: range }, _count: { _all: true } }),
    db.attendee.groupBy({
      by: ['source'],
      where: { event: { is: { startDate: range } }, status: { not: 'Cancelled' } },
      _count: { _all: true },
    }),
  ]);
  const members = new Map<string, number>();
  for (const m of newMembers) members.set(m.contact.source, (members.get(m.contact.source) ?? 0) + 1);
  return {
    members: Array.from(members.entries()).map(([source, n]) => ({ source, n })).sort((a, b) => b.n - a.n),
    contacts: newContacts.map((c) => ({ source: c.source, n: c._count._all })).sort((a, b) => b.n - a.n),
    registrations: registrations.map((r) => ({ source: r.source ?? 'unknown', n: r._count._all })).sort((a, b) => b.n - a.n),
  };
}
