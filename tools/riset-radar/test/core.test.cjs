const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');
const now = Date.UTC(2026, 11, 26, 5);

test('tanggal Inggris dan Indonesia', () => {
  assert.deepEqual(C.parseDates('Started running on Oct 23, 2026'), [Date.UTC(2026, 9, 23)]);
  assert.deepEqual(C.parseDates('Mulai dijalankan pada 23 Okt 2026'), [Date.UTC(2026, 9, 23)]);
  assert.deepEqual(C.parseDates('1 Agu 2026 - 5 Des 2026'), [Date.UTC(2026, 7, 1), Date.UTC(2026, 11, 5)]);
  assert.deepEqual(C.parseDates('Library ID: 1272329381714851'), []);
});
test('lama tayang; iklan berhenti dihitung sampai tanggal berhenti', () => {
  assert.equal(C.daysRunning(Date.UTC(2026, 9, 23), null, now), 64);
  assert.equal(C.daysRunning(Date.UTC(2026, 7, 1), Date.UTC(2026, 7, 11), now), 10);
  assert.equal(C.daysRunning(null, null, now), null);
});
test('boost vs mandiri', () => {
  const v = (o) => C.classify({ linkHost: 's.shopee.co.id', viewPageId: '', ...o });
  assert.equal(v({ name: 'Shopee', slug: 'racunemak' }), 'BOOST');
  assert.equal(v({ name: 'Shopee', slug: 'ShopeeID' }), 'SHOPEE');
  assert.equal(v({ name: 'Racun Emak', slug: 'racunemak' }), 'MANDIRI');
  assert.equal(v({ name: 'PROMO Shopee', slug: 'promoshopee' }), 'MANDIRI'); // nama mirip, bukan Shopee
  assert.equal(v({ name: 'Pigeon', slug: 'pigeon', linkHost: 'shopee.co.id' }), 'TOKO');
  assert.equal(v({ name: 'Toko A', slug: 'tokoa', linkHost: 'wa.me' }), 'LAIN');
  assert.equal(v({ name: 'Toko A', slug: 'tokoa', linkHost: 's.shopee.co.id.jahat.com' }), 'LAIN');
});
test('link dan slug', () => {
  assert.equal(C.unwrap('https://l.facebook.com/l.php?u=https%3A%2F%2Fs.shopee.co.id%2Fabc&h=x'), 'https://s.shopee.co.id/abc');
  assert.equal(C.pageSlug('https://www.facebook.com/profile.php?id=615'), '615');
  assert.equal(C.pageSlug('https://www.facebook.com/racunemak/'), 'racunemak');
  assert.equal(C.pageSlug('https://l.facebook.com/l.php?u=x'), '');
});
test('kelompok video menghitung fanpage berbeda', () => {
  const v = (slug, hash, duration = 15) => ({ type: 'video', slug, hash, duration, start: now });
  const g = C.groupVideos([v('a', 'ffff0000ffff0000'), v('b', 'ffff0000ffff0001'), v('a', 'ffff0000ffff0000'), v('c', 'ffff0000ffff0000', 40), v('d', '')]);
  assert.equal(g[0].pages.length, 2);
  assert.equal(g[0].ads.length, 3);
  assert.equal(g.length, 2); // durasi beda dipisah; tanpa sidik jari diabaikan
});
test('CSV aman dari rumus', () => assert.equal(C.csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"'));
