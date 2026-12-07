// Shows an AI reply with its formatting (headings, lists, tables, code, bold) without
// ever inserting raw HTML: every piece becomes a normal React element, so nothing a
// model writes can run as a script. Links are only made for http and https addresses.
import { useState } from 'react';

const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(__[^_\n]+__)|(\*[^*\s][^*\n]*\*)|(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g;

function inline(text, keyBase) {
  const out = [];
  let last = 0;
  let n = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const [token] = match;
    const key = `${keyBase}-${n++}`;
    if (token.startsWith('`')) out.push(<code key={key}>{token.slice(1, -1)}</code>);
    else if (token.startsWith('**') || token.startsWith('__')) out.push(<strong key={key}>{inline(token.slice(2, -2), key)}</strong>);
    else if (token.startsWith('*')) out.push(<em key={key}>{inline(token.slice(1, -1), key)}</em>);
    else {
      const [, label, href] = token.match(/^\[([^\]]+)\]\((.+)\)$/);
      out.push(
        <a key={key} href={href} target="_blank" rel="noopener noreferrer">
          {label}
        </a>,
      );
    }
    last = match.index + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// Lines of one paragraph keep their line breaks.
const lines = (text, key) =>
  text.split('\n').flatMap((line, i, all) => [...inline(line, `${key}-${i}`), i < all.length - 1 && <br key={`${key}-b${i}`} />]);

export function CodeBlock({ code, lang }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the text is still selectable */
    }
  }
  return (
    <div className="md-code">
      <div className="md-code-bar">
        <span>{lang || 'code'}</span>
        <button type="button" className="quiet" onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

const isTableRow = (line) => line.includes('|') && line.trim().length > 1;
const isTableRule = (line) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);
const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());

export default function Markdown({ text }) {
  const rows = text.replace(/\r/g, '').split('\n');
  const blocks = [];
  let i = 0;
  const key = () => blocks.length;

  while (i < rows.length) {
    const line = rows[i];

    // ``` fenced code (an unfinished one, while the reply is still arriving, is shown as it is)
    const fence = line.match(/^\s*```\s*([\w+-]*)/);
    if (fence) {
      const body = [];
      i += 1;
      while (i < rows.length && !/^\s*```/.test(rows[i])) body.push(rows[i++]);
      i += 1;
      blocks.push(<CodeBlock key={key()} code={body.join('\n')} lang={fence[1]} />);
      continue;
    }

    if (!line.trim()) {
      i += 1;
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      const Tag = `h${Math.min(6, heading[1].length + 3)}`;
      blocks.push(<Tag key={key()}>{inline(heading[2], `h${key()}`)}</Tag>);
      i += 1;
      continue;
    }

    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      blocks.push(<hr key={key()} />);
      i += 1;
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quote = [];
      while (i < rows.length && /^\s*>/.test(rows[i])) quote.push(rows[i++].replace(/^\s*>\s?/, ''));
      blocks.push(<blockquote key={key()}>{lines(quote.join('\n'), `q${key()}`)}</blockquote>);
      continue;
    }

    if (isTableRow(line) && i + 1 < rows.length && isTableRule(rows[i + 1])) {
      const head = cells(line);
      i += 2;
      const body = [];
      while (i < rows.length && isTableRow(rows[i])) body.push(cells(rows[i++]));
      blocks.push(
        <div className="md-table" key={key()}>
          <table>
            <thead>
              <tr>
                {head.map((cell, c) => (
                  <th key={c}>{inline(cell, `th${key()}-${c}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c}>{inline(cell, `td${key()}-${r}-${c}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    const bullet = /^\s*[-*•]\s+/;
    const numbered = /^\s*\d+[.)]\s+/;
    if (bullet.test(line) || numbered.test(line)) {
      const ordered = numbered.test(line);
      const kind = ordered ? numbered : bullet;
      const items = [];
      while (i < rows.length && kind.test(rows[i])) {
        let item = rows[i++].replace(kind, '');
        // lines indented under an item belong to it
        while (i < rows.length && /^\s{2,}\S/.test(rows[i]) && !bullet.test(rows[i]) && !numbered.test(rows[i])) item += `\n${rows[i++].trim()}`;
        items.push(item);
      }
      const List = ordered ? 'ol' : 'ul';
      blocks.push(
        <List key={key()} start={ordered ? Number(line.match(/\d+/)[0]) : undefined}>
          {items.map((item, n) => (
            <li key={n}>{lines(item, `li${key()}-${n}`)}</li>
          ))}
        </List>,
      );
      continue;
    }

    // a paragraph runs until a blank line or the start of another block
    const para = [];
    while (
      i < rows.length &&
      rows[i].trim() &&
      !/^\s*```/.test(rows[i]) &&
      !/^(#{1,4})\s+/.test(rows[i]) &&
      !bullet.test(rows[i]) &&
      !numbered.test(rows[i]) &&
      !/^\s*>/.test(rows[i])
    ) {
      para.push(rows[i++]);
    }
    blocks.push(<p key={key()}>{lines(para.join('\n'), `p${key()}`)}</p>);
  }

  return <div className="md">{blocks}</div>;
}
