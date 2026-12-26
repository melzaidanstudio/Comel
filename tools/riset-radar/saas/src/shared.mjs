// Logika yang sama dengan ekstensi (../core.js).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const at = (f) => new URL('../../' + f, import.meta.url);
/** Isi ekstensi Chrome yang bisa diunduh pengguna dari aplikasi. */
export const EXTENSION = ['manifest.json', 'core.js', 'reader.js', 'content.js', 'background.js', 'README.md'].map((name) => ({ name: 'riset-radar/' + name, data: readFileSync(at(name)) }));
export const Core = createRequire(import.meta.url)('../../core.js');
