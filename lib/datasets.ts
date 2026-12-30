/**
 * Every list DISCOVER can download, in one place: the Reports page draws its
 * download list from this and the export route checks permission against it, so
 * the two cannot disagree.
 */
export type Dataset = {
  key: string;
  label: string;
  what: string;
  capability: 'members:export' | 'attendees:export';
  href: (year: number) => string;
  yearly: boolean;
};

const data = (key: string) => (year: number) => `/api/reports/data?set=${key}&year=${year}`;

export const DATASETS: Dataset[] = [
  { key: 'people', label: 'People', what: 'Everyone in the membership database, with current roles and source.', capability: 'members:export', href: () => '/api/members/export', yearly: false },
  { key: 'roles', label: 'Role history', what: 'One row per role each person has held, with start and end dates.', capability: 'members:export', href: data('roles'), yearly: false },
  { key: 'companies', label: 'Companies', what: 'Member companies, sponsors and partners, with dates and people linked.', capability: 'members:export', href: data('companies'), yearly: false },
  { key: 'outreach', label: 'Outreach list', what: 'Past attendees who agreed to hear from DISCOVER and are not members.', capability: 'members:export', href: () => '/api/reports/outreach', yearly: false },
  { key: 'attendance', label: 'Attendance by event', what: 'Registered, attended and organisations for each event. Totals only.', capability: 'attendees:export', href: (y) => `/api/reports/attendance?year=${y}`, yearly: true },
  { key: 'registrations', label: 'Registrations', what: 'One row per person per event, with ticket, status and whether they came.', capability: 'attendees:export', href: data('registrations'), yearly: true },
  { key: 'engagement', label: 'Engagement', what: 'Who attended, how many events, and whether they came back.', capability: 'attendees:export', href: data('engagement'), yearly: true },
];
