import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { currentUser } from '@/lib/auth';
import { can } from '@/lib/authz';
import { Logo } from '@/components/Logo';
import { Markdown } from '@/components/Markdown';
import { TEMPLATE_INFO, type Template } from '@/lib/pages';
import { longDate } from '@/lib/format';

/**
 * A page written in the page builder, rendered in the DISCOVER site layout.
 *
 * Every page shares this frame — header, colours, type, footer — and the
 * template only decides what sits beside the text (programme facts, the team
 * behind an initiative). That is what lets staff publish a new programme page
 * without a developer and still have it look like the rest of the site.
 *
 * Published pages are public. A draft is visible only to a signed-in person
 * who can see pages, with a banner saying so.
 */

async function load(slug: string) {
  return db.page.findUnique({
    where: { slug },
    include: {
      workstream: { include: { lead: true, goals: { include: { goal: true } } } },
      event: true,
    },
  });
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const page = await load(slug);
  if (!page || page.status !== 'published') return { title: 'DISCOVER Supply Chain', robots: { index: false } };
  return { title: `${page.title} — DISCOVER Supply Chain`, description: page.summary ?? undefined };
}

export default async function PublicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = await load(slug);
  if (!page) notFound();

  const isDraft = page.status !== 'published';
  if (isDraft) {
    const user = await currentUser();
    if (!user || !can(user, 'pages:view')) notFound();
  }
  // A page tied to the restricted workstream never shows that link publicly.
  const ws = page.workstream && !page.workstream.restricted ? page.workstream : null;
  const template = page.template as Template;
  const upcoming = page.event && page.event.status !== 'cancelled' && page.event.endDate > new Date() ? page.event : null;

  return (
    <div className="public-site min-h-screen bg-[#F4F6FA] text-[#14182B]">
      {isDraft && (
        <div className="bg-[#B4761F] px-4 py-2 text-center text-[13px] font-semibold text-snow">
          Draft preview — only signed-in DISCOVER staff can see this page until it is published.
        </div>
      )}

      <header className="bg-[#FFFFFF] shadow-[0_1px_0_rgba(20,24,43,0.08)]">
        <div className="mx-auto flex max-w-[1100px] items-center justify-between px-5 py-3">
          <Logo size="sm" />
          <span className="hidden text-[12.5px] font-medium text-[#5A6077] sm:block">Supply chain leadership network</span>
        </div>
      </header>

      <section className="bg-[#203889] text-snow">
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:py-20">
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-snow/70">
            {TEMPLATE_INFO[template]?.label ?? 'DISCOVER'}
            {ws ? ` · ${ws.name}` : ''}
          </p>
          <h1 className="mt-3 max-w-3xl font-display text-[36px] font-semibold leading-[1.1] tracking-[-0.025em] sm:text-[48px]">
            {page.title}
          </h1>
          {page.summary && <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-snow/85">{page.summary}</p>}
          {page.ctaLabel && page.ctaUrl && (
            <a
              href={page.ctaUrl}
              className="mt-7 inline-flex rounded-full bg-[#1270BA] px-6 py-3 text-[14.5px] font-semibold text-snow transition hover:bg-[#0E5C9B]"
            >
              {page.ctaLabel}
            </a>
          )}
        </div>
      </section>

      <main className="mx-auto grid max-w-[1100px] gap-8 px-5 py-12 lg:grid-cols-[minmax(0,1fr)_300px]">
        <article className="rounded-[20px] bg-[#FFFFFF] p-6 shadow-[0_1px_3px_rgba(20,24,43,0.06)] sm:p-10">
          <Markdown source={page.body} className="page-prose" />
        </article>

        {template !== 'general' && (
          <aside className="space-y-4">
            {template === 'program' && (
              <div className="rounded-[20px] bg-[#FFFFFF] p-6 shadow-[0_1px_3px_rgba(20,24,43,0.06)]">
                <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[#5A6077]">At a glance</h2>
                <dl className="mt-4 space-y-3 text-[14.5px]">
                  {ws && (
                    <div>
                      <dt className="text-[12px] text-[#5A6077]">Run by</dt>
                      <dd className="font-medium">{ws.name}</dd>
                    </div>
                  )}
                  {upcoming && (
                    <div>
                      <dt className="text-[12px] text-[#5A6077]">Next session</dt>
                      <dd className="font-medium">
                        {upcoming.name}
                        <span className="block text-[13px] font-normal text-[#5A6077]">
                          {longDate(upcoming.startDate)}
                          {upcoming.venue ? ` · ${upcoming.venue}` : ''}
                        </span>
                      </dd>
                    </div>
                  )}
                </dl>
                {page.ctaLabel && page.ctaUrl && (
                  <a href={page.ctaUrl} className="mt-5 flex justify-center rounded-full bg-[#203889] px-4 py-2.5 text-[14px] font-semibold text-snow hover:bg-[#1A2D6E]">
                    {page.ctaLabel}
                  </a>
                )}
              </div>
            )}
            {template === 'initiative' && ws && (
              <div className="rounded-[20px] bg-[#FFFFFF] p-6 shadow-[0_1px_3px_rgba(20,24,43,0.06)]">
                <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[#5A6077]">The team behind it</h2>
                <p className="mt-3 text-[15px] font-semibold">{ws.name}</p>
                {ws.mission && <p className="mt-1 text-[14px] leading-relaxed text-[#5A6077]">{ws.mission}</p>}
                {ws.lead && <p className="mt-3 text-[13.5px] text-[#5A6077]">Led by {ws.lead.name}</p>}
                {ws.goals.length > 0 && (
                  <>
                    <h3 className="mt-5 text-[12px] font-semibold uppercase tracking-[0.1em] text-[#5A6077]">Part of DISCOVER’s goals</h3>
                    <ul className="mt-2 space-y-1.5 text-[14px]">
                      {ws.goals.map((g) => (
                        <li key={g.id} className="flex gap-2">
                          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#1270BA]" />
                          {g.goal.title}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </aside>
        )}
      </main>

      <footer className="border-t border-[#E2E6EF] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-between gap-3 px-5 py-6 text-[13px] text-[#5A6077]">
          <span>DISCOVER Supply Chain — a not-for-profit supply chain leadership network.</span>
          {page.publishedAt && <span>Published {longDate(page.publishedAt)}</span>}
        </div>
      </footer>
    </div>
  );
}
