import { plural } from '@/lib/format';

export type TaskCounts = { done: number; doing: number; todo: number; late: number };

/** Adds up a task list into the four figures the workspace screens show. */
export function countTasks(tasks: { status: string; dueDate: Date | null }[], now = new Date()): TaskCounts {
  const open = tasks.filter((t) => t.status !== 'done');
  return {
    done: tasks.length - open.length,
    doing: open.filter((t) => t.status === 'in_progress' || t.status === 'review').length,
    todo: open.filter((t) => t.status !== 'in_progress' && t.status !== 'review').length,
    late: open.filter((t) => t.dueDate && t.dueDate < now).length,
  };
}

/** Soonest first, so late work leads; tasks without a date come last. */
export const byDue = (a: { dueDate: Date | null }, b: { dueDate: Date | null }) =>
  (a.dueDate?.getTime() ?? Infinity) - (b.dueDate?.getTime() ?? Infinity) || 0;

/** One bar for a team's work: finished, moving, not started. The words carry it too. */
export function TaskProgress({ counts }: { counts: TaskCounts }) {
  const total = counts.done + counts.doing + counts.todo;
  if (!total) return <p className="text-[12.5px] text-ink-muted">No tasks yet.</p>;
  const w = (n: number) => ({ flexGrow: n, flexBasis: 0 });
  return (
    <div>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {counts.done > 0 && <span className="bg-forest" style={w(counts.done)} />}
        {counts.doing > 0 && <span className="bg-brand" style={w(counts.doing)} />}
        {counts.todo > 0 && <span className="bg-line-strong" style={w(counts.todo)} />}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-[12.5px] text-ink-muted">
        <Key className="bg-forest" text={`${counts.done} done`} />
        <Key className="bg-brand" text={`${counts.doing} in progress`} />
        <Key className="bg-line-strong" text={`${counts.todo} to do`} />
        {counts.late > 0 && <span className="font-semibold text-brick">{plural(counts.late, 'task')} late</span>}
      </p>
    </div>
  );
}

function Key({ className, text }: { className: string; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2 w-2 rounded-full ${className}`} />
      {text}
    </span>
  );
}
