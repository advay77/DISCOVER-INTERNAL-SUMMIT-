'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { createWorkstreamPost, deleteWorkstreamPost, togglePostPin } from '@/app/actions';

/** What each kind is for, and what to type for it. */
const KINDS: [key: string, label: string, prompt: string][] = [
  ['update', 'Update', 'What is your team working on?'],
  ['resource', 'Resource', 'Name the template, guide or folder'],
  ['decision', 'Decision', 'What was decided?'],
];

/** On a team's page the team is known; on the shared workspace you pick one of yours. */
export function PostComposer({
  workstreamId,
  teams,
  goals,
}: {
  workstreamId?: string;
  teams?: { id: string; name: string }[];
  goals: { id: string; title: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState('update');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  if (!open) {
    return (
      <div>
        <p className="mb-2 text-[13px] text-ink-muted">Share with the teams</p>
        <div className="flex flex-wrap gap-2">
          {KINDS.map(([k, l]) => (
            <button key={k} type="button" onClick={() => { setKind(k); setOpen(true); }} className="btn-ghost min-h-[40px] flex-1 sm:flex-none">
              {l === 'Update' ? 'Post an update' : l === 'Resource' ? 'Add a resource' : 'Record a decision'}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <form
      className="space-y-3 rounded-tile bg-panel/70 p-4"
      action={(fd) =>
        start(async () => {
          const res: any = await createWorkstreamPost(fd);
          if (res?.error) return setError(res.error);
          setError(null);
          setOpen(false);
          router.refresh();
        })
      }
    >
      {teams ? (
        <div>
          <label className="label" htmlFor="post-team">Team</label>
          <select id="post-team" name="workstreamId" className="input mt-1.5">
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
      ) : (
        <input type="hidden" name="workstreamId" value={workstreamId} />
      )}
      <input type="hidden" name="kind" value={kind} />
      <div className="flex flex-wrap gap-1.5">
        {KINDS.map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            aria-pressed={kind === k}
            className={clsx('min-h-[34px] rounded-full px-3.5 text-[13px] font-medium', kind === k ? 'bg-navy text-white' : 'bg-white text-ink-muted')}
          >
            {l}
          </button>
        ))}
      </div>
      <input name="title" required className="input" placeholder={KINDS.find(([k]) => k === kind)![2]} aria-label="Title" autoFocus />
      <textarea name="body" rows={3} className="input" placeholder="Details (optional)" aria-label="Details" />
      <div className="grid gap-2 sm:grid-cols-2">
        <input name="link" type="url" className="input" placeholder={kind === 'resource' ? 'Link to it, https://…' : 'Link (optional) https://…'} aria-label="Link" />
        <select name="goalId" className="input" aria-label="Goal" defaultValue="">
          <option value="">Not tied to a goal</option>
          {goals.map((g) => (
            <option key={g.id} value={g.id}>{g.title}</option>
          ))}
        </select>
      </div>
      {error && <p className="text-[12.5px] font-medium text-brick">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button>
        <button className="btn-primary btn-sm" disabled={pending}>{pending ? 'Posting…' : 'Post'}</button>
      </div>
    </form>
  );
}

export function PostActions({ postId, pinned, canPin, canDelete }: { postId: string; pinned: boolean; canPin: boolean; canDelete: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!canPin && !canDelete) return null;
  return (
    <span className="flex gap-3 text-[12px]">
      {canPin && (
        <button type="button" disabled={pending} className="font-medium text-ink-muted hover:text-ink" onClick={() => start(async () => { await togglePostPin(postId); router.refresh(); })}>
          {pinned ? 'Unpin' : 'Pin'}
        </button>
      )}
      {canDelete && (
        <button
          type="button"
          disabled={pending}
          className="font-medium text-ink-faint hover:text-brick"
          onClick={() => confirm('Remove this post?') && start(async () => { await deleteWorkstreamPost(postId); router.refresh(); })}
        >
          Remove
        </button>
      )}
    </span>
  );
}
