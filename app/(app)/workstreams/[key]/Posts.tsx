'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { createWorkstreamPost, deleteWorkstreamPost, togglePostPin } from '@/app/actions';

const KINDS: [string, string][] = [
  ['update', 'Update'],
  ['resource', 'Resource'],
  ['decision', 'Decision'],
];

export function PostComposer({ workstreamId, goals }: { workstreamId: string; goals: { id: string; title: string }[] }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState('update');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="w-full rounded-tile border border-dashed border-line-strong px-4 py-3 text-left text-[13.5px] text-ink-faint hover:border-ink/40 hover:text-ink">
        Share an update, a resource or a decision…
      </button>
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
      <input type="hidden" name="workstreamId" value={workstreamId} />
      <input type="hidden" name="kind" value={kind} />
      <div className="flex flex-wrap gap-1.5">
        {KINDS.map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={clsx('rounded-full px-3 py-1 text-[12.5px] font-medium', kind === k ? 'bg-navy text-white' : 'bg-white text-ink-muted')}
          >
            {l}
          </button>
        ))}
      </div>
      <input name="title" required className="input" placeholder={kind === 'resource' ? 'Sponsor outreach email template' : 'What is happening'} aria-label="Title" autoFocus />
      <textarea name="body" rows={3} className="input" placeholder="Details (optional)" aria-label="Details" />
      <div className="grid gap-2 sm:grid-cols-2">
        <input name="link" type="url" className="input" placeholder="Link (optional) https://…" aria-label="Link" />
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
