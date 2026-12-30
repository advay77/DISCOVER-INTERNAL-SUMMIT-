'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { startJourney } from '@/app/actions';
import { CONTACT_ROLES, ROLE_LABEL } from '@/lib/members';

/** The first dated entry for someone who has a login but no history yet. */
export function StartJourney({ userId, name, role }: { userId: string; name: string; role: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form
      className="space-y-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          const res: any = await startJourney(fd);
          if (res?.error) return setError(res.error);
          router.replace(`/journeys/${res.id}`);
        });
      }}
    >
      <p className="text-[13.5px] leading-relaxed text-ink-muted">
        When did {name.split(' ')[0]} first join DISCOVER, and as what? You can add later roles after this.
      </p>
      <input type="hidden" name="userId" value={userId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="sj-role">First role</label>
          <select id="sj-role" name="role" className="input mt-1.5" defaultValue={role}>
            {CONTACT_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="sj-start">Started on</label>
          <input id="sj-start" name="startedAt" type="date" required className="input mt-1.5" />
        </div>
      </div>
      {error && <p role="alert" className="text-[13px] font-medium text-brick">{error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? 'Saving…' : 'Add start date'}</button>
    </form>
  );
}
