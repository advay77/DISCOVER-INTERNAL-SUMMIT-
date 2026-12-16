'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { savePage, setPageStatus, deletePage } from '@/app/actions';
import { Markdown } from '@/components/Markdown';
import { TEMPLATES, TEMPLATE_INFO, slugify } from '@/lib/pages';

export type PageDraft = {
  id?: string;
  title: string;
  slug: string;
  summary: string;
  template: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  workstreamId: string;
  eventId: string;
  status: string;
};

const STARTERS: Record<string, string> = {
  program: `## Who it is for
Early-career supply chain professionals and students who want to grow as leaders.

## What you get
- A mentor from a DISCOVER member company
- Monthly sessions through the year
- A place at the Annual Summit

## How it works
Tell us what you want to work on, and we will match you within four weeks.`,
  initiative: `## Why it matters
One or two sentences on the problem this initiative tackles.

## What we are doing
- First thing the team is doing
- Second thing

## How you can help
Volunteer with the workstream, or [get in touch](mailto:info@example.org).`,
  general: `## Heading
Write the page here. Leave a blank line between paragraphs.`,
};

export function PageEditor({
  page,
  workstreams,
  events,
  canPublish,
  canEdit,
}: {
  page: PageDraft;
  workstreams: { id: string; name: string }[];
  events: { id: string; name: string }[];
  canPublish: boolean;
  canEdit: boolean;
}) {
  const [draft, setDraft] = useState(page);
  const [slugTouched, setSlugTouched] = useState(!!page.id);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();

  const set = (patch: Partial<PageDraft>) => {
    setSaved(false);
    setDraft((d) => {
      const next = { ...d, ...patch };
      if (patch.title !== undefined && !slugTouched) next.slug = slugify(patch.title);
      return next;
    });
  };

  const save = () =>
    start(async () => {
      const fd = new FormData();
      Object.entries(draft).forEach(([k, v]) => v != null && fd.set(k, String(v)));
      const res: any = await savePage(fd);
      if (res?.error) return setError(res.error);
      setError(null);
      setSaved(true);
      if (!draft.id && res?.id) router.replace(`/pages/${res.id}`);
      else router.refresh();
    });

  const publish = (status: 'draft' | 'published') =>
    start(async () => {
      const res: any = await setPageStatus(draft.id!, status);
      if (res?.error) return setError(res.error);
      setDraft((d) => ({ ...d, status }));
      router.refresh();
    });

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="card space-y-4 p-5">
        <div>
          <span className="label">Template</span>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
            {TEMPLATES.map((t) => (
              <button
                key={t}
                type="button"
                disabled={!canEdit}
                onClick={() => set({ template: t, body: draft.body.trim() ? draft.body : STARTERS[t] })}
                className={clsx(
                  'rounded-xl border px-3 py-2 text-left transition',
                  draft.template === t ? 'border-navy bg-navy text-white' : 'border-line-strong bg-white hover:border-navy',
                )}
              >
                <span className="block text-[13px] font-semibold">{TEMPLATE_INFO[t].label}</span>
                <span className={clsx('mt-0.5 block text-[11px] leading-snug', draft.template === t ? 'text-white/70' : 'text-ink-faint')}>
                  {TEMPLATE_INFO[t].hint}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label" htmlFor="pg-title">Title</label>
          <input id="pg-title" className="input mt-1.5" value={draft.title} disabled={!canEdit} onChange={(e) => set({ title: e.target.value })} placeholder="Mentoring Programme" />
        </div>
        <div>
          <label className="label" htmlFor="pg-slug">Web address</label>
          <div className="mt-1.5 flex items-center gap-1.5">
            <span className="text-[13px] text-ink-faint">/p/</span>
            <input
              id="pg-slug"
              className="input"
              value={draft.slug}
              disabled={!canEdit}
              onChange={(e) => {
                setSlugTouched(true);
                set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') });
              }}
            />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="pg-summary">One-line summary</label>
          <input id="pg-summary" className="input mt-1.5" value={draft.summary} disabled={!canEdit} onChange={(e) => set({ summary: e.target.value })} placeholder="Shown under the title" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="pg-ws">Run by</label>
            <select id="pg-ws" className="input mt-1.5" value={draft.workstreamId} disabled={!canEdit} onChange={(e) => set({ workstreamId: e.target.value })}>
              <option value="">No workstream</option>
              {workstreams.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="pg-ev">Linked event</label>
            <select id="pg-ev" className="input mt-1.5" value={draft.eventId} disabled={!canEdit} onChange={(e) => set({ eventId: e.target.value })}>
              <option value="">None</option>
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>{ev.name}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="pg-body">Content</label>
          <textarea
            id="pg-body"
            rows={14}
            className="input mt-1.5 font-mono text-[13px] leading-relaxed"
            value={draft.body}
            disabled={!canEdit}
            onChange={(e) => set({ body: e.target.value })}
          />
          <p className="mt-1 text-[11.5px] text-ink-faint">
            <code>## Heading</code> · <code>- bullet</code> · <code>**bold**</code> · <code>[link text](https://…)</code> · blank line = new paragraph
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="pg-cta">Button text (optional)</label>
            <input id="pg-cta" className="input mt-1.5" value={draft.ctaLabel} disabled={!canEdit} onChange={(e) => set({ ctaLabel: e.target.value })} placeholder="Apply now" />
          </div>
          <div>
            <label className="label" htmlFor="pg-ctaurl">Button link</label>
            <input id="pg-ctaurl" className="input mt-1.5" value={draft.ctaUrl} disabled={!canEdit} onChange={(e) => set({ ctaUrl: e.target.value })} placeholder="https://forms…" />
          </div>
        </div>

        {error && <p className="text-[13px] font-medium text-brick">{error}</p>}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          <div className="flex flex-wrap gap-2">
            {canEdit && (
              <button className="btn-primary" disabled={pending} onClick={save}>
                {pending ? 'Saving…' : saved ? 'Saved' : draft.id ? 'Save changes' : 'Save draft'}
              </button>
            )}
            {draft.id && canPublish && (
              draft.status === 'published' ? (
                <button className="btn-ghost" disabled={pending} onClick={() => publish('draft')}>Unpublish</button>
              ) : (
                <button className="btn-accent" disabled={pending} onClick={() => publish('published')}>Publish</button>
              )
            )}
            {draft.id && (
              <a className="btn-ghost" href={`/p/${page.slug}`} target="_blank" rel="noreferrer">
                {draft.status === 'published' ? 'View live ↗' : 'Preview ↗'}
              </a>
            )}
          </div>
          {draft.id && canEdit && (
            <button
              className="btn-ghost text-brick"
              disabled={pending}
              onClick={() => {
                if (!confirm('Delete this page? This cannot be undone.')) return;
                start(async () => {
                  const res: any = await deletePage(draft.id!);
                  if (res?.error) setError(res.error);
                  else router.push('/pages');
                });
              }}
            >
              Delete
            </button>
          )}
        </div>
      </section>

      {/* Live preview in the site's own look. */}
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-2.5">
          <span className="label">Preview</span>
          <span className="text-[11.5px] text-ink-faint">/p/{draft.slug || '…'}</span>
        </div>
        <div className="bg-[#203889] px-6 py-8 text-snow">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-snow/70">
            {TEMPLATE_INFO[draft.template as 'program']?.label ?? 'Page'}
          </p>
          <h2 className="mt-2 font-display text-[28px] font-semibold leading-tight tracking-[-0.02em]">{draft.title || 'Untitled page'}</h2>
          {draft.summary && <p className="mt-2 max-w-lg text-[14px] text-snow/85">{draft.summary}</p>}
          {draft.ctaLabel && (
            <span className="mt-4 inline-flex rounded-full bg-[#1270BA] px-4 py-2 text-[13px] font-semibold">{draft.ctaLabel}</span>
          )}
        </div>
        <div className="px-6 py-6">
          <Markdown source={draft.body} className="page-prose text-[14.5px]" />
        </div>
      </section>
    </div>
  );
}
