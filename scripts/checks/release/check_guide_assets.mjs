import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { guideAssets, verifyGuideAssets } from '../../guide-assets.mjs';

const directory = mkdtempSync(join(tmpdir(), 'iem-guide-assets-'));
try {
  assert.throws(() => verifyGuideAssets(directory), /Missing or changed IEM guide asset/);
  verifyGuideAssets(directory, { allowMissing: true });

  // The public repository leaves these pictures out. A checkout that has any of them must have them all.
  const published = guideAssets.some(asset => existsSync(join('public', asset.path)));
  for (const asset of guideAssets) {
    mkdirSync(dirname(join(directory, asset.path)), { recursive: true });
    if (published) copyFileSync(join('public', asset.path), join(directory, asset.path));
  }
  if (published) verifyGuideAssets(directory);

  // The last one, so that a check of only the first files is noticed.
  const file = join(directory, guideAssets.at(-1).path);
  writeFileSync(file, 'Synthetic altered guide asset');
  for (const allowMissing of [false, true]) {
    assert.throws(() => verifyGuideAssets(directory, { allowMissing }), /Missing or changed IEM guide asset/);
  }

  unlinkSync(file);
  symlinkSync(import.meta.filename, file);
  assert.throws(() => verifyGuideAssets(directory, { allowMissing: true }), /Missing or changed IEM guide asset/);
  console.log(`PASS full packages ${published ? 'accept and ' : ''}require all published guide assets, previews allow absent files, and altered files and symlinks are rejected.`);
} finally {
  rmSync(directory, { recursive: true, force: true });
}
