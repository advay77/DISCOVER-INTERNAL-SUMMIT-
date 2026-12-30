/**
 * The ladder people climb with DISCOVER (student, member, volunteer, leadership)
 * and the small calculations the journey screens share. No database access, so
 * both server and client code may import it.
 */

export type StageKey = 'student' | 'member' | 'volunteer' | 'leadership' | 'friend' | 'guest' | 'past';

export const STAGES: Record<StageKey, { label: string; rank: number }> = {
  student: { label: 'Students', rank: 1 },
  member: { label: 'Members', rank: 2 },
  volunteer: { label: 'Volunteers', rank: 3 },
  leadership: { label: 'Leadership', rank: 4 },
  friend: { label: 'Speakers, sponsors and alumni', rank: 0 },
  guest: { label: 'Event guests', rank: 0 },
  past: { label: 'Past', rank: 0 },
};

export const LADDER: StageKey[] = ['student', 'member', 'volunteer', 'leadership'];

const ROLE_STAGE: Record<string, StageKey> = {
  student: 'student',
  member: 'member',
  volunteer: 'volunteer',
  mentor: 'volunteer',
  lead: 'leadership',
  officer: 'leadership',
  board: 'leadership',
  attendee: 'guest',
};

export const stageOf = (role: string): StageKey => ROLE_STAGE[role] ?? 'friend';

/** The membership-database role that matches a DISCOVER OS access role. */
export function roleKeyFor(accessRole: string) {
  return { president: 'officer', officer: 'officer', director: 'board', lead: 'lead' }[accessRole] ?? 'volunteer';
}

/** Bar colour for a role or a company association. */
export const SPAN_COLOR: Record<string, string> = {
  student: 'bg-brass',
  member: 'bg-brand',
  volunteer: 'bg-forest',
  mentor: 'bg-forest',
  lead: 'bg-navy',
  officer: 'bg-navy',
  board: 'bg-navy',
  sponsor: 'bg-brass',
  partner: 'bg-forest',
  host: 'bg-navy',
};

export type Span = { id: string; role: string; from: Date; to: Date | null };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Sep 2023". Dates are entered as plain days, so they are read in UTC. */
export const monthYear = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;

const DAY = 86_400_000;

/**
 * Time actually spent with DISCOVER: overlapping roles count once, gaps do not
 * count, and neither does coming to an event. `unbroken` is false when there was
 * a gap, or an event visit before the first real role.
 */
export function served(spans: Span[], now: Date): { ms: number; unbroken: boolean } {
  let ms = 0;
  let end = 0;
  let unbroken = true;
  const roles = spans.filter((s) => s.role !== 'attendee').sort((a, b) => a.from.getTime() - b.from.getTime());
  for (const s of roles) {
    const from = s.from.getTime();
    const to = (s.to ?? now).getTime();
    // Roles entered as "to 31 May" and "from 1 June" follow on from each other.
    if (end && from - end > 31 * DAY) unbroken = false;
    ms += Math.max(0, to - Math.max(from, end));
    end = Math.max(end, to);
  }
  if (roles.length && spans.some((s) => s.from < roles[0].from)) unbroken = false;
  return { ms, unbroken };
}

/** "3 yrs 4 mos". The small allowance stops a full year reading as 11 months. */
export function duration(ms: number) {
  const m = Math.floor(ms / (30.4375 * DAY) + 0.1);
  if (m < 1) return 'Under a month';
  const y = Math.floor(m / 12);
  const r = m % 12;
  return [y && `${y} ${y === 1 ? 'yr' : 'yrs'}`, r && `${r} ${r === 1 ? 'mo' : 'mos'}`].filter(Boolean).join(' ');
}

/** The line under a duration: when it began, and when it ended if it has. */
export function spell(spans: Span[], since: Date, until: Date | null, now: Date) {
  if (until) return `${monthYear(since)} to ${monthYear(until)}`;
  return `${served(spans, now).unbroken ? 'Since' : 'First came'} ${monthYear(since)}`;
}
