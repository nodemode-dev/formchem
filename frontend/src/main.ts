import './ui/boot-scale';
import { hideBrowserMenu } from './ui/browser-menu';
import { initLanguage } from './i18n';
import { loadWindowKey } from './io/window-key';

hideBrowserMenu();
void loadWindowKey()
  .catch(() => undefined)
  .then(() => initLanguage())
  .catch(() => undefined)
  .then(() => import('./app'))
  .then((m) => { m.startApp(); })
  .catch((e: unknown) => {
    console.error('[formchem] the window failed to start', e);
    document.body.classList.add('app-ready');
  });
