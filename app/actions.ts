'use server';

import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { requireUser, allows, can, scopeOf } from '@/lib/authz';
import { CAPABILITY_KEYS, SCOPES } from '@/lib/capabilities';
import {
  text,
  optionalText,
  oneOf,
  date as validDate,
  wholeNumber,
  id as validId,
  idList,
  email as validEmail,
  STATUSES,
  LIMITS as BOUND,
} from '@/lib/validate';
import { SESSION_KINDS, fromInputTime, toMinutes } from '@/lib/agenda';
import { hashPassword } from '@/lib/auth';
import { standardChecklist, STAGES } from '@/lib/checklist';
import { CONTACT_ROLES, SOURCES, ORG_KINDS, ASSOCIATIONS, ASSOCIATION_LABEL } from '@/lib/members';
import { TEMPLATES, slugify, validSlug, safeUrl } from '@/lib/pages';

async function log(actorId: string, verb: string, entityType: string, summary: string, entityId?: string) {
  await db.activityLog.create({ data: { actorId, verb, entityType, entityId, summary } });
}

/** A bell item for someone other than the person who just made the change. */
async function notify(userId: string | null | undefined, actorId: string, text: string, link: string) {
  if (!userId || userId === actorId) return;
  await db.notification.create({
    data: { userId, kind: 'update', text, link },
  });
}

/* ------------------------------------------------------------------ tasks */

export async function setTaskStatus(taskId: string, status: string) {
  const user = await requireUser();
  if (!validId(taskId)) return { error: 'Task not found.' };
  const next = oneOf(status, STATUSES.task, 'todo');
  const task = await db.task.findUnique({ where: { id: taskId } });
  if (!task) return { error: 'Task not found.' };
  if (!allows(user, 'tasks:edit', task)) return { error: 'You cannot change this task.' };

  await db.task.update({
    where: { id: taskId },
    data: { status: next, completedAt: next === 'done' ? new Date() : null },
  });
  await log(user.id, next === 'done' ? 'completed' : 'moved', 'task', `${task.title} → ${next.replace('_', ' ')}`, taskId);
  await notify(task.ownerId, user.id, `${user.name} updated ${task.title}`, `/tasks/${taskId}`);
  revalidatePath('/tasks');
  revalidatePath('/dashboard');
  return { ok: true };
}

export async function updateTask(taskId: string, data: FormData) {
  const user = await requireUser();
  const task = await db.task.findUnique({ where: { id: taskId } });
  if (!task) return { error: 'Task not found.' };
  if (!allows(user, 'tasks:edit', task)) return { error: 'You cannot change this task.' };

  const ownerId = validId(data.get('ownerId'));
  const patch: any = {
    title: text(data.get('title'), BOUND.title) || task.title,
    description: optionalText(data.get('description'), BOUND.notes),
    status: oneOf(data.get('status'), STATUSES.task, task.status as any),
    priority: oneOf(data.get('priority'), STATUSES.priority, task.priority as any),
    dueDate: validDate(data.get('dueDate')),
  };
  if (ownerId && can(user, 'tasks:assign')) patch.ownerId = ownerId;

  await db.task.update({ where: { id: taskId }, data: patch });
  if (patch.ownerId && patch.ownerId !== task.ownerId) {
    await notify(patch.ownerId, user.id, `${user.name} assigned ${patch.title} to you`, `/tasks/${taskId}`);
  } else {
    await notify(patch.ownerId ?? task.ownerId, user.id, `${user.name} updated ${task.title}`, `/tasks/${taskId}`);
  }
  revalidatePath(`/tasks/${taskId}`);
  revalidatePath('/tasks');
  return { ok: true };
}

export async function createTask(data: FormData) {
  const user = await requireUser();
  if (scopeOf(user, 'tasks:edit') === 'none') return { error: 'You cannot create tasks.' };
  const event = await db.event.findFirst({ where: { isCurrent: true } });

  const title = text(data.get('title'), BOUND.title);
  if (!title) return { error: 'A task needs a title.' };

  const task = await db.task.create({
    data: {
      title,
      description: optionalText(data.get('description'), BOUND.notes),
      category: text(data.get('category'), BOUND.shortText) || 'Summit Logistics',
      priority: oneOf(data.get('priority'), STATUSES.priority, 'medium'),
      status: oneOf(data.get('status'), STATUSES.task, 'todo'),
      dueDate: validDate(data.get('dueDate')),
      workstreamId: validId(data.get('workstreamId')),
      ownerId: validId(data.get('ownerId')) ?? user.id,
      createdById: user.id,
      eventId: event?.id,
    },
  });
  await log(user.id, 'created', 'task', title, task.id);
  await notify(task.ownerId, user.id, `${user.name} assigned ${title} to you`, `/tasks/${task.id}`);
  revalidatePath('/tasks');
  return { ok: true, id: task.id };
}

/* ----------------------------------------------------------------- events */

/** A picked day (saved as midnight UTC) at a time of day, in the server's zone. */
function atTime(day: Date, time: string) {
  const [hh, mm] = time.split(':').map((n) => Number(n));
  return new Date(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), Number.isFinite(hh) ? hh : 17, Number.isFinite(mm) ? mm : 0);
}

export async function createEvent(data: FormData) {
  const user = await requireUser();
  if (scopeOf(user, 'tasks:edit') === 'none') return { error: 'You cannot create events.' };

  const name = text(data.get('name'), BOUND.title);
  if (!name) return { error: 'Give the event a name.' };

  const day = validDate(data.get('date'));
  if (!day) return { error: 'Pick a date.' };

  // Combine the date and the time into one start, then give it a sensible length.
  const time = text(data.get('time'), 5) || '17:00';
  const start = atTime(day, time);

  const kind = oneOf(data.get('kind'), ['webinar', 'networking', 'academic', 'other'] as const, 'webinar');
  const hours = kind === 'webinar' ? 1 : 3;
  const end = new Date(start.getTime() + hours * 3600_000);

  const event = await db.event.create({
    data: {
      name,
      cycle: start.getFullYear(),
      kind,
      description: optionalText(data.get('description'), BOUND.notes),
      startDate: start,
      endDate: end,
      venue: optionalText(data.get('venue'), BOUND.title) ?? (kind === 'webinar' ? 'Online' : null),
      guest: optionalText(data.get('guest'), BOUND.name),
      guestTitle: optionalText(data.get('guestTitle'), BOUND.title),
      ownerId: validId(data.get('ownerId')) ?? user.id,
      workstreamId: validId(data.get('workstreamId')),
      status: 'planning',
      isCurrent: false,
      meetingUrl: safeUrl(data.get('meetingUrl') as string),
      capacity: data.get('capacity') ? wholeNumber(data.get('capacity'), 1, 100000, 100) : null,
      // Every event starts with the standard run-sheet, setup through follow-up.
      checklist: { create: standardChecklist(start, kind) },
    },
  });

  await log(user.id, 'created', 'event', name, event.id);
  revalidatePath('/events');
  revalidatePath('/dashboard');
  return { ok: true, id: event.id };
}

/* --------------------------------------------------------------- speakers */

export async function updateSpeaker(id: string, data: FormData) {
  const user = await requireUser();
  const speaker = await db.speaker.findUnique({ where: { id } });
  if (!speaker) return { error: 'Speaker not found.' };
  if (!allows(user, 'speakers:edit', speaker)) return { error: 'You cannot edit this speaker.' };

  const status = oneOf(data.get('status'), STATUSES.speaker, speaker.status as any);
  await db.speaker.update({
    where: { id },
    data: {
      status,
      confirmed: status === 'Confirmed',
      headshot: data.get('headshot') === 'on',
      bio: data.get('bio') === 'on',
      registered: data.get('registered') === 'on',
      prepCallNeeded: data.get('prepCallNeeded') === 'on',
      notes: optionalText(data.get('notes'), BOUND.notes),
      topicFit: optionalText(data.get('topicFit'), BOUND.shortText),
      priority: oneOf(data.get('priority'), ['A', 'B', 'C', ''] as const, '') || null,
    },
  });
  await log(user.id, 'updated', 'speaker', `${speaker.name} → ${status}`, id);
  await notify(speaker.ownerId, user.id, `${user.name} updated ${speaker.name}`, `/speakers/${id}`);
  revalidatePath('/speakers');
  revalidatePath(`/speakers/${id}`);
  return { ok: true };
}

/* ------------------------------------------------------------ run of show */

/** Create a session (no `id`) or update one (with `id`). */
export async function saveSession(data: FormData) {
  const user = await requireUser();
  if (scopeOf(user, 'agenda:edit') === 'none') return { error: 'You cannot edit the run of show.' };
  const event = await db.event.findFirst({ where: { isCurrent: true } });
  if (!event) return { error: 'No active cycle.' };

  const id = validId(data.get('id'));
  const existing = id ? await db.session.findUnique({ where: { id } }) : null;
  if (id && (!existing || existing.eventId !== event.id)) return { error: 'Session not found.' };

  const title = text(data.get('title'), BOUND.title);
  if (!title) return { error: 'A session needs a title.' };
  const startTime = fromInputTime(data.get('startTime'));
  const endTime = fromInputTime(data.get('endTime'));
  if (!startTime || !endTime) return { error: 'Give a start and an end time.' };
  if (toMinutes(endTime) <= toMinutes(startTime)) return { error: 'The end time must be after the start time.' };
  const day = wholeNumber(data.get('day'), 1, 2, 1);

  const fields = {
    day,
    startTime,
    endTime,
    title,
    description: optionalText(data.get('description'), BOUND.notes),
    kind: oneOf(data.get('kind'), SESSION_KINDS, 'session'),
    room: optionalText(data.get('room'), BOUND.shortText),
    ownerId: validId(data.get('ownerId')),
    moderatorId: validId(data.get('moderatorId')),
    status: oneOf(data.get('status'), ['planned', 'confirmed'] as const, 'planned'),
    order: toMinutes(startTime),
  };
  // Speakers can only be attached by someone who can see the pipeline.
  const speakerIds = can(user, 'speakers:view') ? idList(data.getAll('speakerIds')) : null;

  const session = existing
    ? await db.session.update({ where: { id: existing.id }, data: fields })
    : await db.session.create({ data: { ...fields, eventId: event.id } });

  if (speakerIds) {
    await db.sessionSpeaker.deleteMany({ where: { sessionId: session.id } });
    if (speakerIds.length) {
      const valid = await db.speaker.findMany({ where: { id: { in: speakerIds } }, select: { id: true } });
      for (const sp of valid) {
        await db.sessionSpeaker.create({ data: { sessionId: session.id, speakerId: sp.id } });
      }
    }
  }

  await log(user.id, existing ? 'updated' : 'added', 'session', `${title} · Day ${day} ${startTime}`, session.id);
  revalidatePath('/agenda');
  revalidatePath('/summit');
  return { ok: true, id: session.id };
}

export async function deleteSession(id: string) {
  const user = await requireUser();
  if (scopeOf(user, 'agenda:edit') === 'none') return { error: 'You cannot edit the run of show.' };
  const sid = validId(id);
  const session = sid ? await db.session.findUnique({ where: { id: sid } }) : null;
  if (!session) return { error: 'Session not found.' };
  await db.session.delete({ where: { id: session.id } });
  await log(user.id, 'removed', 'session', `${session.title} · Day ${session.day} ${session.startTime}`);
  revalidatePath('/agenda');
  revalidatePath('/summit');
  return { ok: true };
}

/* ------------------------------------------------------------------ retro */

export async function addRetroItem(data: FormData) {
  const user = await requireUser();
  if (!can(user, 'retro:write')) return { error: 'You cannot add retro notes.' };
  const event = await db.event.findFirst({ where: { isCurrent: true } });
  if (!event) return { error: 'No active cycle.' };

  const note = text(data.get('text'), BOUND.notes);
  if (!note) return { error: 'Write something first.' };

  const wsId = validId(data.get('workstreamId'));
  const ws = wsId ? await db.workstream.findUnique({ where: { id: wsId }, select: { id: true, restricted: true } }) : null;
  if (!ws) return { error: 'Pick a workstream.' };
  if (ws.restricted && !can(user, 'finance:view')) return { error: 'You cannot write to this retro.' };

  await db.retroItem.create({
    data: {
      eventId: event.id,
      workstreamId: ws.id,
      kind: oneOf(data.get('kind'), STATUSES.retro, 'plus'),
      text: note,
      authorId: user.id,
    },
  });
  revalidatePath('/retro');
  return { ok: true };
}

/* ------------------------------------------------------------------ admin */

export async function setPermission(roleId: string, capability: string, scope: string) {
  const user = await requireUser();
  if (!can(user, 'admin:permissions')) return { error: 'Only the President can change permissions.' };
  if (!validId(roleId)) return { error: 'Role not found.' };
  if (!CAPABILITY_KEYS.includes(capability) || !SCOPES.includes(scope as any)) {
    return { error: 'Unknown permission.' };
  }

  const role = await db.role.findUnique({ where: { id: roleId } });
  if (!role) return { error: 'Role not found.' };

  // The President can never be locked out of this screen.
  if (role.key === 'president' && capability === 'admin:permissions' && scope === 'none') {
    return { error: 'The President cannot be removed from the permission editor.' };
  }

  const before = await db.rolePermission.findFirst({ where: { roleId, capability } });
  await db.rolePermission.upsert({
    where: { roleId_capability: { roleId, capability } },
    create: { roleId, capability, scope },
    update: { scope },
  });
  await db.auditLog.create({
    data: {
      actorId: user.id,
      action: 'permission.change',
      target: `${role.name} · ${capability}`,
      before: before?.scope ?? 'none',
      after: scope,
    },
  });
  revalidatePath('/admin');
  return { ok: true };
}

export async function setUserRole(userId: string, roleId: string) {
  const actor = await requireUser();
  if (!can(actor, 'admin:roles')) return { error: 'You cannot change roles.' };
  if (!validId(userId) || !validId(roleId)) return { error: 'Not found.' };

  const target = await db.user.findUnique({ where: { id: userId }, include: { role: true } });
  const role = await db.role.findUnique({ where: { id: roleId } });
  if (!target || !role) return { error: 'Not found.' };

  // Never leave the organisation without a President.
  if (target.role.key === 'president' && role.key !== 'president') {
    const presidents = await db.user.count({ where: { role: { key: 'president' }, isActive: true } });
    if (presidents <= 1) return { error: 'There must always be one President. Appoint the new one first.' };
  }

  await db.user.update({ where: { id: userId }, data: { roleId } });
  await db.auditLog.create({
    data: { actorId: actor.id, action: 'role.change', target: target.name, before: target.role.name, after: role.name },
  });
  revalidatePath('/admin');
  revalidatePath('/team');
  return { ok: true };
}

export async function setUserActive(userId: string, active: boolean) {
  const actor = await requireUser();
  if (!can(actor, 'admin:users')) return { error: 'You cannot change members.' };
  if (userId === actor.id) return { error: 'You cannot deactivate yourself.' };

  const target = await db.user.findUnique({ where: { id: userId } });
  await db.user.update({
    where: { id: userId },
    data: {
      isActive: active,
      // Ends any session they already have open.
      sessionEpoch: { increment: 1 },
    },
  });
  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: active ? 'user.activate' : 'user.deactivate',
      target: target?.name ?? userId,
    },
  });
  revalidatePath('/admin');
  return { ok: true };
}

/* ---------------------------------------------------- admin: people, roles */

const HEX = /^#[0-9a-fA-F]{6}$/;
const MIN_PASSWORD = 10;

/** Every field on a member, edited by an admin. Each change is audited. */
export async function adminUpdateUser(data: FormData) {
  const actor = await requireUser();
  if (!can(actor, 'admin:users')) return { error: 'You cannot change members.' };
  const userId = validId(data.get('id'));
  const target = userId
    ? await db.user.findUnique({ where: { id: userId }, include: { role: true, memberships: true } })
    : null;
  if (!target) return { error: 'Member not found.' };

  const name = text(data.get('name'), BOUND.name);
  if (!name) return { error: 'A member needs a name.' };
  const mail = validEmail(data.get('email'));
  if (!mail) return { error: 'That email address does not look right.' };
  if (mail !== target.email) {
    const taken = await db.user.findUnique({ where: { email: mail } });
    if (taken) return { error: 'Another member already uses that email.' };
  }
  const accentIn = String(data.get('accent') ?? '');
  const accent = HEX.test(accentIn) ? accentIn : target.accent;

  // Role: same rules as the role menu.
  let roleId = target.roleId;
  const wantedRole = validId(data.get('roleId'));
  if (wantedRole && wantedRole !== target.roleId) {
    if (!can(actor, 'admin:roles')) return { error: 'You cannot change roles.' };
    const role = await db.role.findUnique({ where: { id: wantedRole } });
    if (!role) return { error: 'Role not found.' };
    if (target.role.key === 'president' && role.key !== 'president') {
      const presidents = await db.user.count({ where: { role: { key: 'president' }, isActive: true } });
      if (presidents <= 1) return { error: 'There must always be one President. Appoint the new one first.' };
    }
    roleId = role.id;
  }

  // Active: you cannot switch yourself off.
  const isActive = data.get('isActive') === 'on';
  if (!isActive && target.id === actor.id) return { error: 'You cannot deactivate yourself.' };

  const before = {
    name: target.name,
    email: target.email,
    title: target.title ?? '',
    company: target.company ?? '',
    phone: target.phone ?? '',
    role: target.role.name,
    active: target.isActive ? 'active' : 'inactive',
  };

  const updated = await db.user.update({
    where: { id: target.id },
    data: {
      name,
      email: mail,
      title: optionalText(data.get('title'), BOUND.title),
      company: optionalText(data.get('company'), BOUND.name),
      phone: optionalText(data.get('phone'), 40),
      accent,
      roleId,
      isActive,
      // Email, role or access changed → end the sessions they have open.
      ...(mail !== target.email || roleId !== target.roleId || isActive !== target.isActive
        ? { sessionEpoch: { increment: 1 } }
        : {}),
    },
    include: { role: true },
  });

  // Workstreams: replace the set.
  const wanted = new Set(idList(data.getAll('workstreamIds')));
  const current = new Set(target.memberships.map((m) => m.workstreamId));
  const valid = await db.workstream.findMany({ where: { id: { in: [...wanted] } }, select: { id: true } });
  const keep = new Set(valid.map((w) => w.id));
  await db.membership.deleteMany({ where: { userId: target.id, workstreamId: { notIn: [...keep] } } });
  for (const w of keep) {
    if (!current.has(w)) await db.membership.create({ data: { userId: target.id, workstreamId: w } });
  }

  const after = {
    name: updated.name,
    email: updated.email,
    title: updated.title ?? '',
    company: updated.company ?? '',
    phone: updated.phone ?? '',
    role: updated.role.name,
    active: updated.isActive ? 'active' : 'inactive',
  };
  for (const k of Object.keys(before) as (keyof typeof before)[]) {
    if (before[k] !== after[k]) {
      await db.auditLog.create({
        data: { actorId: actor.id, action: `user.${k}`, target: updated.name, before: before[k] || '—', after: after[k] || '—' },
      });
    }
  }
  const wsChanged = keep.size !== current.size || [...keep].some((w) => !current.has(w));
  if (wsChanged) {
    await db.auditLog.create({ data: { actorId: actor.id, action: 'user.workstreams', target: updated.name } });
  }

  revalidatePath('/admin');
  revalidatePath('/team');
  return { ok: true };
}

/** Sets a new password for a member and signs them out everywhere. */
export async function adminSetPassword(userId: string, password: string) {
  const actor = await requireUser();
  if (!can(actor, 'admin:users')) return { error: 'You cannot change members.' };
  const id = validId(userId);
  const target = id ? await db.user.findUnique({ where: { id } }) : null;
  if (!target) return { error: 'Member not found.' };
  const pw = String(password ?? '');
  if (pw.length < MIN_PASSWORD || pw.length > 200) return { error: `Use at least ${MIN_PASSWORD} characters.` };

  await db.user.update({
    where: { id: target.id },
    data: { passwordHash: await hashPassword(pw), sessionEpoch: { increment: 1 } },
  });
  await db.auditLog.create({ data: { actorId: actor.id, action: 'user.password', target: target.name } });
  return { ok: true };
}

/** Issues a new account. */
export async function adminCreateUser(data: FormData) {
  const actor = await requireUser();
  if (!can(actor, 'admin:users')) return { error: 'You cannot add members.' };

  const name = text(data.get('name'), BOUND.name);
  if (!name) return { error: 'A member needs a name.' };
  const mail = validEmail(data.get('email'));
  if (!mail) return { error: 'That email address does not look right.' };
  if (await db.user.findUnique({ where: { email: mail } })) return { error: 'Another member already uses that email.' };
  const pw = String(data.get('password') ?? '');
  if (pw.length < MIN_PASSWORD || pw.length > 200) return { error: `Use a password of at least ${MIN_PASSWORD} characters.` };

  const roleId = validId(data.get('roleId'));
  const role = roleId ? await db.role.findUnique({ where: { id: roleId } }) : null;
  if (!role) return { error: 'Choose a role.' };
  // Anyone but a role-admin can only issue the most junior role.
  if (!can(actor, 'admin:roles')) {
    const junior = await db.role.findFirst({ orderBy: { level: 'desc' } });
    if (role.id !== junior?.id) return { error: 'You can only add members with the most junior role.' };
  }

  const accentIn = String(data.get('accent') ?? '');
  const created = await db.user.create({
    data: {
      name,
      email: mail,
      passwordHash: await hashPassword(pw),
      title: optionalText(data.get('title'), BOUND.title),
      company: optionalText(data.get('company'), BOUND.name),
      phone: optionalText(data.get('phone'), 40),
      accent: HEX.test(accentIn) ? accentIn : '#1D6FE0',
      roleId: role.id,
    },
  });
  const ws = await db.workstream.findMany({ where: { id: { in: idList(data.getAll('workstreamIds')) } }, select: { id: true } });
  for (const w of ws) await db.membership.create({ data: { userId: created.id, workstreamId: w.id } });

  await db.auditLog.create({ data: { actorId: actor.id, action: 'user.create', target: name, after: role.name } });
  revalidatePath('/admin');
  revalidatePath('/team');
  return { ok: true, id: created.id };
}

/** Rename a role or change its description. Permissions stay in the matrix. */
export async function adminUpdateRole(data: FormData) {
  const actor = await requireUser();
  if (!can(actor, 'admin:permissions')) return { error: 'Only the President can edit roles.' };
  const id = validId(data.get('id'));
  const role = id ? await db.role.findUnique({ where: { id } }) : null;
  if (!role) return { error: 'Role not found.' };
  const name = text(data.get('name'), BOUND.name);
  if (!name) return { error: 'A role needs a name.' };
  const description = optionalText(data.get('description'), BOUND.shortText);
  await db.role.update({ where: { id: role.id }, data: { name, description } });
  if (name !== role.name) {
    await db.auditLog.create({ data: { actorId: actor.id, action: 'role.rename', target: role.name, before: role.name, after: name } });
  }
  revalidatePath('/admin');
  revalidatePath('/team');
  return { ok: true };
}

/** Rename a workstream, recolour it, describe it, or change its lead. */
export async function adminUpdateWorkstream(data: FormData) {
  const actor = await requireUser();
  if (!can(actor, 'admin:permissions')) return { error: 'Only the President can edit workstreams.' };
  const id = validId(data.get('id'));
  const ws = id ? await db.workstream.findUnique({ where: { id } }) : null;
  if (!ws) return { error: 'Workstream not found.' };
  const name = text(data.get('name'), BOUND.name);
  if (!name) return { error: 'A workstream needs a name.' };
  const colorIn = String(data.get('color') ?? '');
  const leadId = validId(data.get('leadId'));

  await db.workstream.update({
    where: { id: ws.id },
    data: {
      name,
      description: optionalText(data.get('description'), BOUND.shortText),
      color: HEX.test(colorIn) ? colorIn : ws.color,
      leadId: leadId ?? null,
    },
  });
  await db.auditLog.create({
    data: { actorId: actor.id, action: 'workstream.update', target: name, before: ws.name !== name ? ws.name : null, after: ws.name !== name ? name : null },
  });
  revalidatePath('/admin');
  revalidatePath('/team');
  revalidatePath('/tasks');
  return { ok: true };
}

export async function updateProfile(data: FormData) {
  const user = await requireUser();
  const name = text(data.get('name'), BOUND.name);
  if (!name) return { error: 'Your profile needs a name.' };

  await db.user.update({
    where: { id: user.id },
    data: {
      name,
      title: optionalText(data.get('title'), BOUND.title),
      company: optionalText(data.get('company'), BOUND.name),
      phone: optionalText(data.get('phone'), 40),
    },
  });
  revalidatePath('/profile');
  revalidatePath('/team');
  revalidatePath('/admin');
  return { ok: true };
}

export async function updateEvent(data: FormData) {
  const user = await requireUser();
  if (!can(user, 'admin:event')) return { error: 'You cannot edit the event.' };
  const event = await db.event.findFirst({ where: { isCurrent: true } });
  if (!event) return { error: 'No active cycle.' };

  await db.event.update({
    where: { id: event.id },
    data: {
      name: text(data.get('name'), BOUND.title) || event.name,
      theme: optionalText(data.get('theme'), BOUND.shortText),
      dayOneTheme: optionalText(data.get('dayOneTheme'), BOUND.shortText),
      dayTwoTheme: optionalText(data.get('dayTwoTheme'), BOUND.shortText),
      venue: optionalText(data.get('venue'), BOUND.title),
      city: optionalText(data.get('city'), BOUND.name),
      startDate: validDate(data.get('startDate')) ?? event.startDate,
      endDate: validDate(data.get('endDate')) ?? event.endDate,
      goalRegistrants: wholeNumber(data.get('goalRegistrants'), 0, 100000, event.goalRegistrants),
      goalOrganizations: wholeNumber(data.get('goalOrganizations'), 0, 10000, event.goalOrganizations),
    },
  });
  revalidatePath('/admin');
  revalidatePath('/dashboard');
  return { ok: true };
}

/* -------------------------------------------------------------- attendees */

const TICKET_TYPES = ['General', 'VIP', 'Student', 'Speaker'] as const;
const ATTENDEE_STATUSES = ['Confirmed', 'Pending', 'Waitlist', 'Cancelled'] as const;

export async function saveAttendee(data: FormData) {
  const user = await requireUser();
  if (!can(user, 'attendees:edit')) return { error: 'You cannot add or edit attendees.' };

  const id = validId(data.get('id'));
  const existing = id ? await db.attendee.findUnique({ where: { id } }) : null;
  if (id && !existing) return { error: 'Attendee not found.' };

  const name = text(data.get('name'), BOUND.name);
  if (!name) return { error: 'An attendee needs a name.' };

  // Email is personal data: only someone who can see it may set it. Everyone
  // else leaves the stored address untouched.
  let email = existing?.email ?? null;
  if (can(user, 'attendees:contact')) {
    const raw = text(data.get('email'), BOUND.email);
    email = raw ? validEmail(raw) : null;
    if (raw && !email) return { error: 'That email address does not look right.' };
  }

  const fields = {
    name,
    company: optionalText(data.get('company'), BOUND.name),
    email,
    ticketType: oneOf(data.get('ticketType'), TICKET_TYPES, 'General'),
    status: oneOf(data.get('status'), ATTENDEE_STATUSES, 'Pending'),
    paid: data.get('paid') === 'on' || data.get('paid') === 'true',
    optIn: data.get('optIn') === 'on' || data.get('optIn') === 'true',
    attended: data.get('attended') === 'on' || data.get('attended') === 'true',
    source: data.has('source') ? oneOf(data.get('source'), ['', ...SOURCES] as const, '') || null : existing?.source ?? null,
  };

  let eventId = existing?.eventId ?? null;
  if (!existing) {
    // A registration for a named event (from the event page), else the current cycle.
    const requested = validId(data.get('eventId'));
    const event = requested
      ? await db.event.findUnique({ where: { id: requested }, select: { id: true } })
      : await db.event.findFirst({ where: { isCurrent: true }, select: { id: true } });
    eventId = event?.id ?? null;
  }

  // Match the registration to a person in the membership database by email,
  // so their history builds itself instead of being typed twice.
  const contactId = email ? await linkContact(email, name, fields.company, fields.source, fields.optIn, eventId) : existing?.contactId ?? null;

  if (existing) {
    await db.attendee.update({ where: { id: existing.id }, data: { ...fields, contactId } });
  } else {
    await db.attendee.create({ data: { ...fields, eventId, contactId } });
  }
  if (eventId) revalidatePath(`/events/${eventId}`);
  await log(user.id, existing ? 'updated' : 'registered', 'attendee', `${name} · ${fields.ticketType} · ${fields.status}`);
  revalidatePath('/attendees');
  revalidatePath('/dashboard');
  return { ok: true };
}

export async function deleteAttendee(id: string) {
  const user = await requireUser();
  if (!can(user, 'attendees:edit')) return { error: 'You cannot remove attendees.' };
  const aid = validId(id);
  const row = aid ? await db.attendee.findUnique({ where: { id: aid } }) : null;
  if (!row) return { error: 'Attendee not found.' };
  await db.attendee.delete({ where: { id: row.id } });
  await log(user.id, 'removed', 'attendee', row.name);
  revalidatePath('/attendees');
  revalidatePath('/dashboard');
  return { ok: true };
}

/* ---------------------------------------------------------------- vendors */

const PAYMENT_STATUSES = ['Not started', 'Quoted', 'Deposit paid', 'Paid'] as const;

/** Workstream + ownership the vendors:edit scope is checked against. */
async function vendorRecord(workstreamId: string | null, ownerId: string | null) {
  const ws = workstreamId
    ? await db.workstream.findUnique({ where: { id: workstreamId }, select: { id: true, restricted: true } })
    : null;
  return { ownerId, workstreamId: ws?.id ?? null, workstream: ws };
}

export async function saveVendor(data: FormData) {
  const user = await requireUser();
  if (scopeOf(user, 'vendors:edit') === 'none') return { error: 'You cannot edit vendors.' };

  const id = validId(data.get('id'));
  const existing = id ? await db.vendor.findUnique({ where: { id }, include: { workstream: true } }) : null;
  if (id && !existing) return { error: 'Vendor not found.' };
  if (existing && !allows(user, 'vendors:edit', existing)) return { error: 'This vendor is outside what you can edit.' };

  const name = text(data.get('name'), BOUND.name);
  const service = text(data.get('service'), BOUND.shortText);
  if (!name) return { error: 'A vendor needs a name.' };
  if (!service) return { error: 'Say what the vendor supplies.' };

  const ownerId = validId(data.get('ownerId'));
  const target = await vendorRecord(validId(data.get('workstreamId')), ownerId);
  if (!allows(user, 'vendors:edit', target)) {
    return { error: 'Pick one of your own workstreams, or make yourself the owner.' };
  }

  // Amounts are Finance: without finance:edit the stored amount is kept.
  let amount = existing?.amount ?? null;
  if (scopeOf(user, 'finance:edit') !== 'none') {
    const raw = String(data.get('amount') ?? '').replace(/[$,\s]/g, '');
    if (raw) {
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0 || n > 10_000_000) return { error: 'The amount must be a positive number.' };
      amount = Math.round(n * 100) / 100;
    } else amount = null;
  }

  const fields = {
    name,
    service,
    paymentMethod: optionalText(data.get('paymentMethod'), BOUND.name),
    paymentStatus: oneOf(data.get('paymentStatus'), PAYMENT_STATUSES, 'Not started'),
    dueDate: validDate(data.get('dueDate')),
    notes: optionalText(data.get('notes'), BOUND.notes),
    ownerId: target.ownerId,
    workstreamId: target.workstreamId,
    amount,
  };

  if (existing) {
    await db.vendor.update({ where: { id: existing.id }, data: fields });
  } else {
    const event = await db.event.findFirst({ where: { isCurrent: true }, select: { id: true } });
    await db.vendor.create({ data: { ...fields, eventId: event?.id ?? null } });
  }
  await log(user.id, existing ? 'updated' : 'added', 'vendor', `${name} · ${service} · ${fields.paymentStatus}`);
  if (fields.ownerId && fields.ownerId !== existing?.ownerId) {
    await notify(fields.ownerId, user.id, `${user.name} made you the owner of vendor ${name}`, '/logistics');
  }
  revalidatePath('/logistics');
  return { ok: true };
}

export async function deleteVendor(id: string) {
  const user = await requireUser();
  const vid = validId(id);
  const row = vid ? await db.vendor.findUnique({ where: { id: vid }, include: { workstream: true } }) : null;
  if (!row) return { error: 'Vendor not found.' };
  if (!allows(user, 'vendors:edit', row)) return { error: 'You cannot remove this vendor.' };
  await db.vendor.delete({ where: { id: row.id } });
  await log(user.id, 'removed', 'vendor', row.name);
  revalidatePath('/logistics');
  return { ok: true };
}

/* ------------------------------------------------------- notes → tasks */

/**
 * Creates the reviewed drafts from "Tasks from notes" in one go. Each row is
 * validated like a single new task; rows that fail are skipped and reported.
 */
export async function createTasksFromNotes(rows: unknown) {
  const user = await requireUser();
  if (scopeOf(user, 'tasks:edit') === 'none') return { error: 'You cannot create tasks.' };
  if (!Array.isArray(rows) || rows.length === 0) return { error: 'Nothing to create.' };
  if (rows.length > 60) return { error: 'Create at most 60 tasks at a time.' };

  const event = await db.event.findFirst({ where: { isCurrent: true }, select: { id: true } });
  const streams = await db.workstream.findMany({ select: { id: true, name: true, restricted: true } });
  const people = new Set((await db.user.findMany({ where: { isActive: true }, select: { id: true } })).map((u) => u.id));
  const seeFinance = can(user, 'finance:view');

  let created = 0;
  const skipped: string[] = [];
  for (const r of rows as Record<string, unknown>[]) {
    const title = text(r?.title, BOUND.title);
    if (!title) { skipped.push('(empty title)'); continue; }
    const ws = streams.find((w) => w.id === validId(r?.workstreamId));
    if (!ws || (ws.restricted && !seeFinance)) { skipped.push(title); continue; }
    const ownerId = validId(r?.ownerId);
    const task = await db.task.create({
      data: {
        title,
        description: optionalText(r?.source ? `From meeting notes: “${r.source}”` : '', BOUND.notes),
        category: ws.name,
        priority: oneOf(r?.priority, STATUSES.priority, 'medium'),
        status: 'todo',
        dueDate: validDate(r?.dueDate),
        workstreamId: ws.id,
        ownerId: ownerId && people.has(ownerId) ? ownerId : user.id,
        createdById: user.id,
        eventId: event?.id,
      },
    });
    created++;
    await notify(task.ownerId, user.id, `${user.name} assigned ${title} to you`, `/tasks/${task.id}`);
  }
  if (created) await log(user.id, 'created', 'task', `${created} tasks from meeting notes`);
  revalidatePath('/tasks');
  revalidatePath('/dashboard');
  return { ok: true, created, skipped };
}

/* ------------------------------------------------------- membership linking */

/**
 * Finds or creates the membership-database record for a registrant and makes
 * sure their history shows they registered for this event. Opting in on any
 * registration opts the person in; it never silently opts them out.
 */
async function linkContact(
  email: string,
  name: string,
  company: string | null,
  source: string | null,
  optIn: boolean,
  eventId: string | null,
): Promise<string> {
  let contact = await db.contact.findUnique({ where: { email } });
  if (!contact) {
    const org = company ? await upsertOrganization(company) : null;
    contact = await db.contact.create({
      data: {
        name,
        email,
        organizationId: org?.id ?? null,
        source: source && (SOURCES as readonly string[]).includes(source) ? source : 'event',
        optIn,
        optInAt: optIn ? new Date() : null,
      },
    });
  } else if (optIn && !contact.optIn) {
    await db.contact.update({ where: { id: contact.id }, data: { optIn: true, optInAt: new Date() } });
  }
  if (eventId) {
    const already = await db.contactRole.findFirst({ where: { contactId: contact.id, role: 'attendee', eventId } });
    if (!already) {
      const ev = await db.event.findUnique({ where: { id: eventId }, select: { startDate: true, endDate: true } });
      await db.contactRole.create({
        data: { contactId: contact.id, role: 'attendee', eventId, startedAt: ev?.startDate ?? new Date(), endedAt: ev?.endDate ?? null },
      });
    }
  }
  revalidatePath('/members');
  return contact.id;
}

async function upsertOrganization(name: string) {
  const clean = text(name, BOUND.name);
  if (!clean) return null;
  return db.organization.upsert({ where: { name: clean }, update: {}, create: { name: clean } });
}

/* ------------------------------------------------------------------ pages */

export async function savePage(data: FormData) {
  const user = await requireUser();
  if (scopeOf(user, 'pages:edit') === 'none') return { error: 'You cannot write pages.' };

  const pid = validId(data.get('id'));
  const existing = pid ? await db.page.findUnique({ where: { id: pid } }) : null;
  if (pid && !existing) return { error: 'Page not found.' };
  if (existing && !allows(user, 'pages:edit', { ownerId: existing.authorId })) return { error: 'You can only edit pages you wrote.' };

  const title = text(data.get('title'), BOUND.title);
  if (!title) return { error: 'Give the page a title.' };
  const slug = slugify(text(data.get('slug'), 80) || title);
  if (!validSlug(slug)) return { error: 'That web address is not allowed. Use letters, numbers and dashes.' };
  const clash = await db.page.findUnique({ where: { slug } });
  if (clash && clash.id !== existing?.id) return { error: `Another page already uses /p/${slug}.` };

  const ctaUrlRaw = text(data.get('ctaUrl'), 500);
  const ctaUrl = safeUrl(ctaUrlRaw);
  if (ctaUrlRaw && !ctaUrl) return { error: 'The button link must start with https:// or /.' };

  const fields = {
    title,
    slug,
    summary: optionalText(data.get('summary'), BOUND.shortText),
    template: oneOf(data.get('template'), TEMPLATES, 'program'),
    body: text(data.get('body'), 20000),
    ctaLabel: optionalText(data.get('ctaLabel'), 60),
    ctaUrl,
    workstreamId: validId(data.get('workstreamId')),
    eventId: validId(data.get('eventId')),
  };

  const page = existing
    ? await db.page.update({ where: { id: existing.id }, data: fields })
    : await db.page.create({ data: { ...fields, authorId: user.id, status: 'draft' } });
  await log(user.id, existing ? 'updated' : 'created', 'page', title, page.id);
  revalidatePath('/pages');
  revalidatePath(`/p/${slug}`);
  if (existing && existing.slug !== slug) revalidatePath(`/p/${existing.slug}`);
  return { ok: true, id: page.id };
}

export async function setPageStatus(pageId: string, status: string) {
  const user = await requireUser();
  if (!can(user, 'pages:publish')) return { error: 'You cannot publish pages.' };
  const page = validId(pageId) ? await db.page.findUnique({ where: { id: pageId } }) : null;
  if (!page) return { error: 'Page not found.' };
  const next = oneOf(status, ['draft', 'published'] as const, 'draft');
  await db.page.update({
    where: { id: page.id },
    data: { status: next, publishedAt: next === 'published' ? page.publishedAt ?? new Date() : page.publishedAt },
  });
  await db.auditLog.create({ data: { actorId: user.id, action: `page.${next}`, target: `/p/${page.slug}` } });
  await log(user.id, next === 'published' ? 'published' : 'unpublished', 'page', page.title, page.id);
  revalidatePath('/pages');
  revalidatePath(`/pages/${page.id}`);
  revalidatePath(`/p/${page.slug}`);
  return { ok: true };
}

export async function deletePage(pageId: string) {
  const user = await requireUser();
  const page = validId(pageId) ? await db.page.findUnique({ where: { id: pageId } }) : null;
  if (!page) return { error: 'Page not found.' };
  if (page.status === 'published' && !can(user, 'pages:publish')) return { error: 'Unpublish the page first.' };
  if (!allows(user, 'pages:edit', { ownerId: page.authorId })) return { error: 'You can only delete pages you wrote.' };
  await db.page.delete({ where: { id: page.id } });
  await db.auditLog.create({ data: { actorId: user.id, action: 'page.delete', target: `/p/${page.slug}` } });
  revalidatePath('/pages');
  return { ok: true };
}

/* ---------------------------------------------------- membership database */

export async function saveContact(data: FormData) {
  const user = await requireUser();
  if (!can(user, 'members:edit')) return { error: 'You cannot edit the membership database.' };

  const cid = validId(data.get('id'));
  const existing = cid ? await db.contact.findUnique({ where: { id: cid } }) : null;
  if (cid && !existing) return { error: 'Person not found.' };

  const name = text(data.get('name'), BOUND.name);
  if (!name) return { error: 'A person needs a name.' };

  let email = existing?.email ?? null;
  if (can(user, 'members:contact')) {
    const raw = text(data.get('email'), BOUND.email);
    email = raw ? validEmail(raw) : null;
    if (raw && !email) return { error: 'That email address does not look right.' };
    if (email) {
      const clash = await db.contact.findUnique({ where: { email } });
      if (clash && clash.id !== existing?.id) return { error: `${clash.name} already has that email.` };
    }
  }

  const orgName = text(data.get('organization'), BOUND.name);
  const org = orgName ? await upsertOrganization(orgName) : null;
  const optIn = data.get('optIn') === 'on';
  const tags = text(data.get('tags'), BOUND.shortText)
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 12)
    .join(', ');

  const fields = {
    name,
    email,
    title: optionalText(data.get('title'), BOUND.title),
    organizationId: org?.id ?? null,
    source: oneOf(data.get('source'), SOURCES, (existing?.source as any) ?? 'other'),
    sourceDetail: optionalText(data.get('sourceDetail'), BOUND.shortText),
    optIn,
    optInAt: optIn ? existing?.optInAt ?? new Date() : null,
    tags: tags || null,
    notes: optionalText(data.get('notes'), BOUND.notes),
  };

  let contactId: string;
  if (existing) {
    await db.contact.update({ where: { id: existing.id }, data: fields });
    contactId = existing.id;
  } else {
    const firstRole = oneOf(data.get('role'), CONTACT_ROLES, 'attendee');
    const created = await db.contact.create({
      data: {
        ...fields,
        roles: { create: { role: firstRole, startedAt: validDate(data.get('since')) ?? new Date() } },
      },
    });
    contactId = created.id;
  }
  await log(user.id, existing ? 'updated' : 'added', 'contact', name, contactId);
  revalidatePath('/members');
  revalidatePath(`/members/${contactId}`);
  return { ok: true, id: contactId };
}

export async function addContactRole(data: FormData) {
  const user = await requireUser();
  if (!can(user, 'members:edit')) return { error: 'You cannot edit the membership database.' };
  const contactId = validId(data.get('contactId'));
  const contact = contactId ? await db.contact.findUnique({ where: { id: contactId } }) : null;
  if (!contact) return { error: 'Person not found.' };
  const role = oneOf(data.get('role'), CONTACT_ROLES, 'member');
  const startedAt = validDate(data.get('startedAt')) ?? new Date();
  const endedAt = validDate(data.get('endedAt'));
  if (endedAt && endedAt < startedAt) return { error: 'The end date is before the start date.' };
  await db.contactRole.create({
    data: { contactId: contact.id, role, startedAt, endedAt, note: optionalText(data.get('note'), BOUND.shortText) },
  });
  await log(user.id, 'added', 'contact', `${contact.name} → ${role}`, contact.id);
  revalidatePath('/members');
  revalidatePath(`/members/${contact.id}`);
  return { ok: true };
}

export async function endContactRole(roleId: string) {
  const user = await requireUser();
  if (!can(user, 'members:edit')) return { error: 'You cannot edit the membership database.' };
  const row = validId(roleId) ? await db.contactRole.findUnique({ where: { id: roleId } }) : null;
  if (!row) return { error: 'Not found.' };
  await db.contactRole.update({ where: { id: row.id }, data: { endedAt: row.endedAt ? null : new Date() } });
  revalidatePath(`/members/${row.contactId}`);
  revalidatePath('/members');
  return { ok: true };
}

export async function deleteContactRole(roleId: string) {
  const user = await requireUser();
  if (!can(user, 'members:edit')) return { error: 'You cannot edit the membership database.' };
  const row = validId(roleId) ? await db.contactRole.findUnique({ where: { id: roleId } }) : null;
  if (!row) return { error: 'Not found.' };
  await db.contactRole.delete({ where: { id: row.id } });
  revalidatePath(`/members/${row.contactId}`);
  revalidatePath('/members');
  return { ok: true };
}

export async function saveOrganization(data: FormData) {
  const user = await requireUser();
  if (!can(user, 'members:edit')) return { error: 'You cannot edit the membership database.' };
  const oid = validId(data.get('id'));
  const org = oid ? await db.organization.findUnique({ where: { id: oid } }) : null;
  if (!org) return { error: 'Organisation not found.' };
  const isMember = data.get('isMember') === 'on';
  const memberSince = isMember ? validDate(data.get('memberSince')) ?? org.memberSince ?? new Date() : null;
  await db.organization.update({
    where: { id: org.id },
    data: {
      kind: oneOf(data.get('kind'), ORG_KINDS, org.kind as any),
      isMember,
      memberSince,
      notes: optionalText(data.get('notes'), BOUND.notes),
    },
  });
  // Keep the association history in step, so ticking or unticking "member" here
  // is remembered instead of overwritten.
  const openRow = await db.organizationRole.findFirst({ where: { organizationId: org.id, kind: 'member', endedAt: null } });
  if (isMember) {
    if (openRow) await db.organizationRole.update({ where: { id: openRow.id }, data: { startedAt: memberSince! } });
    else await db.organizationRole.create({ data: { organizationId: org.id, kind: 'member', startedAt: memberSince! } });
  } else if (openRow) {
    await db.organizationRole.update({ where: { id: openRow.id }, data: { endedAt: new Date() } });
  } else if (org.isMember && org.memberSince) {
    await db.organizationRole.create({
      data: { organizationId: org.id, kind: 'member', startedAt: org.memberSince, endedAt: new Date() },
    });
  }
  await log(user.id, 'updated', 'organization', org.name, org.id);
  revalidatePath('/members');
  revalidatePath('/journeys');
  return { ok: true };
}

/** Writes the open "member" row back onto the organisation's own fields. */
async function syncOrgMembership(organizationId: string) {
  const open = await db.organizationRole.findFirst({
    where: { organizationId, kind: 'member', endedAt: null },
    orderBy: { startedAt: 'asc' },
  });
  await db.organization.update({
    where: { id: organizationId },
    data: { isMember: !!open, memberSince: open?.startedAt ?? null },
  });
}

export async function addOrgAssociation(data: FormData) {
  const user = await requireUser();
  if (!can(user, 'members:edit')) return { error: 'You cannot edit the membership database.' };
  const oid = validId(data.get('organizationId'));
  const org = oid ? await db.organization.findUnique({ where: { id: oid } }) : null;
  if (!org) return { error: 'Organisation not found.' };
  const kind = oneOf(data.get('kind'), ASSOCIATIONS, 'member');
  const startedAt = validDate(data.get('startedAt'));
  if (!startedAt) return { error: 'Add the date it started.' };
  const endedAt = validDate(data.get('endedAt'));
  if (endedAt && endedAt < startedAt) return { error: 'The end date is before the start date.' };
  if (kind === 'member') {
    // Members entered before this history existed have only a "since" date: give
    // it a row first, or the sync below would drop their membership.
    const open = await db.organizationRole.findFirst({ where: { organizationId: org.id, kind, endedAt: null } });
    if (org.isMember && !open) {
      await db.organizationRole.create({ data: { organizationId: org.id, kind, startedAt: org.memberSince ?? org.createdAt } });
    }
    if (org.isMember && !endedAt) return { error: `${org.name} is already a current member. End that first, or change its date with Edit.` };
  }
  await db.organizationRole.create({
    data: { organizationId: org.id, kind, startedAt, endedAt, note: optionalText(data.get('note'), BOUND.shortText) },
  });
  if (kind === 'member') await syncOrgMembership(org.id);
  await log(user.id, 'added', 'organization', `${org.name} → ${ASSOCIATION_LABEL[kind]}`, org.id);
  revalidatePath('/journeys');
  revalidatePath('/members');
  return { ok: true };
}

export async function endOrgAssociation(rowId: string) {
  const user = await requireUser();
  if (!can(user, 'members:edit')) return { error: 'You cannot edit the membership database.' };
  const row = validId(rowId) ? await db.organizationRole.findUnique({ where: { id: rowId } }) : null;
  if (!row) return { error: 'Not found.' };
  await db.organizationRole.update({ where: { id: row.id }, data: { endedAt: row.endedAt ? null : new Date() } });
  if (row.kind === 'member') await syncOrgMembership(row.organizationId);
  revalidatePath('/journeys');
  revalidatePath('/members');
  return { ok: true };
}

export async function deleteOrgAssociation(rowId: string) {
  const user = await requireUser();
  if (!can(user, 'members:edit')) return { error: 'You cannot edit the membership database.' };
  const row = validId(rowId) ? await db.organizationRole.findUnique({ where: { id: rowId } }) : null;
  if (!row) return { error: 'Not found.' };
  await db.organizationRole.delete({ where: { id: row.id } });
  if (row.kind === 'member') await syncOrgMembership(row.organizationId);
  revalidatePath('/journeys');
  revalidatePath('/members');
  return { ok: true };
}

/**
 * Gives someone who has a login their first dated entry, creating (or linking)
 * their membership record. This is how the existing team gets real start dates.
 */
export async function startJourney(data: FormData) {
  const user = await requireUser();
  if (!can(user, 'members:edit')) return { error: 'You cannot edit the membership database.' };
  const uid = validId(data.get('userId'));
  const person = uid ? await db.user.findUnique({ where: { id: uid } }) : null;
  if (!person) return { error: 'Person not found.' };
  const startedAt = validDate(data.get('startedAt'));
  if (!startedAt) return { error: 'Add the date they started.' };
  if (startedAt > new Date()) return { error: 'The start date is in the future.' };
  const role = oneOf(data.get('role'), CONTACT_ROLES, 'volunteer');

  const email = person.email.toLowerCase();
  const existing =
    (await db.contact.findUnique({ where: { userId: person.id } })) ?? (await db.contact.findUnique({ where: { email } }));
  if (existing?.userId && existing.userId !== person.id) return { error: 'That email belongs to another record.' };
  // The seeded accounts say "Member company" where the employer is unknown.
  const employer = person.company && person.company !== 'Member company' ? person.company : null;
  const org = !existing && employer ? await upsertOrganization(employer) : null;
  const contact = existing
    ? await db.contact.update({ where: { id: existing.id }, data: { userId: person.id } })
    : await db.contact.create({
        data: { name: person.name, email, title: person.title, organizationId: org?.id ?? null, userId: person.id },
      });
  await db.contactRole.create({ data: { contactId: contact.id, role, startedAt } });
  await log(user.id, 'added', 'contact', `${person.name} → ${role}`, contact.id);
  revalidatePath('/journeys');
  revalidatePath('/members');
  return { ok: true, id: contact.id };
}

/* ---------------------------------------------------------- workstream hub */

async function workstreamFor(id: unknown) {
  const wid = validId(id);
  return wid ? db.workstream.findUnique({ where: { id: wid } }) : null;
}

export async function createWorkstreamPost(data: FormData) {
  const user = await requireUser();
  const ws = await workstreamFor(data.get('workstreamId'));
  if (!ws) return { error: 'Workstream not found.' };
  if (!allows(user, 'updates:write', { workstreamId: ws.id, workstream: ws })) {
    return { error: 'Only members of this workstream can post here.' };
  }
  const title = text(data.get('title'), BOUND.title);
  if (!title) return { error: 'Give the update a title.' };
  const linkRaw = text(data.get('link'), 500);
  const link = safeUrl(linkRaw);
  if (linkRaw && !link) return { error: 'Links must start with https://.' };
  const post = await db.workstreamPost.create({
    data: {
      workstreamId: ws.id,
      kind: oneOf(data.get('kind'), ['update', 'resource', 'decision'] as const, 'update'),
      title,
      body: optionalText(data.get('body'), BOUND.notes),
      link,
      goalId: validId(data.get('goalId')),
      authorId: user.id,
    },
  });
  await log(user.id, 'posted', 'workstream', `${ws.name}: ${title}`, post.id);
  revalidatePath('/workstreams');
  revalidatePath(`/workstreams/${ws.key}`);
  return { ok: true };
}

export async function deleteWorkstreamPost(postId: string) {
  const user = await requireUser();
  const post = validId(postId)
    ? await db.workstreamPost.findUnique({ where: { id: postId }, include: { workstream: true } })
    : null;
  if (!post) return { error: 'Not found.' };
  const mine = post.authorId === user.id;
  if (!mine && scopeOf(user, 'updates:write') !== 'all') return { error: 'You can only remove your own posts.' };
  await db.workstreamPost.delete({ where: { id: post.id } });
  revalidatePath('/workstreams');
  revalidatePath(`/workstreams/${post.workstream.key}`);
  return { ok: true };
}

export async function togglePostPin(postId: string) {
  const user = await requireUser();
  const post = validId(postId)
    ? await db.workstreamPost.findUnique({ where: { id: postId }, include: { workstream: true } })
    : null;
  if (!post) return { error: 'Not found.' };
  if (!allows(user, 'updates:write', { workstreamId: post.workstreamId, workstream: post.workstream })) {
    return { error: 'You cannot pin here.' };
  }
  await db.workstreamPost.update({ where: { id: post.id }, data: { pinned: !post.pinned } });
  revalidatePath(`/workstreams/${post.workstream.key}`);
  return { ok: true };
}

export async function updateWorkstreamHub(data: FormData) {
  const user = await requireUser();
  const ws = await workstreamFor(data.get('workstreamId'));
  if (!ws) return { error: 'Workstream not found.' };
  const isLead = ws.leadId === user.id;
  if (!isLead && !can(user, 'goals:edit')) return { error: 'Only the lead or the board can change this.' };
  const goalIds = data.getAll('goalIds').map(validId).filter((x): x is string => !!x).slice(0, 20);
  await db.$transaction([
    db.workstream.update({ where: { id: ws.id }, data: { mission: optionalText(data.get('mission'), BOUND.shortText) } }),
    db.workstreamGoal.deleteMany({ where: { workstreamId: ws.id } }),
    ...goalIds.map((goalId) => db.workstreamGoal.create({ data: { workstreamId: ws.id, goalId } })),
  ]);
  revalidatePath('/workstreams');
  revalidatePath(`/workstreams/${ws.key}`);
  return { ok: true };
}

export async function saveGoal(data: FormData) {
  const user = await requireUser();
  if (!can(user, 'goals:edit')) return { error: 'You cannot edit DISCOVER goals.' };
  const title = text(data.get('title'), BOUND.title);
  if (!title) return { error: 'A goal needs a title.' };
  const gid = validId(data.get('id'));
  const fields = { title, description: optionalText(data.get('description'), BOUND.shortText) };
  if (gid) await db.orgGoal.update({ where: { id: gid }, data: fields });
  else {
    const count = await db.orgGoal.count();
    await db.orgGoal.create({ data: { ...fields, order: count } });
  }
  await db.auditLog.create({ data: { actorId: user.id, action: gid ? 'goal.update' : 'goal.create', target: title } });
  revalidatePath('/workstreams');
  return { ok: true };
}

export async function deleteGoal(goalId: string) {
  const user = await requireUser();
  if (!can(user, 'goals:edit')) return { error: 'You cannot edit DISCOVER goals.' };
  const goal = validId(goalId) ? await db.orgGoal.findUnique({ where: { id: goalId } }) : null;
  if (!goal) return { error: 'Not found.' };
  await db.workstreamPost.updateMany({ where: { goalId: goal.id }, data: { goalId: null } });
  await db.orgGoal.delete({ where: { id: goal.id } });
  await db.auditLog.create({ data: { actorId: user.id, action: 'goal.delete', target: goal.title } });
  revalidatePath('/workstreams');
  return { ok: true };
}

/* --------------------------------------------------- event run-sheet + edit */

async function editableEvent(user: Awaited<ReturnType<typeof requireUser>>, eventId: unknown) {
  const eid = validId(eventId);
  const event = eid ? await db.event.findUnique({ where: { id: eid }, include: { workstream: true } }) : null;
  if (!event) return null;
  return allows(user, 'tasks:edit', event) ? event : null;
}

export async function updateEventDetails(data: FormData) {
  const user = await requireUser();
  const event = await editableEvent(user, data.get('eventId'));
  if (!event) return { error: 'You cannot edit this event.' };
  const linkRaw = text(data.get('meetingUrl'), 500);
  const meetingUrl = safeUrl(linkRaw);
  if (linkRaw && (!meetingUrl || !meetingUrl.startsWith('https://'))) return { error: 'The meeting link must start with https://.' };
  const cap = text(data.get('capacity'), 7);
  const name = text(data.get('name'), BOUND.title);
  if (!name) return { error: 'Give the event a name.' };

  // A new workstream or owner has to exist, and a Finance one is not a choice
  // for someone who cannot see it.
  const wsId = validId(data.get('workstreamId'));
  const ws = wsId ? await workstreamFor(wsId) : null;
  if (wsId && (!ws || (ws.restricted && scopeOf(user, 'finance:view') === 'none'))) return { error: 'Workstream not found.' };
  const ownerId = validId(data.get('ownerId'));
  if (ownerId && !(await db.user.findUnique({ where: { id: ownerId }, select: { id: true } }))) return { error: 'Owner not found.' };

  // The summit's two days are set in Admin, so only smaller events move here.
  let startDate = event.startDate;
  if (event.kind !== 'summit') {
    const day = validDate(data.get('date'));
    if (!day) return { error: 'Pick a date.' };
    startDate = atTime(day, text(data.get('time'), 5));
  }
  const moved = startDate.getTime() - event.startDate.getTime();
  if (Math.abs(moved) >= 86_400_000) {
    const open = await db.eventChecklistItem.findMany({ where: { eventId: event.id, done: false, dueDate: { not: null } } });
    await db.$transaction(
      open.map((i) => db.eventChecklistItem.update({ where: { id: i.id }, data: { dueDate: new Date(i.dueDate!.getTime() + moved) } })),
    );
  }

  await db.event.update({
    where: { id: event.id },
    data: {
      name,
      description: optionalText(data.get('description'), BOUND.notes),
      venue: optionalText(data.get('venue'), BOUND.title),
      guest: optionalText(data.get('guest'), BOUND.name),
      guestTitle: optionalText(data.get('guestTitle'), BOUND.title),
      ownerId,
      workstreamId: ws?.id ?? null,
      startDate,
      endDate: new Date(event.endDate.getTime() + moved),
      ...(event.kind === 'summit' ? {} : { cycle: startDate.getFullYear() }),
      status: oneOf(data.get('status'), ['planning', 'scheduled', 'complete', 'cancelled'] as const, event.status as any),
      meetingUrl,
      capacity: cap ? wholeNumber(cap, 1, 100000, event.capacity ?? 100) : null,
    },
  });
  await log(user.id, 'updated', 'event', event.name, event.id);
  revalidatePath(`/events/${event.id}`);
  revalidatePath('/events');
  return { ok: true };
}

/**
 * Books the next one of a regular event: same team, place and checklist, on a
 * new date. What belongs to the old date (guest, link, registrations) stays there.
 */
export async function repeatEvent(data: FormData) {
  const user = await requireUser();
  const event = await editableEvent(user, data.get('eventId'));
  if (!event) return { error: 'You cannot repeat this event.' };
  if (event.kind === 'summit') return { error: 'A new Summit is set up in Admin.' };
  const day = validDate(data.get('date'));
  if (!day) return { error: 'Pick a date.' };
  const two = (n: number) => String(n).padStart(2, '0');
  const startDate = atTime(day, `${two(event.startDate.getHours())}:${two(event.startDate.getMinutes())}`);
  const shift = startDate.getTime() - event.startDate.getTime();
  const steps = await db.eventChecklistItem.findMany({ where: { eventId: event.id }, orderBy: { order: 'asc' } });
  const next = await db.event.create({
    data: {
      name: event.name,
      cycle: startDate.getFullYear(),
      kind: event.kind,
      description: event.description,
      startDate,
      endDate: new Date(event.endDate.getTime() + shift),
      venue: event.venue,
      city: event.city,
      ownerId: event.ownerId,
      hostId: event.hostId,
      workstreamId: event.workstreamId,
      capacity: event.capacity,
      status: 'planning',
      checklist: {
        create: steps.length
          ? steps.map((s) => ({ stage: s.stage, label: s.label, order: s.order, ownerId: s.ownerId, dueDate: s.dueDate ? new Date(s.dueDate.getTime() + shift) : null }))
          : standardChecklist(startDate, event.kind),
      },
    },
  });
  await log(user.id, 'created', 'event', next.name, next.id);
  revalidatePath('/events');
  return { ok: true, id: next.id };
}

export async function toggleChecklistItem(itemId: string) {
  const user = await requireUser();
  const item = validId(itemId) ? await db.eventChecklistItem.findUnique({ where: { id: itemId } }) : null;
  if (!item) return { error: 'Not found.' };
  const event = await editableEvent(user, item.eventId);
  // The person a step is assigned to can always tick it off.
  if (!event && item.ownerId !== user.id) return { error: 'You cannot change this checklist.' };
  await db.eventChecklistItem.update({
    where: { id: item.id },
    data: { done: !item.done, doneAt: item.done ? null : new Date() },
  });
  revalidatePath(`/events/${item.eventId}`);
  revalidatePath('/events');
  return { ok: true };
}

export async function addChecklistItem(data: FormData) {
  const user = await requireUser();
  const event = await editableEvent(user, data.get('eventId'));
  if (!event) return { error: 'You cannot change this checklist.' };
  const label = text(data.get('label'), BOUND.title);
  if (!label) return { error: 'Write what needs doing.' };
  const count = await db.eventChecklistItem.count({ where: { eventId: event.id } });
  await db.eventChecklistItem.create({
    data: {
      eventId: event.id,
      label,
      stage: oneOf(data.get('stage'), STAGES, 'setup'),
      ownerId: validId(data.get('ownerId')),
      dueDate: validDate(data.get('dueDate')),
      order: count,
    },
  });
  revalidatePath(`/events/${event.id}`);
  return { ok: true };
}

export async function assignChecklistItem(itemId: string, ownerId: string) {
  const user = await requireUser();
  const item = validId(itemId) ? await db.eventChecklistItem.findUnique({ where: { id: itemId } }) : null;
  if (!item) return { error: 'Not found.' };
  if (!(await editableEvent(user, item.eventId))) return { error: 'You cannot change this checklist.' };
  const owner = validId(ownerId);
  await db.eventChecklistItem.update({ where: { id: item.id }, data: { ownerId: owner } });
  if (owner) await notify(owner, user.id, `${user.name} gave you “${item.label}”`, `/events/${item.eventId}`);
  revalidatePath(`/events/${item.eventId}`);
  return { ok: true };
}

export async function deleteChecklistItem(itemId: string) {
  const user = await requireUser();
  const item = validId(itemId) ? await db.eventChecklistItem.findUnique({ where: { id: itemId } }) : null;
  if (!item) return { error: 'Not found.' };
  if (!(await editableEvent(user, item.eventId))) return { error: 'You cannot change this checklist.' };
  await db.eventChecklistItem.delete({ where: { id: item.id } });
  revalidatePath(`/events/${item.eventId}`);
  return { ok: true };
}

export async function addStandardChecklist(eventId: string) {
  const user = await requireUser();
  const event = await editableEvent(user, eventId);
  if (!event) return { error: 'You cannot change this checklist.' };
  const existing = await db.eventChecklistItem.count({ where: { eventId: event.id } });
  if (existing) return { error: 'This event already has a checklist.' };
  await db.eventChecklistItem.createMany({
    data: standardChecklist(event.startDate, event.kind).map((s) => ({ ...s, eventId: event.id })),
  });
  revalidatePath(`/events/${event.id}`);
  return { ok: true };
}
