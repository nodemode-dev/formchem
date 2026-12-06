import path from 'node:path';
import { fileURLToPath } from 'node:url';

const shared = path.dirname(fileURLToPath(import.meta.url));
const demos = path.resolve(shared, '..');
const frontend = path.resolve(demos, '../frontend');

const STUB = '\0demo-stub';
const NO3D = '\0demo-no-3dmol';

export interface DemoOptions { here: string; port: number; with3dmol?: boolean }

const norm = (id: string): string => id.split('?')[0].replace(/\\/g, '/');

function shims(opts: DemoOptions) {
  const offline = path.join(shared, 'offline-api.ts').replace(/\\/g, '/');
  return {
    name: 'formchem-demo-shims',
    enforce: 'pre' as const,
    resolveId(source: string) {
      if (source.startsWith('@tauri-apps/')) return STUB;
      if (!opts.with3dmol && source.startsWith('3dmol')) return NO3D;
      return null;
    },
    load(id: string) {
      if (id === STUB) return 'export default {}; export const invoke = async () => { throw new Error("desktop only"); }; export const listen = async () => () => undefined;';
      if (id === NO3D) return 'throw new Error("3D needs the 3D demo");';
      if (norm(id).endsWith('/frontend/src/io/api.ts')) return `export * from ${JSON.stringify(offline)};`;
      return null;
    },
    transform(code: string, id: string) {
      const file = norm(id);
      if (file.endsWith('/frontend/src/i18n/index.ts')) {
        return code
          .replace(/import\.meta\.glob<string\[\]>\([^)]*\)/, '({} as Record<string, () => Promise<string[]>>)')
          .replace(/import\.meta\.glob<Record<string, string>>\([^)]*\)/, '({} as Record<string, () => Promise<Record<string, string>>>)');
      }
      if (file.endsWith('/frontend/src/styles/canvas.css')) {
        return code.replace(/@font-face\s*\{[^}]*\}/g, '');
      }
      return null;
    },
  };
}

const classicScript = {
  name: 'formchem-demo-classic-script',
  transformIndexHtml: {
    order: 'post' as const,
    handler(html: string) {
      return html
        .replace(/<script type="module" crossorigin/g, '<script defer')
        .replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"');
    },
  },
};

export function demoConfig(opts: DemoOptions) {
  return {
    root: path.join(opts.here, 'src'),
    base: './',
    publicDir: false as const,
    plugins: [shims(opts), classicScript],
    server: { host: false, port: opts.port, strictPort: true, fs: { allow: [demos, frontend] } },
    preview: { host: false, port: opts.port + 100, strictPort: true },
    build: {
      outDir: opts.here,
      emptyOutDir: false,
      target: 'es2022',
      modulePreload: false as const,
      assetsInlineLimit: 1200000,
      cssCodeSplit: false,
      chunkSizeWarningLimit: 4000,
      reportCompressedSize: false,
      rollupOptions: {
        output: { format: 'iife' as const, inlineDynamicImports: true, entryFileNames: 'assets/demo.js', assetFileNames: 'assets/demo[extname]' },
      },
    },
  };
}
