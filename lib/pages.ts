/** Page templates and slug rules for the self-serve page builder. */

export const TEMPLATES = ['program', 'initiative', 'general'] as const;
export type Template = (typeof TEMPLATES)[number];

export const TEMPLATE_INFO: Record<Template, { label: string; hint: string }> = {
  program: { label: 'Programme', hint: 'Something people join or attend: who it is for, when, how to sign up.' },
  initiative: { label: 'Initiative', hint: 'Work DISCOVER is driving: the goal, the team behind it, how to help.' },
  general: { label: 'General', hint: 'A plain page: title, text and an optional button.' },
};

/** Paths the public site already uses, so a page can never shadow them. */
const RESERVED = new Set(['admin', 'api', 'login', 'p', 'new', 'edit', 'dashboard']);

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function validSlug(slug: string): boolean {
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && slug.length <= 80 && !RESERVED.has(slug);
}

/** Only absolute http(s) links or site-relative paths are allowed in page content. */
export function safeUrl(raw: string | null | undefined): string | null {
  const v = (raw ?? '').trim();
  if (!v) return null;
  if (/^https?:\/\/[^\s]+$/i.test(v)) return v;
  if (/^\/[a-z0-9\-/_]*$/i.test(v)) return v;
  if (/^mailto:[^\s@]+@[^\s@]+$/i.test(v)) return v;
  return null;
}
