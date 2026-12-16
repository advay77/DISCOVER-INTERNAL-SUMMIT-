import { Fragment } from 'react';
import { safeUrl } from '@/lib/pages';

/**
 * A deliberately small markdown renderer for staff-written pages:
 * `## heading`, `### subheading`, `- bullet`, blank-line paragraphs, **bold**
 * and [links](https://…). It builds React elements — never raw HTML — so page
 * content cannot inject markup or scripts, and links are limited to http(s),
 * mailto and site-relative paths.
 */
export function Markdown({ source, className }: { source: string; className?: string }) {
  return <div className={className}>{blocks(source).map(render)}</div>;
}

type Block = { kind: 'h2' | 'h3' | 'ul' | 'p'; lines: string[] };

/** Splits the source into headings, bullet lists and paragraphs, line by line. */
function blocks(source: string): Block[] {
  const out: Block[] = [];
  let cur: Block | null = null;
  for (const raw of source.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      cur = null;
      continue;
    }
    if (line.startsWith('### ') || line.startsWith('## ')) {
      const h3 = line.startsWith('### ');
      out.push({ kind: h3 ? 'h3' : 'h2', lines: [line.slice(h3 ? 4 : 3)] });
      cur = null;
      continue;
    }
    const bullet = /^\s*[-*] /.test(line);
    const kind = bullet ? 'ul' : 'p';
    if (!cur || cur.kind !== kind) {
      cur = { kind, lines: [] };
      out.push(cur);
    }
    cur.lines.push(bullet ? line.replace(/^\s*[-*] /, '') : line);
  }
  return out;
}

function render(b: Block, i: number) {
  if (b.kind === 'h2') return <h2 key={i}>{inline(b.lines[0])}</h2>;
  if (b.kind === 'h3') return <h3 key={i}>{inline(b.lines[0])}</h3>;
  if (b.kind === 'ul')
    return (
      <ul key={i}>
        {b.lines.map((l, j) => (
          <li key={j}>{inline(l)}</li>
        ))}
      </ul>
    );
  return (
    <p key={i}>
      {b.lines.map((l, j) => (
        <Fragment key={j}>
          {j > 0 && <br />}
          {inline(l)}
        </Fragment>
      ))}
    </p>
  );
}

function inline(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) {
      const href = safeUrl(m[2]);
      out.push(
        href ? (
          <a key={k++} href={href} rel="noopener noreferrer" target={href.startsWith('http') ? '_blank' : undefined}>
            {m[1]}
          </a>
        ) : (
          m[1]
        ),
      );
    } else if (m[3]) {
      out.push(<strong key={k++}>{m[3]}</strong>);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
