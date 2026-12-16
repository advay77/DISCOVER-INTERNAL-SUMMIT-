/**
 * The standard event run-sheet, from setup through follow-up.
 *
 * Every event DISCOVER runs goes through the same four stages. Creating an
 * event copies this list onto it with due dates counted from the event date,
 * so the event page can say at a glance what is done and what still needs
 * attention. Teams edit the list per event; this is only the starting point.
 */

export const STAGES = ['setup', 'promotion', 'delivery', 'followup'] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = {
  setup: 'Setup',
  promotion: 'Promotion',
  delivery: 'On the day',
  followup: 'Follow-up',
};

/** daysFromEvent: negative = before the event, positive = after. */
type Step = { stage: Stage; label: string; daysFromEvent: number; online?: boolean; inPerson?: boolean };

const STEPS: Step[] = [
  { stage: 'setup', label: 'Date, owner and guest confirmed', daysFromEvent: -42 },
  { stage: 'setup', label: 'Meeting link created (Zoom / Teams) and added to the event', daysFromEvent: -35, online: true },
  { stage: 'setup', label: 'Venue booked and access arranged', daysFromEvent: -35, inPerson: true },
  { stage: 'setup', label: 'Registration form open', daysFromEvent: -30 },
  { stage: 'setup', label: 'Event page published on the site', daysFromEvent: -30 },
  { stage: 'promotion', label: 'LinkedIn post scheduled', daysFromEvent: -21 },
  { stage: 'promotion', label: 'Email to members and opted-in past attendees', daysFromEvent: -14 },
  { stage: 'promotion', label: 'Reminder sent to registrants', daysFromEvent: -1 },
  { stage: 'delivery', label: 'Run of show and host notes shared', daysFromEvent: -2 },
  { stage: 'delivery', label: 'Tech check with the guest', daysFromEvent: -1, online: true },
  { stage: 'delivery', label: 'Attendance taken', daysFromEvent: 0 },
  { stage: 'followup', label: 'Thank-you note to guest', daysFromEvent: 2 },
  { stage: 'followup', label: 'Recording / slides sent to attendees', daysFromEvent: 5 },
  { stage: 'followup', label: 'Feedback survey sent', daysFromEvent: 3 },
  { stage: 'followup', label: 'New contacts added to the membership database', daysFromEvent: 7 },
];

export function standardChecklist(start: Date, kind: string) {
  const online = kind === 'webinar';
  return STEPS.filter((s) => (online ? !s.inPerson : !s.online)).map((s, i) => ({
    stage: s.stage,
    label: s.label,
    order: i,
    dueDate: new Date(start.getTime() + s.daysFromEvent * 86400_000),
  }));
}

/** Checklist health for a badge: how many are open, and how many of those are late. */
export function checklistHealth(items: { done: boolean; dueDate: Date | null }[], now = new Date()) {
  const open = items.filter((i) => !i.done);
  const late = open.filter((i) => i.dueDate && i.dueDate < now).length;
  return { total: items.length, done: items.length - open.length, open: open.length, late };
}
