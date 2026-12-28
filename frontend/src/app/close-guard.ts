import { session } from '../engine/session';
import { reloading } from '../io/reload';
import { onAndroid } from '../ui/android';
import { inTauri } from '../ui/dom';
import { setBeforeInstall } from '../ui/updates';

type Review = (closing: boolean, front: () => void) => Promise<boolean>;

const ASKED = 'formchem://close-asked';

async function answerShell(review: Review): Promise<void> {
  const [{ invoke }, { getCurrentWindow }] = await Promise.all([import('@tauri-apps/api/core'), import('@tauri-apps/api/window')]);
  const say = (action: string): Promise<unknown> => invoke('close_guard', { action }).catch(() => undefined);
  let asking = false;
  await getCurrentWindow().listen(ASKED, () => {
    void say('heard');
    if (asking) return;
    asking = true;
    void review(true, () => void say('front'))
      .catch((e) => { console.error('[close] could not ask about unsaved drawings', e); return true; })
      .then((go) => (go ? say('quit') : undefined))
      .finally(() => { asking = false; });
  });
  await say('ready');
}

export function mountCloseGuard(review: Review): void {
  if (inTauri()) {
    setBeforeInstall(() => review(false, () => undefined));
    void answerShell(review).catch((e) => { console.error('[close] the window closes without asking', e); });
    return;
  }
  if (onAndroid()) return;
  window.addEventListener('beforeunload', (e) => {
    if (!reloading() && session.documents.some((c) => c.dirty)) e.preventDefault();
  });
}
