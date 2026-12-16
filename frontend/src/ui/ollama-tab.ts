import { t } from '../i18n';
import { get, post, put } from '../io/api';
import { escapeHtml, q, setDisabled, setText } from './dom';

export const OLLAMA = { id: 'ollama-server', label: 'Ollama' } as const;

interface Row { id: string; base_url: string; model: string }
interface Cfg { provider: string; claudecode: { model: string }; providers: { active: string; list: Row[] } }

const fill = (text: string, name: string, value: string): string => text.split(`{${name}}`).join(value);

export function mountOllama(host: HTMLElement, openChat: () => void): void {
  host.innerHTML = `<div class="fc-termux">
<p class="fc-note">${escapeHtml(t('Ollama is reached by its address: a server on another computer on your network, or in Termux on this device. Set the address and the model under Ollama in the Chat settings, A model provider.'))}</p>
<p class="fc-note" data-t="said" role="status">&nbsp;</p>
<div class="fc-termux-acts"><button type="button" class="fc-btn fc-btn-sm" data-a="check">${escapeHtml(t('Check the address'))}</button><button type="button" class="fc-btn fc-btn-sm" data-a="use">${escapeHtml(t('Use Ollama in the Chat'))}</button><button type="button" class="fc-btn fc-btn-sm" data-a="chat">${escapeHtml(t('Open the Chat'))}</button></div>
</div>`;
  const said = q(host, '[data-t="said"]');
  const use = q<HTMLButtonElement>(host, '[data-a="use"]');
  const check = async (): Promise<void> => {
    setText(said, t('Asking the Ollama address for its models.'));
    try {
      const cfg = await get<Cfg>('/api/chat/config');
      const entry = cfg.providers.list.find((p) => p.id === 'ollama');
      const address = entry?.base_url ?? '';
      const reply = await post<{ ok: boolean; models: string[] }>('/api/chat/test', { provider: 'providers', id: 'ollama' });
      if (!reply.ok) { setText(said, fill(t('No Ollama server answers at {address}.'), 'address', address)); return; }
      const using = cfg.provider === 'providers' && cfg.providers.active === 'ollama' ? ` ${t('The Chat uses it.')}` : '';
      setText(said, `${fill(fill(t('Ollama answers at {address} with {n} models.'), 'address', address), 'n', String(reply.models.length))}${using}`);
    } catch (err) {
      setText(said, err instanceof Error ? err.message : t('Ollama could not be checked.'));
    }
  };
  host.addEventListener('click', (e) => {
    const act = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a;
    if (act === 'check') void check();
    else if (act === 'chat') openChat();
    else if (act === 'use') {
      setDisabled(use, true);
      void get<Cfg>('/api/chat/config')
        .then((cfg) => put('/api/chat/providers', { providers: { ...cfg.providers, active: 'ollama' } }).then(() => post('/api/settings', { chat: { provider: 'providers', claudecode: cfg.claudecode } })))
        .then(check, (err: unknown) => setText(said, err instanceof Error ? err.message : t('Not saved.')))
        .finally(() => setDisabled(use, false));
    }
  });
  void check();
}
