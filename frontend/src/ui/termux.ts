import { t } from '../i18n';
import { ask, bridge } from './android';
import { escapeHtml, q, setHidden, setText } from './dom';

export const TERMUX = { id: 'termux', label: 'Termux' } as const;

const fill = (text: string, name: string, value: string): string => text.split(`{${name}}`).join(value);
const TX = {
  lead: () => t('Claude Code, Codex, OpenCode and Grok Build run on this device inside Termux. Each one Termux has gets a Start button here and opens in a Termux session. The Chat tab works without Termux, with a model provider chosen in its settings.'),
  checking: () => t('Asking Termux which agents it has.'),
  none: () => t('Termux answered, and none of Claude Code, Codex, OpenCode or Grok Build is installed in it. Install one inside Termux (for example pkg install nodejs, then npm install -g @anthropic-ai/claude-code), then Check again.'),
  noTermux: () => t('Termux is not installed. Install it from F-Droid or GitHub, then come back.'),
  noBridge: () => t('This window is not inside FormChem for Android.'),
  allow: () => t('Allow running commands in Termux'),
  again: () => t('Check again'),
};

interface Agent { id: string; program: string; label: string }
interface State { installed: boolean; permitted: boolean; answered: boolean; agents: Agent[]; steps: string[]; note: string }

function syncList<T>(parent: HTMLElement, items: T[], key: (item: T) => string, make: (item: T) => HTMLElement): void {
  const have = new Map([...parent.children].map((n) => [(n as HTMLElement).dataset.key ?? '', n as HTMLElement]));
  let at = parent.firstElementChild;
  const keep = new Set<string>();
  for (const item of items) {
    const k = key(item);
    keep.add(k);
    let node = have.get(k);
    if (!node) {
      node = make(item);
      node.dataset.key = k;
    }
    if (node === at) at = at.nextElementSibling;
    else parent.insertBefore(node, at);
  }
  for (const [k, node] of have) if (!keep.has(k)) node.remove();
}

export function mountTermux(host: HTMLElement): void {
  host.innerHTML = `<div class="fc-termux">
<p class="fc-note">${escapeHtml(TX.lead())}</p>
<p class="fc-note" data-t="said" role="status">&nbsp;</p>
<ol class="fc-termux-steps" hidden></ol>
<div class="fc-termux-acts"><button type="button" class="fc-btn fc-btn-sm" data-a="allow" hidden>${escapeHtml(TX.allow())}</button><button type="button" class="fc-btn fc-btn-sm" data-a="again">${escapeHtml(TX.again())}</button></div>
<div class="fc-termux-acts" data-t="agents"></div>
</div>`;
  const said = q(host, '[data-t="said"]');
  const steps = q<HTMLOListElement>(host, '.fc-termux-steps');
  const allow = q<HTMLButtonElement>(host, '[data-a="allow"]');
  const again = q<HTMLButtonElement>(host, '[data-a="again"]');
  const list = q(host, '[data-t="agents"]');
  const b = bridge();

  const paint = (st: State | null): void => {
    if (!st) {
      setText(said, b ? TX.checking() : TX.noBridge());
      return;
    }
    setText(said, !st.installed ? TX.noTermux() : st.note ? t(st.note) : st.answered && !st.agents.length ? TX.none() : ' ');
    setHidden(steps, !st.installed || !st.steps.length);
    syncList(steps, st.steps, (s) => s, (s) => {
      const li = document.createElement('li');
      li.textContent = t(s);
      return li;
    });
    setHidden(allow, !st.installed || st.permitted);
    syncList(list, st.agents, (a) => a.id, (a) => {
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'fc-btn fc-btn-sm fc-btn-primary';
      go.textContent = fill(t('Start {name}'), 'name', a.label);
      go.addEventListener('click', () => {
        if (b) void ask((token) => b.termuxStart(token, a.id), 20000).then((ok) => setText(said, fill(ok ? t('{name} opened in Termux.') : t('Termux did not start {name}.'), 'name', a.label)));
      });
      return go;
    });
  };

  const probe = (): void => {
    paint(null);
    if (!b) return;
    void ask((token) => b.termuxProbe(token), 20000).then((text) => {
      try {
        paint(JSON.parse(text) as State);
      } catch {
        paint({ installed: true, permitted: true, answered: false, agents: [], steps: [], note: 'Termux did not answer the check.' });
      }
    });
  };
  allow.addEventListener('click', () => { if (b) void ask((token) => b.termuxAllow(token)).then(probe); });
  again.addEventListener('click', probe);
  probe();
}
