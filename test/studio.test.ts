import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lintPost } from '../src/lib/studio/lint';
import { extractJson } from '../src/lib/studio/ai';
import { zonedDate, zonedToUtc } from '../src/lib/studio/time';
import { RUMUS, detectRumus } from '../src/lib/studio/hooks';
import { verdict } from '../src/lib/studio/review';

test('lint: postingan bersih lolos', () => {
  const r = lintPost('Saya salah 3 tahun soal sambal.\n\nTernyata cabainya harus disangrai dulu, baru diulek.\n\nKamu tim sangrai atau mentah?', 'Kuliner');
  assert.deepEqual(r.gagal, []);
});

test('lint: kegagalan pasti', () => {
  assert.ok(lintPost('', '').gagal.some((g) => g.includes('kosong')));
  assert.ok(lintPost('a'.repeat(501)).gagal.some((g) => g.includes('501 karakter')));
  assert.ok(lintPost('Enak — banget').gagal.some((g) => g.includes('dash')));
  assert.ok(lintPost('Enak​ banget').gagal.some((g) => g.includes('tak terlihat')));
  assert.ok(lintPost('Enak banget #kuliner', 'Bogor').gagal.some((g) => g.includes('tag topik')));
  assert.deepEqual(lintPost('Enak banget #kuliner').gagal, []);
});

test('lint: peringatan', () => {
  assert.ok(lintPost('Halo semua, ini cerita saya').awas.some((a) => a.includes('sapaan')));
  assert.ok(lintPost(`${'x'.repeat(130)}\nisi`).awas.some((a) => a.includes('baris pertama')));
});

test('extractJson toleran', () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('<think>pikir {x}</think>Ini dia: {"a":"}{","b":[1,2]} selesai'), { a: '}{', b: [1, 2] });
  assert.deepEqual(extractJson('[{"x":1}]'), [{ x: 1 }]);
  assert.throws(() => extractJson('tidak ada'), /JSON/);
  assert.throws(() => extractJson('{"a":1'), /terpotong/);
});

test('verdict: ambang rata-rata & minimum', () => {
  assert.deepEqual(verdict({ plan: 80, viral: 75, audit: 70 }, 0), { rata: 75, lolos: true });
  assert.equal(verdict({ plan: 95, viral: 95, audit: 55 }, 0).lolos, false); // satu di bawah 60
  assert.equal(verdict({ plan: 68, viral: 68, audit: 68 }, 0).lolos, false); // rata-rata < 70
  assert.equal(verdict({ plan: 90, viral: 90, audit: 90 }, 1).lolos, false); // lint gagal
});

test('zona waktu', () => {
  assert.equal(zonedToUtc('2026-12-20', '19:00', 'Asia/Jakarta').toISOString(), '2026-12-20T12:00:00.000Z');
  assert.equal(zonedToUtc('2026-07-01', '09:30', 'America/New_York').toISOString(), '2026-07-01T13:30:00.000Z');
  assert.equal(zonedDate(0, 'Asia/Jakarta', new Date('2026-12-16T18:00:00Z')), '2026-12-17');
  assert.equal(zonedDate(1, 'Asia/Jakarta', new Date('2026-12-16T01:00:00Z')), '2026-12-17');
});

test('26 rumus hook', () => {
  assert.equal(RUMUS.length, 26);
  assert.equal(detectRumus(''), null);
});
