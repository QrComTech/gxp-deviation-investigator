// Atlassian Document Format (ADF) helpers: ADF -> plain text with headings kept as lines,
// and plain text -> minimal ADF for comments and sample issues.

const BLOCK_TYPES = new Set([
  'paragraph', 'heading', 'listItem', 'blockquote', 'codeBlock', 'tableRow', 'panel', 'rule',
]);

export function adfToText(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  const out = [];
  walk(node, out);
  return out.join('').replace(/\n{3,}/g, '\n\n').trim();
}

function walk(node, out, parent = null) {
  if (Array.isArray(node)) {
    node.forEach((n) => walk(n, out, parent));
    return;
  }
  if (!node || typeof node !== 'object') return;
  if (node.type === 'text' && typeof node.text === 'string') out.push(node.text);
  if (node.type === 'hardBreak') out.push('\n');
  if (node.type === 'mention' && node.attrs?.text) out.push(node.attrs.text);
  if (node.type === 'inlineCard' && node.attrs?.url) out.push(node.attrs.url);
  if (node.type === 'listItem') out.push('- ');
  if (node.type === 'heading') out.push(`${'#'.repeat(node.attrs?.level ?? 2)} `);
  if (Array.isArray(node.content)) walk(node.content, out, node.type);
  // A paragraph inside a list item ends with the list item's own newline.
  if (BLOCK_TYPES.has(node.type) && !(node.type === 'paragraph' && parent === 'listItem')) out.push('\n');
}

// Each "## Heading" line becomes an ADF heading; blank-line-separated text becomes paragraphs;
// lines starting with "- " become a bullet list.
export function textToAdf(text) {
  const content = [];
  const blocks = String(text ?? '').split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim() !== '');
    if (lines.length === 0) continue;
    let paragraph = [];
    let bullets = [];
    const flushParagraph = () => {
      if (paragraph.length) {
        content.push({ type: 'paragraph', content: joinLines(paragraph) });
        paragraph = [];
      }
    };
    const flushBullets = () => {
      if (bullets.length) {
        content.push({
          type: 'bulletList',
          content: bullets.map((b) => ({
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: b }] }],
          })),
        });
        bullets = [];
      }
    };
    for (const line of lines) {
      const heading = line.match(/^(#{1,6})\s+(.*)$/);
      if (heading) {
        flushParagraph();
        flushBullets();
        content.push({
          type: 'heading',
          attrs: { level: heading[1].length },
          content: [{ type: 'text', text: heading[2] }],
        });
      } else if (/^-\s+/.test(line)) {
        flushParagraph();
        bullets.push(line.replace(/^-\s+/, ''));
      } else {
        flushBullets();
        paragraph.push(line);
      }
    }
    flushParagraph();
    flushBullets();
  }
  return { type: 'doc', version: 1, content };
}

function joinLines(lines) {
  const parts = [];
  lines.forEach((l, i) => {
    if (i > 0) parts.push({ type: 'hardBreak' });
    parts.push({ type: 'text', text: l });
  });
  return parts;
}
