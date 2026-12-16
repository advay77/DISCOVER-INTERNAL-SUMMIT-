import 'server-only';
import { icontains } from './db';
import { CONTACT_ROLES, SOURCES } from './members';

/**
 * Turns the membership filters (from the page's query string) into one Prisma
 * `where`, shared by the Members page and its CSV export so the download is
 * always exactly what was on screen.
 */
export type MemberFilters = {
  q?: string;
  role?: string;
  current?: string;
  org?: string;
  source?: string;
  optin?: string;
  tag?: string;
  since?: string;
};

export function memberWhere(f: MemberFilters) {
  const and: any[] = [];
  const q = (f.q ?? '').trim().slice(0, 100);
  if (q) {
    and.push({
      OR: [
        { name: icontains(q) },
        { email: icontains(q) },
        { title: icontains(q) },
        { organization: { is: { name: icontains(q) } } },
      ],
    });
  }
  if (f.role && (CONTACT_ROLES as readonly string[]).includes(f.role)) {
    and.push({
      roles: { some: { role: f.role, ...(f.current === '1' ? { endedAt: null } : {}) } },
    });
  }
  if (f.org) and.push({ organizationId: f.org });
  if (f.source && (SOURCES as readonly string[]).includes(f.source)) and.push({ source: f.source });
  if (f.optin === '1') and.push({ optIn: true });
  if (f.tag) and.push({ tags: icontains(f.tag.slice(0, 40)) });
  const since = f.since ? new Date(f.since) : null;
  if (since && !Number.isNaN(since.getTime())) and.push({ createdAt: { gte: since } });
  return and.length ? { AND: and } : {};
}

export function pickFilters(sp: Record<string, string | string[] | undefined>): MemberFilters {
  const one = (k: string) => {
    const v = sp[k];
    return typeof v === 'string' ? v : undefined;
  };
  return {
    q: one('q'),
    role: one('role'),
    current: one('current'),
    org: one('org'),
    source: one('source'),
    optin: one('optin'),
    tag: one('tag'),
    since: one('since'),
  };
}
