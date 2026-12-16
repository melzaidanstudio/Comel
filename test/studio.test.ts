import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lintPost } from '../src/lib/studio/lint';
import { extractJson } from '../src/lib/studio/ai';
import { zonedDate, zonedToUtc } from '../src/lib/studio/time';
import { RUMUS, detectRumus } from '../src/lib/studio/hooks';
import { verdict } from '../src/lib/studio/review';
import { lintUtas, rapikanUtas } from '../src/lib/studio/story';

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
  assert.deepEqual(verdict({ plan: 80, viral: 75, audit: 70, cerita: 75 }, 0), { rata: 75, lolos: true });
  assert.equal(verdict({ plan: 95, viral: 95, audit: 95, cerita: 55 }, 0).lolos, false); // cerita di bawah 60
  assert.equal(verdict({ plan: 68, viral: 68, audit: 68, cerita: 68 }, 0).lolos, false); // rata-rata < 70
  assert.equal(verdict({ plan: 90, viral: 90, audit: 90, cerita: 90 }, 1).lolos, false); // lint gagal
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

test('rapikanUtas: ajakan ke bio dipindah ke akhir bagian terakhir', () => {
  const r = rapikanUtas([
    'Saya hampir buang botol jamu itu.\nBtw Yang Butuh Jamu Sehat, Mampir Ke Bio ya kak\nTernyata salahnya di jam minum.',
    'Ambil template ini. Btw yang butuh jamu sehat, mampir ke bio ya kak. Isinya jam minum.',
    '**Kamu** paling sering skip di jam berapa? Tulis jamnya, biar saya bikinkan jadwal yang pas.',
  ]);
  assert.equal(r.length, 3);
  assert.ok(!/bio/i.test(r[0]) && !/bio/i.test(r[1]), r.join(' | '));
  assert.ok(r[0].includes('Ternyata salahnya'));
  assert.ok(r[1].startsWith('Ambil template ini.') && r[1].includes('Isinya jam minum.'));
  assert.ok(r[2].endsWith('Btw Yang Butuh Jamu Sehat, Mampir Ke Bio ya kak'), r[2]);
  assert.ok(!r[2].includes('**'));
  assert.equal((r.join('\n').match(/bio/gi) || []).length, 1);
});

test('rapikanUtas: em dash, kosong, batas bagian & panjang', () => {
  const r = rapikanUtas(['Hook \u2014 kuat', '', '  ', 'x'.repeat(30) + '. ' + 'y'.repeat(600)]);
  assert.equal(r.length, 2);
  assert.ok(!r[0].includes('\u2014'));
  assert.ok(r[1].length <= 500);
  const many = rapikanUtas(['1', '2', '3', '4', '5', '6', '7', 'CTA']);
  assert.equal(many.length, 6);
  assert.equal(many[5], 'CTA');
});

test('lintUtas: nomor bagian & aturan baris pertama hanya bagian 1', () => {
  const r = lintUtas(['Hook pendek', `${'z'.repeat(130)}`, 'Enak \u2014 banget'], 'Jamu');
  assert.ok(r.gagal.some((g) => g.startsWith('bagian 3:') && g.includes('dash')));
  assert.ok(!r.awas.some((a) => a.includes('baris pertama')));
  assert.deepEqual(lintUtas(['Satu saja']).gagal, []);
});
