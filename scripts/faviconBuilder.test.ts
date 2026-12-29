import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildPngIco,
  emitFaviconAssets,
  SMC_FAVICON_PNG_48_B64,
} from './faviconBuilder';

test('buildPngIco produces a valid ICO header wrapping PNG payload', () => {
  const png = Buffer.from(SMC_FAVICON_PNG_48_B64, 'base64');
  const ico = buildPngIco(png, 48);

  assert.equal(ico.length, 22 + png.length);
  assert.equal(ico.readUInt16LE(0), 0); // Reserved
  assert.equal(ico.readUInt16LE(2), 1); // ICO type
  assert.equal(ico.readUInt16LE(4), 1); // 1 image
  assert.equal(ico.readUInt8(6), 48); // Width
  assert.equal(ico.readUInt8(7), 48); // Height
  assert.equal(ico.readUInt32LE(14), png.length); // Payload size
  assert.equal(ico.readUInt32LE(18), 22); // Payload offset
  // PNG magic bytes at offset 22
  assert.deepEqual([...ico.subarray(22, 26)], [0x89, 0x50, 0x4e, 0x47]);
});

test('emitFaviconAssets writes all 4 SMC favicon files with valid signatures', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smc-favicons-'));
  try {
    emitFaviconAssets(tmpDir);

    const ico = fs.readFileSync(path.join(tmpDir, 'favicon.ico'));
    const png48 = fs.readFileSync(path.join(tmpDir, 'favicon-48x48.png'));
    const png192 = fs.readFileSync(path.join(tmpDir, 'favicon-192x192.png'));
    const apple180 = fs.readFileSync(path.join(tmpDir, 'apple-touch-icon.png'));

    assert.equal(ico.readUInt16LE(2), 1);
    assert.deepEqual([...png48.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
    assert.deepEqual([...png192.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
    assert.deepEqual([...apple180.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
