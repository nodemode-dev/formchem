import { commands } from '../../frontend/src/commands/registry';
import { isMac } from '../../frontend/src/ui/dom';

const FIELD_NATIVE = new Set(['undo', 'redo', 'select-all', 'delete']);

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
    || (target instanceof HTMLElement && target.isContentEditable);
}

let wired = false;

export function wireKeys(): void {
  if (wired) return;
  wired = true;
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    if (isTyping(e.target)) {
      if (!(isMac ? e.metaKey : e.ctrlKey)) return;
      const cmd = commands.forEvent(e);
      if (!cmd || FIELD_NATIVE.has(cmd.id)) return;
    }
    commands.dispatch(e);
  });
}
