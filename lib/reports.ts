import 'server-only';
import { db } from './db';
import { LADDER, STAGES, stageOf } from './stages';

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

/** The four groups membership is counted in, matching the ladder in Member journeys. */
export const MEMBER_GROUPS = LADDER.map((stage) => ({ stage, label: STAGES[stage].label }));

/**
 * How many people held each kind of role at the end of every year (today, for
 * this year). Someone who is both a member and a volunteer counts in both.
 */
export async function membershipByYear(year: number) {
  const now = new Date();
  const [roles, companies, undated] = await Promise.all([
    db.contactRole.findMany({
      orderBy: { startedAt: 'asc' },
      select: { contactId: true, role: true, startedAt: true, endedAt: true, contact: { select: { name: true } } },
    }),
    db.organization.findMany({
      select: { isMember: true, memberSince: true, associations: { where: { kind: 'member' }, select: { startedAt: true, endedAt: true } } },
    }),
    // Team members with a login but no dated history cannot be placed in a year.
    db.user.count({ where: { isActive: true, OR: [{ contactRecord: null }, { contactRecord: { is: { roles: { none: {} } } } }] } }),
  ]);
  const thisYear = now.getUTCFullYear();
  const last = Math.min(year, thisYear);
  const years = Array.from({ length: 5 }, (_, i) => last - 4 + i);
  const at = (y: number) => (y >= thisYear ? now : new Date(Date.UTC(y + 1, 0, 1) - 1));
  const held = (r: { startedAt: Date; endedAt: Date | null }, t: Date) => r.startedAt <= t && (!r.endedAt || r.endedAt > t);

  const groups = MEMBER_GROUPS.map((g) => ({
    ...g,
    counts: years.map((y) => new Set(roles.filter((r) => stageOf(r.role) === g.stage && held(r, at(y))).map((r) => r.contactId)).size),
  }));
  const memberCompanies = years.map(
    (y) =>
      companies.filter((c) => {
        const t = at(y);
        const rows = c.associations;
        if (rows.some((r) => held(r, t))) return true;
        // Members entered before company history existed only have a "since" date.
        return c.isMember && !rows.some((r) => !r.endedAt) && !!c.memberSince && c.memberSince <= t;
      }).length,
  );

  // Who took a bigger role this year than any they had held before it.
  const range = yearRange(year);
  const inYear = (d: Date | null) => !!d && d >= range.gte && d < range.lt && d <= now;
  const steps: { contactId: string; name: string; from: string; to: string; when: Date }[] = [];
  const best = new Map<string, { rank: number; role: string }>();
  for (const r of roles) {
    const rank = STAGES[stageOf(r.role)].rank;
    if (!rank || r.startedAt > now) continue;
    const prev = best.get(r.contactId);
    if (prev && rank > prev.rank && inYear(r.startedAt)) {
      steps.push({ contactId: r.contactId, name: r.contact.name, from: prev.role, to: r.role, when: r.startedAt });
    }
    if (!prev || rank > prev.rank) best.set(r.contactId, { rank, role: r.role });
  }
  const ladder = roles.filter((r) => STAGES[stageOf(r.role)].rank > 0);
  return {
    years,
    groups,
    memberCompanies,
    steps,
    started: new Set(ladder.filter((r) => inYear(r.startedAt)).map((r) => r.contactId)).size,
    ended: new Set(ladder.filter((r) => inYear(r.endedAt)).map((r) => r.contactId)).size,
    undated,
  };
}

/**
 * Engagement: who actually turns up, who comes back, and what the teams got
 * done. People without an email have no contact record, so they are told apart
 * by name and company.
 */
export async function engagement(year: number, restriction: any, visibleWs: any, taskScope: any | null) {
  const range = yearRange(year);
  const onEvent = (dates: any) => ({ is: { AND: [{ startDate: dates, status: { not: 'cancelled' } }, ...(restriction ? [restriction] : [])] } });
  const pick = { contactId: true, name: true, company: true, contact: { select: { name: true, organization: { select: { name: true } } } } } as const;
  const [came, before, teams, done, posts, events, attendedEver] = await Promise.all([
    db.attendee.findMany({ where: { attended: true, status: { not: 'Cancelled' }, event: onEvent(range) }, select: { ...pick, eventId: true } }),
    db.attendee.findMany({ where: { attended: true, status: { not: 'Cancelled' }, event: onEvent({ lt: range.gte }) }, select: { contactId: true, name: true, company: true } }),
    db.workstream.findMany({ where: visibleWs, orderBy: { order: 'asc' }, select: { id: true, key: true, name: true } }),
    taskScope
      ? db.task.groupBy({ by: ['workstreamId'], where: { AND: [taskScope, { status: 'done', completedAt: range }] }, _count: { _all: true } })
      : [],
    db.workstreamPost.groupBy({ by: ['workstreamId'], where: { createdAt: range }, _count: { _all: true } }),
    db.event.groupBy({ by: ['workstreamId'], where: { startDate: range, status: { not: 'cancelled' }, endDate: { lt: new Date() } }, _count: { _all: true } }),
    db.attendee.findMany({
      where: { attended: true, status: { not: 'Cancelled' }, contactId: { not: null }, event: onEvent({ lt: range.lt }) },
      select: { contactId: true, event: { select: { startDate: true } }, contact: { select: { roles: { select: { role: true, startedAt: true } } } } },
    }),
  ]);
  const key = (a: { contactId: string | null; name: string; company: string | null }) =>
    a.contactId ?? `${a.name.trim().toLowerCase()}|${a.company?.trim().toLowerCase() ?? ''}`;

  const people = new Map<string, { contactId: string | null; name: string; org: string | null; events: Set<string> }>();
  const orgs = new Map<string, { name: string; visits: number; people: Set<string> }>();
  for (const a of came) {
    const k = key(a);
    const org = a.contact?.organization?.name ?? a.company?.trim() ?? null;
    if (!people.has(k)) people.set(k, { contactId: a.contactId, name: a.contact?.name ?? a.name, org, events: new Set() });
    people.get(k)!.events.add(a.eventId!);
    if (org) {
      const o = orgs.get(org.toLowerCase()) ?? { name: org, visits: 0, people: new Set<string>() };
      o.visits += 1;
      o.people.add(k);
      orgs.set(org.toLowerCase(), o);
    }
  }
  const seen = new Set(before.map(key));
  const list = Array.from(people.entries()).map(([k, p]) => ({ contactId: p.contactId, name: p.name, org: p.org, events: p.events.size, returning: seen.has(k) || p.events.size > 1 }));
  list.sort((a, b) => b.events - a.events || a.name.localeCompare(b.name));

  // Of everyone who has come to an event so far, who took up a role afterwards?
  const first = new Map<string, { at: Date; roles: { role: string; startedAt: Date }[] }>();
  for (const a of attendedEver) {
    const at = a.event!.startDate;
    const f = first.get(a.contactId!);
    if (!f || at < f.at) first.set(a.contactId!, { at, roles: a.contact!.roles });
  }
  const joined = Array.from(first.values()).filter((f) => f.roles.some((r) => STAGES[stageOf(r.role)].rank > 1 && r.startedAt > f.at && r.startedAt < range.lt)).length;

  const n = (rows: { workstreamId: string | null; _count: { _all: number } }[], id: string) => rows.find((r) => r.workstreamId === id)?._count._all ?? 0;
  return {
    people: list,
    returning: list.filter((p) => p.returning).length,
    byVisits: [1, 2, 3].map((v) => ({ label: v === 3 ? '3 or more events' : v === 1 ? '1 event' : '2 events', n: list.filter((p) => (v === 3 ? p.events >= 3 : p.events === v)).length })),
    orgs: Array.from(orgs.values()).map((o) => ({ name: o.name, visits: o.visits, people: o.people.size })).sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name)),
    teams: teams.map((t) => ({ ...t, tasks: n(done, t.id), posts: n(posts, t.id), events: n(events, t.id) })),
    everCame: first.size,
    joined,
  };
}

/** Registrations and attendance for the five years up to the one shown. */
export async function attendanceTrend(year: number, restriction: any) {
  const years = Array.from({ length: 5 }, (_, i) => year - 4 + i);
  const events = await db.event.findMany({
    where: { AND: [{ startDate: { gte: yearRange(years[0]).gte, lt: yearRange(year).lt } }, { status: { not: 'cancelled' } }, ...(restriction ? [restriction] : [])] },
    select: { startDate: true, attendees: { where: { status: { not: 'Cancelled' } }, select: { attended: true } } },
  });
  return years.map((y) => {
    const rows = events.filter((e) => e.startDate.getUTCFullYear() === y).flatMap((e) => e.attendees);
    return { year: y, registered: rows.length, attended: rows.filter((r) => r.attended).length };
  });
}
