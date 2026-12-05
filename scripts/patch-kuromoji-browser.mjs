import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(root, 'node_modules/kuromoji/build/kuromoji.js');
const target = resolve(root, 'node_modules/kuromoji/build/kuromoji-rikipath.js');
const original = readFileSync(source, 'utf8');
const before = `        var gz = new zlib.Zlib.Gunzip(new Uint8Array(arraybuffer));
        var typed_array = gz.decompress();
        callback(null, typed_array.buffer);`;
const after = `        var bytes = new Uint8Array(arraybuffer);
        // Browsers already unzip responses sent with Content-Encoding: gzip.
        var typed_array = bytes[0] === 0x1f && bytes[1] === 0x8b
            ? new zlib.Zlib.Gunzip(bytes).decompress() : bytes;
        callback(null, typed_array.buffer.slice(typed_array.byteOffset,
            typed_array.byteOffset + typed_array.byteLength));`;

if (original.split(before).length !== 2) {
  throw new Error('Unsupported Kuromoji browser build: dictionary loader changed.');
}
writeFileSync(target, original.replace(before, after));
console.log('Prepared Kuromoji browser dictionary loader.');
