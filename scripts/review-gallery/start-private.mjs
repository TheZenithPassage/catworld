// Installed as a pinned copy outside the checkout, beside preview-access.mjs and jose.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
import { updateControl } from './control.mjs';
import { preview } from './host.mjs';
import { ownerAccess } from './preview-access.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
let control;
try {
  const config = JSON.parse(await readFile(new URL('./access.json', import.meta.url), 'utf8'));
  const backend = preview({ root, repository: config.repository });
  control = updateControl({ ...backend, origin: config.origin, authorize: ownerAccess(config) });
} catch {
  console.error('Update disabled. Check private installation.');
}
serve(root, 4423, control);
