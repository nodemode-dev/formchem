import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoConfig } from '../shared/vite-base';

export default demoConfig({ here: path.dirname(fileURLToPath(import.meta.url)), port: 5233, with3dmol: true });
