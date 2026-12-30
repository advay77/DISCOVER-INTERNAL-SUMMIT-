import Link from 'next/link';
import { Avatar, Pill } from '@/components/ui';
import { Markdown } from '@/components/Markdown';
import { relativeTime } from '@/lib/format';
import { PostActions } from './[key]/Posts';

const KIND: Record<string, { label: string; tone: string }> = {
  update: { label: 'Update', tone: 'brand' },
  resource: { label: 'Resource', tone: 'ok' },
  decision: { label: 'Decision', tone: 'warn' },
};

type Post = {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  pinned: boolean;
  createdAt: Date;
  author: { name: string; accent: string } | null;
  goal: { title: string } | null;
};

/** One post, the same wherever it is read: on its team's page or in the shared feed. */
export function PostCard({ post: p, team, canPin, canDelete }: {
  post: Post;
  team?: { key: string; name: string; color: string };
  canPin: boolean;
  canDelete: boolean;
}) {
  return (
    <li className="subcard p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={KIND[p.kind]?.tone ?? 'neutral'}>{KIND[p.kind]?.label ?? p.kind}</Pill>
        {p.pinned && <Pill tone="navy">Pinned</Pill>}
        {team && (
          <Link prefetch={false} href={`/workstreams/${team.key}`} className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-muted hover:text-brand">
            <span className="h-2 w-2 rounded-full" style={{ background: team.color }} />
            {team.name}
          </Link>
        )}
      </div>
      <p className="mt-2 text-[14.5px] font-semibold text-ink">{p.title}</p>
      {p.body && <Markdown source={p.body} className="page-prose mt-1 text-[13.5px] leading-relaxed" />}
      {p.goal && <p className="mt-1 text-[12.5px] text-ink-muted">Moves forward: {p.goal.title}</p>}
      {p.link && (
        <a href={p.link} target="_blank" rel="noreferrer noopener" className="mt-1 inline-flex min-h-[32px] items-center text-[13px] font-medium text-brand hover:underline">
          Open link
        </a>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-muted">
        <span className="flex items-center gap-1.5">
          {p.author && <Avatar name={p.author.name} accent={p.author.accent} size={18} />}
          {p.author?.name ?? 'Someone'}, {relativeTime(p.createdAt)}
        </span>
        <PostActions postId={p.id} pinned={p.pinned} canPin={canPin} canDelete={canDelete} />
      </div>
    </li>
  );
}
