import { escapeHtml } from '../dom';

const BOLD = /\*\*(?=\S)(.+?)(?<=\S)\*\*/g;
const ITALIC = /(?<!\*)\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?!\*)/g;

export function inlineHtml(text: string): string {
  return escapeHtml(text).replace(BOLD, '<strong>$1</strong>').replace(ITALIC, '<em>$1</em>');
}

export function markupHtml(text: string): string {
  const out: string[] = [];
  for (const para of (text ?? '').replace(/\r\n/g, '\n').trim().split(/\n\s*\n/)) {
    const lines = para.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim());
    let kind: 'p' | 'list' | null = null;
    let run: string[] = [];
    const flush = (): void => {
      if (!run.length || !kind) return;
      out.push(kind === 'list' ? `<ul>${run.map((l) => `<li>${inlineHtml(l)}</li>`).join('')}</ul>` : `<p>${run.map(inlineHtml).join('<br>')}</p>`);
      run = [];
    };
    for (const line of lines) {
      const bullet = line.trimStart().startsWith('- ');
      const next = bullet ? 'list' : 'p';
      if (kind && next !== kind) flush();
      kind = next;
      run.push(bullet ? line.trimStart().slice(2) : line.trim());
    }
    flush();
  }
  return out.join('');
}
