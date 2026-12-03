import type { CommandRegistry } from '../commands/registry';
import { AGENT_TOOLS, extensions, type ToolResult } from '../extensions/host';
import type { LiveClient, LiveMessage } from '../io/live';

const ANSWERED_ELSEWHERE = new Set(['consent']);

export type WindowToolFn = (args: Record<string, unknown>) => Promise<ToolResult>;
const ADDED = new Map<string, WindowToolFn>();

export function addWindowTool(name: string, fn: WindowToolFn): () => void {
  ADDED.set(name, fn);
  return () => { if (ADDED.get(name) === fn) ADDED.delete(name); };
}

const ok = (text: string, data?: Record<string, unknown>): ToolResult => ({ content: [{ type: 'text', text }], ...(data ? { structuredContent: data } : {}) });
const fail = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true });
const plain = (v: unknown): boolean => v === null || ['string', 'number', 'boolean'].includes(typeof v);

async function runCommand(registry: CommandRegistry, args: Record<string, unknown>): Promise<ToolResult> {
  const id = typeof args.id === 'string' ? args.id.trim() : '';
  const cmd = id ? registry.get(id) : undefined;
  if (!cmd) return fail(`The FormChem window has no command ${id || '(none given)'}. list_commands {text} finds one.`);
  const name = registry.label(cmd).replace(/(\.\.\.|…)$/, '');
  if (!registry.enabled(cmd)) {
    const why = registry.why(cmd) || cmd.when || '';
    return fail(`${name} is not available right now${why ? `: ${why}` : ''}.`);
  }
  const given = args.params && typeof args.params === 'object' && !Array.isArray(args.params) ? args.params as Record<string, unknown> : {};
  if (!cmd.params && Object.keys(given).length) return fail(`${name} takes no parameters. Commands that take some list them under params in list_commands.`);
  const out = await registry.call(id, cmd.params ? given : undefined);
  if (!out.ran) return fail(`${name} did not run.`);
  let state = '';
  try { const on = registry.checked(cmd); if (on !== undefined) state = on ? 'It is now on.' : 'It is now off.'; } catch { state = ''; }
  const result = plain(out.result) && out.result !== undefined ? out.result : state || 'done';
  return ok(`${registry.label(cmd)} ran in the window.${state ? ` ${state}` : ''}`, { result });
}

export async function windowTool(registry: CommandRegistry, name: string, args: Record<string, unknown>): Promise<ToolResult> {
  if (name === 'run_command') return runCommand(registry, args);
  const added = ADDED.get(name);
  if (added) return added(args);
  if ((AGENT_TOOLS as readonly string[]).includes(name)) {
    const host = extensions();
    return host ? host.agent(name, args) : fail('The FormChem window has not loaded its extensions yet. Retry in a moment.');
  }
  return fail(`The FormChem window has no tool ${name}.`);
}

export function answerWindowTools(registry: CommandRegistry, live: LiveClient): () => void {
  return live.on('tool', (m: LiveMessage) => {
    const name = String(m.name ?? '');
    if (typeof m.id !== 'string' || ANSWERED_ELSEWHERE.has(name)) return;
    const id = m.id;
    if (typeof m.until === 'number' && Date.now() > m.until) {
      live.send({ t: 'toolResult', id, result: fail(`The window received ${name} after the engine stopped waiting, so it did not run it.`) });
      return;
    }
    const args = m.args && typeof m.args === 'object' ? m.args as Record<string, unknown> : {};
    void windowTool(registry, name, args)
      .catch((e: unknown) => fail(`The window could not run ${name}: ${e instanceof Error ? e.message : String(e)}`))
      .then((result) => { live.send({ t: 'toolResult', id, result }); });
  });
}
