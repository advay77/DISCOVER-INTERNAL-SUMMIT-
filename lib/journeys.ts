import 'server-only';
import { db } from './db';
import { can, restrictionFilter, scopeFilter, visibleWorkstreams, type Actor } from './authz';
import { roleKeyFor, stageOf, STAGES, type Span, type StageKey } from './stages';

/**
 * Member Journeys: one line per person and per company, from the day they first
 * met DISCOVER to today. Nothing is stored twice: a journey is read from the
 * membership database (Contact + ContactRole), and what someone has done is read
 * from the work itself (tasks, workstreams, events, talks).
 *
 * People with a login but no dated history still appear, with their role and
 * their work. Their start date is left blank rather than guessed: an account's
 * creation date says when the login was made, not when the person joined.
 */

export type Person = {
  id: string;
  contactId: string | null;
  userId: string | null;
  name: string;
  title: string | null;
  org: string | null;
  orgId: string | null;
  accent: string | null;
  spans: Span[];
  /** Role keys held today, highest stage first. */
  now: string[];
  stage: StageKey;
  /** Stage they first held, when it was lower than the one they reached since. */
  grewFrom: StageKey | null;
  since: Date | null;
  until: Date | null;
  workstreams: { id: string; name: string; color: string; leads: boolean }[];
  tasksDone: number;
  eventsRun: number;
  eventsAttended: number;
  talks: number;
};

const low = (s: string | null | undefined) => s?.trim().toLowerCase() ?? '';

export async function loadPeople(user: Actor): Promise<Person[]> {
  const restriction = restrictionFilter(user) ?? {};
  const seesTasks = can(user, 'tasks:view');
  const seesSpeakers = can(user, 'speakers:view');
  const now = new Date();

  const [contacts, users, tasks, events, speakers] = await Promise.all([
    db.contact.findMany({
      select: {
        id: true, name: true, email: true, title: true, userId: true,
        organization: { select: { id: true, name: true } },
        roles: { orderBy: { startedAt: 'asc' }, select: { id: true, role: true, startedAt: true, endedAt: true } },
        registrations: { where: { attended: true }, select: { eventId: true } },
      },
    }),
    db.user.findMany({
      select: {
        id: true, name: true, email: true, title: true, company: true, accent: true, isActive: true,
        role: { select: { key: true } },
        memberships: {
          where: { workstream: { is: visibleWorkstreams(user) } },
          select: { workstream: { select: { id: true, name: true, color: true } } },
        },
        ledWorkstreams: { where: visibleWorkstreams(user), select: { id: true, name: true, color: true } },
      },
    }),
    seesTasks
      ? db.task.groupBy({
          by: ['ownerId'],
          where: { AND: [scopeFilter(user, 'tasks:view') as any, { status: 'done', ownerId: { not: null } }] },
          _count: { _all: true },
        })
      : [],
    db.event.findMany({
      where: { AND: [restriction as any, { endDate: { lt: now }, status: { not: 'cancelled' } }] },
      select: { hostId: true, ownerId: true },
    }),
    seesSpeakers
      ? db.speaker.findMany({
          where: { AND: [restriction as any, { status: 'Confirmed', email: { not: null }, event: { is: { endDate: { lt: now } } } }] },
          select: { email: true },
        })
      : [],
  ]);

  const doneBy = new Map(tasks.map((t) => [t.ownerId, t._count._all]));
  const talksBy = new Map<string, number>();
  for (const s of speakers) talksBy.set(low(s.email), (talksBy.get(low(s.email)) ?? 0) + 1);

  const byId = new Map(users.map((u) => [u.id, u]));
  const byEmail = new Map(users.map((u) => [low(u.email), u]));
  const claimed = new Set<string>();

  const build = (c: (typeof contacts)[number] | null, u: (typeof users)[number] | null): Person => {
    const spans: Span[] = (c?.roles ?? [])
      .filter((r) => r.startedAt <= now)
      .map((r) => ({ id: r.id, role: r.role, from: r.startedAt, to: r.endedAt && r.endedAt < now ? r.endedAt : null }));
    const held = new Set(spans.filter((s) => !s.to).map((s) => s.role));
    // Someone's access level is a fact about today, so it counts as a current
    // role even when nobody has entered a date for it.
    if (u?.isActive) held.add(roleKeyFor(u.role.key));
    const rank = (r: string) => STAGES[stageOf(r)].rank;
    const current = Array.from(held).sort((a, b) => rank(b) - rank(a));

    const ladder = spans.filter((s) => rank(s.role) > 0);
    const reached = [...ladder.map((s) => s.role), ...current].reduce((m, r) => Math.max(m, rank(r)), 0);
    const first = ladder[0];
    const everOnLadder = ladder.length > 0 || current.some((r) => rank(r) > 0);

    const led = u?.ledWorkstreams ?? [];
    const seen = new Set(led.map((w) => w.id));
    return {
      id: c?.id ?? u!.id,
      contactId: c?.id ?? null,
      userId: u?.id ?? null,
      name: c?.name ?? u!.name,
      title: c?.title || u?.title || null,
      org: c?.organization?.name ?? u?.company ?? null,
      orgId: c?.organization?.id ?? null,
      accent: u?.accent ?? null,
      spans,
      now: current,
      stage: current.length
        ? stageOf(current[0])
        : everOnLadder || spans.some((s) => s.role !== 'attendee')
          ? 'past'
          : 'guest',
      grewFrom: first && rank(first.role) < reached ? stageOf(first.role) : null,
      since: spans[0]?.from ?? null,
      until: current.length ? null : spans.reduce<Date | null>((m, s) => (s.to && (!m || s.to > m) ? s.to : m), null),
      workstreams: [
        ...led.map((w) => ({ ...w, leads: true })),
        ...(u?.memberships ?? []).filter((m) => !seen.has(m.workstream.id)).map((m) => ({ ...m.workstream, leads: false })),
      ],
      tasksDone: u ? doneBy.get(u.id) ?? 0 : 0,
      eventsRun: u ? events.filter((e) => e.hostId === u.id || e.ownerId === u.id).length : 0,
      eventsAttended: can(user, 'attendees:view') ? new Set((c?.registrations ?? []).map((r) => r.eventId)).size : 0,
      talks: Math.max(talksBy.get(low(c?.email ?? u?.email)) ?? 0, spans.filter((s) => s.role === 'speaker').length),
    };
  };

  const people = contacts.map((c) => {
    const u = (c.userId && byId.get(c.userId)) || (c.email && byEmail.get(low(c.email))) || null;
    if (u) claimed.add(u.id);
    return build(c, u);
  });
  for (const u of users) {
    // A closed account with no history says nothing about when or how they served.
    if (!claimed.has(u.id) && u.isActive) people.push(build(null, u));
  }
  return people;
}

export type Company = {
  id: string;
  name: string;
  kind: string;
  isMember: boolean;
  spans: Span[];
  since: Date | null;
  until: Date | null;
  active: boolean;
  people: { id: string; name: string; now: string[] }[];
};

/** Companies, schools and partners, with the people who connect them to DISCOVER. */
export async function loadCompanies(onlyId?: string): Promise<Company[]> {
  const now = new Date();
  const orgs = await db.organization.findMany({
    where: onlyId ? { id: onlyId } : {},
    orderBy: { name: 'asc' },
    select: {
      id: true, name: true, kind: true, isMember: true, memberSince: true,
      associations: { orderBy: { startedAt: 'asc' }, select: { id: true, kind: true, startedAt: true, endedAt: true } },
      contacts: {
        orderBy: { name: 'asc' },
        select: { id: true, name: true, roles: { where: { startedAt: { lte: now } }, orderBy: { startedAt: 'asc' }, select: { role: true, startedAt: true, endedAt: true } } },
      },
    },
  });
  return orgs.map((o) => {
    const spans: Span[] = o.associations
      .filter((a) => a.startedAt <= now)
      .map((a) => ({ id: a.id, role: a.kind, from: a.startedAt, to: a.endedAt && a.endedAt < now ? a.endedAt : null }));
    // Members entered before association history existed only have a "since" date.
    if (o.isMember && o.memberSince && o.memberSince <= now && !spans.some((s) => s.role === 'member' && !s.to)) {
      spans.push({ id: `since-${o.id}`, role: 'member', from: o.memberSince, to: null });
      spans.sort((a, b) => a.from.getTime() - b.from.getTime());
    }
    const active = o.isMember || spans.some((s) => !s.to);
    return {
      id: o.id,
      name: o.name,
      kind: o.kind,
      isMember: o.isMember,
      spans,
      since: spans[0]?.from ?? null,
      until: active ? null : spans.reduce<Date | null>((m, s) => (s.to && (!m || s.to > m) ? s.to : m), null),
      active,
      people: o.contacts.map((c) => ({
        id: c.id,
        name: c.name,
        now: c.roles.filter((r) => !r.endedAt || r.endedAt >= now).map((r) => r.role),
      })),
    };
  });
}
