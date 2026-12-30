/**
 * Vocabulary for the membership database: the roles someone can hold with
 * DISCOVER over time, and where they came from. Kept in one place so the
 * filters, the forms, the reports and the server actions all agree.
 */

export const CONTACT_ROLES = [
  'student',
  'attendee',
  'member',
  'volunteer',
  'speaker',
  'sponsor',
  'mentor',
  'lead',
  'officer',
  'board',
  'alumni',
] as const;

export const ROLE_LABEL: Record<string, string> = {
  student: 'Student',
  attendee: 'Attendee',
  member: 'Member',
  volunteer: 'Volunteer',
  speaker: 'Speaker',
  sponsor: 'Sponsor contact',
  mentor: 'Mentor',
  lead: 'Workstream lead',
  officer: 'Officer',
  board: 'Board',
  alumni: 'Alumni',
};

export const ROLE_TONE: Record<string, string> = {
  student: 'warn',
  attendee: 'neutral',
  member: 'brand',
  volunteer: 'ok',
  speaker: 'navy',
  sponsor: 'accent',
  mentor: 'ok',
  lead: 'navy',
  officer: 'navy',
  board: 'navy',
  alumni: 'neutral',
};

export const SOURCES = ['event', 'linkedin', 'referral', 'website', 'newsletter', 'campus', 'member', 'other'] as const;

export const SOURCE_LABEL: Record<string, string> = {
  event: 'An event',
  linkedin: 'LinkedIn',
  referral: 'Referral',
  website: 'Website',
  newsletter: 'Newsletter / email',
  campus: 'Campus outreach',
  member: 'Member company',
  other: 'Other',
};

/** How a company, school or partner is connected to DISCOVER over time. */
export const ASSOCIATIONS = ['member', 'sponsor', 'partner', 'host'] as const;

export const ASSOCIATION_LABEL: Record<string, string> = {
  member: 'Member organisation',
  sponsor: 'Sponsor',
  partner: 'Partner',
  host: 'Event host',
};

export const ORG_KINDS = ['company', 'university', 'nonprofit', 'other'] as const;

export function splitTags(tags: string | null | undefined): string[] {
  return (tags ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}
