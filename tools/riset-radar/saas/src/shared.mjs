// Logika dan pembaca kartu yang sama dengan ekstensi (../core.js, ../reader.js).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const at = (f) => new URL('../../' + f, import.meta.url);
/** Isi ekstensi Chrome yang bisa diunduh pengguna dari aplikasi. */
export const EXTENSION = ['manifest.json', 'core.js', 'reader.js', 'content.js', 'background.js', 'README.md'].map((name) => ({ name: 'riset-radar/' + name, data: readFileSync(at(name)) }));
export const Core = createRequire(import.meta.url)('../../core.js');
export const BROWSER_SRC = readFileSync(at('core.js'), 'utf8') + '\n' + readFileSync(at('reader.js'), 'utf8');
