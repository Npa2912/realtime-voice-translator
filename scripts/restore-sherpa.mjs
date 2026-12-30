import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

const wasm = gunzipSync(readFileSync(new URL('../vendor/sherpa.wasm.gz', import.meta.url)));
if (createHash('sha256').update(wasm).digest('hex') !== '9c3a0caf3091c02b0027c5dfae4253bf9acecee3cd239008a46c0d6afe700b6a') {
  throw new Error('Bundled Sherpa runtime failed verification');
}
writeFileSync(new URL('../public/lib/sherpa.wasm', import.meta.url), wasm);
