/**
 * OPTIONAL demo data for the community features (membership database, event
 * registrations, workstream posts, goals, a draft page, event checklists).
 *
 *   npm run db:seed:demo
 *
 * The main seed holds only what DISCOVER's own trackers contain. This file is
 * separate on purpose: every name, company and email below is invented and
 * labelled as sample data (example.com addresses, "Sample …" organisations), so
 * the new screens can be tried before real data is entered. Do not run it
 * against production. Running it twice changes nothing.
 */
import { PrismaClient } from '@prisma/client';
import { standardChecklist } from '../lib/checklist.ts';

const db = new PrismaClient();
const d = (s: string) => new Date(s + 'T12:00:00Z');

const ORGS = [
  { name: 'Sample Pharma Co.', kind: 'company', isMember: true, memberSince: d('2023-03-01') },
  { name: 'Sample State University', kind: 'university', isMember: false },
  { name: 'Demo Logistics Ltd', kind: 'company', isMember: true, memberSince: d('2025-09-01') },
  { name: 'Example Consulting Group', kind: 'company', isMember: false },
];

type Seed = {
  name: string;
  email: string;
  org?: string;
  title?: string;
  source: string;
  sourceDetail?: string;
  optIn: boolean;
  tags?: string;
  roles: { role: string; from: string; to?: string; note?: string }[];
};

const PEOPLE: Seed[] = [
  { name: 'Sample Student One', email: 'student.one@example.com', org: 'Sample State University', title: 'MS Supply Chain student', source: 'campus', sourceDetail: 'Campus session (sample)', optIn: true, tags: 'students, mentoring',
    roles: [{ role: 'student', from: '2023-09-01', to: '2025-05-31' }, { role: 'volunteer', from: '2025-06-01', note: 'Joined Academic Engagement (sample)' }] },
  { name: 'Sample Student Two', email: 'student.two@example.com', org: 'Sample State University', source: 'campus', optIn: true, tags: 'students',
    roles: [{ role: 'student', from: '2025-09-01' }] },
  { name: 'Demo Attendee Three', email: 'attendee.three@example.com', org: 'Example Consulting Group', title: 'Senior Consultant', source: 'linkedin', sourceDetail: 'Webinar promo post (sample)', optIn: true,
    roles: [] },
  { name: 'Demo Attendee Four', email: 'attendee.four@example.com', org: 'Demo Logistics Ltd', title: 'Operations Manager', source: 'referral', sourceDetail: 'Referred by a member (sample)', optIn: true,
    roles: [{ role: 'member', from: '2026-02-01' }] },
  { name: 'Demo Attendee Five', email: 'attendee.five@example.com', org: 'Sample Pharma Co.', title: 'Planner', source: 'newsletter', optIn: false,
    roles: [] },
  { name: 'Sample Member Six', email: 'member.six@example.com', org: 'Sample Pharma Co.', title: 'Director, Supply Chain', source: 'event', sourceDetail: 'Annual Summit 2024 (sample)', optIn: true, tags: 'pharma, speakers',
    roles: [{ role: 'attendee', from: '2024-05-01', to: '2024-05-02' }, { role: 'member', from: '2024-06-15' }, { role: 'speaker', from: '2026-01-10', note: 'Panel (sample)' }] },
  { name: 'Sample Volunteer Seven', email: 'volunteer.seven@example.com', org: 'Example Consulting Group', source: 'website', optIn: true,
    roles: [{ role: 'attendee', from: '2025-04-22', to: '2025-04-22' }, { role: 'volunteer', from: '2025-07-01' }, { role: 'member', from: '2026-03-01' }] },
  { name: 'Sample Alumni Eight', email: 'alumni.eight@example.com', org: 'Demo Logistics Ltd', source: 'campus', optIn: false,
    roles: [{ role: 'student', from: '2021-09-01', to: '2023-05-31' }, { role: 'alumni', from: '2023-06-01' }] },
  { name: 'Sample Leader Ten', email: 'leader.ten@example.com', org: 'Sample Pharma Co.', title: 'Supply Chain Manager', source: 'campus', optIn: true,
    roles: [{ role: 'student', from: '2021-09-01', to: '2023-05-31' }, { role: 'volunteer', from: '2023-06-01', to: '2025-01-31' }, { role: 'lead', from: '2025-02-01' }, { role: 'member', from: '2023-09-01' }] },
  { name: 'Demo Attendee Nine', email: 'attendee.nine@example.com', source: 'linkedin', optIn: true, roles: [] },
];

async function main() {
  if (await db.contact.findUnique({ where: { email: 'student.one@example.com' } })) {
    console.log('Community demo data is already present — nothing to do.');
    return;
  }

  console.log('→ sample goals');
  const goals = [];
  for (const [i, g] of [
    ['Grow the next generation of leaders (sample)', 'Students and early-career people find a path into supply chain leadership.'],
    ['Connect member companies (sample)', 'Members meet, learn from each other and stay.'],
    ['Share practical knowledge (sample)', 'Webinars, panels and the Summit leave people with something they use.'],
  ].entries()) {
    goals.push(await db.orgGoal.create({ data: { title: g[0], description: g[1], order: i } }));
  }
  const workstreams = await db.workstream.findMany({ where: { restricted: false }, orderBy: { order: 'asc' } });
  const wsByKey = Object.fromEntries(workstreams.map((w) => [w.key, w]));
  const links: [string, number][] = [['academic', 0], ['professional-dev', 2], ['summit', 1], ['summit', 2], ['partnerships', 1], ['comms', 0]];
  for (const [key, gi] of links) {
    if (wsByKey[key]) await db.workstreamGoal.create({ data: { workstreamId: wsByKey[key].id, goalId: goals[gi].id } });
  }

  console.log('→ sample organisations and people');
  const orgs = Object.fromEntries(
    await Promise.all(ORGS.map(async (o) => [o.name, await db.organization.create({ data: o })] as const)),
  );
  await db.organizationRole.createMany({
    data: [
      { organizationId: orgs['Sample Pharma Co.'].id, kind: 'member', startedAt: d('2023-03-01') },
      { organizationId: orgs['Sample Pharma Co.'].id, kind: 'sponsor', startedAt: d('2024-05-01'), endedAt: d('2025-05-31'), note: 'Sample sponsorship' },
      { organizationId: orgs['Example Consulting Group'].id, kind: 'member', startedAt: d('2022-01-01'), endedAt: d('2024-12-31') },
    ],
  });
  const contacts: Record<string, { id: string }> = {};
  for (const p of PEOPLE) {
    contacts[p.email] = await db.contact.create({
      data: {
        name: p.name,
        email: p.email,
        title: p.title,
        organizationId: p.org ? orgs[p.org].id : null,
        source: p.source,
        sourceDetail: p.sourceDetail,
        optIn: p.optIn,
        optInAt: p.optIn ? d('2025-01-15') : null,
        tags: p.tags,
        notes: 'Sample record created by the community demo seed.',
        roles: { create: p.roles.map((r) => ({ role: r.role, startedAt: d(r.from), endedAt: r.to ? d(r.to) : null, note: r.note })) },
      },
    });
  }

  console.log('→ sample registrations on past events');
  const past = await db.event.findMany({ where: { kind: { not: 'summit' }, endDate: { lt: new Date() } }, orderBy: { startDate: 'asc' } });
  const regs: [string, boolean, string][] = [
    ['attendee.three@example.com', true, 'linkedin'],
    ['attendee.four@example.com', true, 'referral'],
    ['attendee.five@example.com', false, 'newsletter'],
    ['student.two@example.com', true, 'campus'],
    ['attendee.nine@example.com', true, 'linkedin'],
    ['volunteer.seven@example.com', true, 'website'],
  ];
  for (const [ei, ev] of past.slice(-3).entries()) {
    for (const [i, [email, attended, source]] of regs.entries()) {
      if ((i + ei) % 3 === 2) continue; // not everyone comes to everything
      const p = PEOPLE.find((x) => x.email === email)!;
      await db.attendee.create({
        data: {
          name: p.name,
          email,
          company: p.org ?? null,
          ticketType: p.org === 'Sample State University' ? 'Student' : 'General',
          status: 'Confirmed',
          attended,
          optIn: p.optIn,
          source,
          eventId: ev.id,
          contactId: contacts[email].id,
        },
      });
      await db.contactRole.create({
        data: { contactId: contacts[email].id, role: 'attendee', eventId: ev.id, startedAt: ev.startDate, endedAt: ev.endDate },
      });
    }
  }

  console.log('→ checklists on events that have none');
  const events = await db.event.findMany({ where: { kind: { not: 'summit' } }, include: { _count: { select: { checklist: true } } } });
  for (const ev of events) {
    if (ev._count.checklist) continue;
    const isPast = ev.endDate < new Date();
    await db.eventChecklistItem.createMany({
      data: standardChecklist(ev.startDate, ev.kind).map((s) => ({
        ...s,
        eventId: ev.id,
        // Past events: everything but follow-up done, so "needs attention" shows something real.
        done: isPast && s.stage !== 'followup',
        doneAt: isPast && s.stage !== 'followup' ? s.dueDate : null,
      })),
    });
  }

  console.log('→ sample workstream posts and a draft page');
  const author = await db.user.findFirst({ where: { role: { key: 'lead' } } });
  if (wsByKey['academic']) {
    await db.workstreamPost.createMany({
      data: [
        { workstreamId: wsByKey['academic'].id, kind: 'update', title: '(sample) Two campus sessions booked for spring', body: 'Dates are with the schools; looking for one more speaker.', goalId: goals[0].id, authorId: author?.id },
        { workstreamId: wsByKey['academic'].id, kind: 'resource', title: '(sample) Campus session run-sheet template', link: 'https://example.com/template', authorId: author?.id },
        { workstreamId: wsByKey['academic'].id, kind: 'decision', title: '(sample) Student tickets stay free this cycle', goalId: goals[0].id, authorId: author?.id, pinned: true },
      ],
    });
  }
  if (wsByKey['professional-dev']) {
    await db.workstreamPost.create({
      data: { workstreamId: wsByKey['professional-dev'].id, kind: 'update', title: '(sample) Speaker Series planned through June', body: '- Three guests confirmed\n- One slot open', goalId: goals[2].id, authorId: author?.id },
    });
  }
  await db.page.create({
    data: {
      slug: 'sample-mentoring-programme',
      title: 'Mentoring Programme (sample)',
      summary: 'A sample programme page written in the page builder — replace with the real one.',
      template: 'program',
      status: 'draft',
      body: '## Who it is for\nEarly-career supply chain professionals and students.\n\n## What you get\n- A mentor from a member company\n- Monthly sessions\n- A place at the Annual Summit',
      ctaLabel: 'Register interest',
      ctaUrl: 'https://example.com/apply',
      workstreamId: wsByKey['academic']?.id,
      authorId: author?.id,
    },
  });

  console.log('\n✓ community demo data added (all sample, example.com).');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
