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

export const ORG_KINDS = ['company', 'university', 'nonprofit', 'other'] as const;

export function splitTags(tags: string | null | undefined): string[] {
  return (tags ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}
