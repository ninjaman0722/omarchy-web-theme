// Gives each test its own copy of extension/ with a fixed Nord palette, so
// tests never depend on (or overwrite) the palette the theme service keeps live.
import { cpSync, copyFileSync, mkdtempSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

export function testExtension() {
  const dir = join(mkdtempSync(join(tmpdir(), 'owt-ext-')), 'extension');
  cpSync(join(here, '..', 'extension'), dir, { recursive: true });
  // Installed as manifest.json, the way sync-extension.sh does.
  renameSync(join(dir, 'browser-manifest.json'), join(dir, 'manifest.json'));
  copyFileSync(join(here, 'nord.toml'), join(dir, 'colors.toml'));
  return dir;
}
