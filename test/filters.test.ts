import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPost, evalExpr, hasSearchSource, parseExpr, positiveTerms, normTag, parseTagList, tagMatches } from '../src/lib/filters';
import type { Post } from '../src/lib/types';

const now = Math.floor(Date.now() / 1000);
const post = (p: Partial<Post> = {}): Post => ({
  code: 'x', pk: '', fbid: '', mediaId: '', username: 'a', userId: '', text: 'Kuliner Bogor mantap',
  likes: 150, replies: 60, reposts: 10, shares: 55, quotes: 0, takenAt: now - 3600, isReply: false,
  replyToUser: null, url: '', tag: null, ...p,
});

test('ekspresi boolean', () => {
  const ast = parseExpr('kuliner AND (bogor OR "kota hujan") -promo');
  assert.equal(evalExpr(ast, 'Kuliner enak di Bogor!'), true);
  assert.equal(evalExpr(ast, 'kuliner di kota hujan'), true);
  assert.equal(evalExpr(ast, 'kuliner jakarta'), false);
  assert.equal(evalExpr(ast, 'promo kuliner bogor'), false);
  assert.deepEqual(positiveTerms(ast), ['kuliner', 'bogor', 'kota hujan']);
});

test('operator bahasa Indonesia & implicit AND', () => {
  assert.equal(evalExpr(parseExpr('kuliner ATAU bogor'), 'jalan2 ke bogor'), true);
  assert.equal(evalExpr(parseExpr('kuliner bogor'), 'jalan2 ke bogor'), false);
  assert.equal(evalExpr(parseExpr('makan BUKAN diet'), 'makan siang diet'), false);
  assert.equal(parseExpr('   '), null);
  assert.throws(() => parseExpr('(kuliner OR bogor'), /Kurung/);
  assert.throws(() => parseExpr('kuliner OR'), /terpotong/);
});

test('filter viralitas & waktu', () => {
  const f = { minLikes: 100, minReplies: 50, minShares: 50, metricLogic: 'all', maxAgeHours: 24 };
  assert.deepEqual(checkPost(post(), f, { ast: parseExpr('kuliner AND bogor') }), { ok: true });
  assert.equal(checkPost(post({ shares: 10 }), f).ok, false);
  assert.equal(checkPost(post({ shares: 10 }), { ...f, metricLogic: 'any' }).ok, true);
  assert.equal(checkPost(post({ takenAt: now - 86400 * 2 }), f).ok, false);
  assert.equal(checkPost(post(), f, { ownUsername: 'A' }).ok, false);
  assert.equal(checkPost(post({ isReply: true }), f).ok, false);
  assert.equal(checkPost(post(), { ...f, excludeWords: 'mantap' }).ok, false);
});

test('topic tag', () => {
  assert.equal(normTag('#Kuliner Bogor'), 'kulinerbogor');
  assert.deepEqual(parseTagList('#Kuliner Bogor, Food Threads\nBogor'), ['Kuliner Bogor', 'Food Threads', 'Bogor']);
  const tag = { id: '1', name: 'Kuliner Bogor', display: 'kulinerbogor', community: false };
  assert.equal(tagMatches(tag, ['kulinerbogor']), true);
  assert.equal(tagMatches(tag, ['bogor']), false);
  assert.equal(tagMatches(tag, ['bogor'], 'contains'), true);
  const f = { topicTags: 'Kuliner Bogor, Food Threads', tagMatch: 'exact' };
  assert.equal(checkPost(post({ tag: { ...tag, name: 'Food Threads', display: 'Food Threads' } }), f).ok, true);
  assert.equal(checkPost(post({ tag: { ...tag, name: 'Bogor', display: 'Bogor' } }), f).ok, false);
  assert.equal(checkPost(post({ tag: null }), f).reason, 'tanpa topic tag');
  assert.equal(checkPost(post({ tag: { ...tag, name: 'Politik', display: 'politik' } }), { excludeTags: 'politik' }).ok, false);
  assert.equal(checkPost(post({ text: 'enak', tag }), {}, { ast: parseExpr('"kuliner bogor"') }).ok, true);
});

test('ekspresi: -(a OR b) = NOT (a OR b)', () => {
  const ast = parseExpr('kuliner -(promo OR diskon)');
  assert.deepEqual(ast, { op: 'AND', a: { op: 'TERM', v: 'kuliner' }, b: { op: 'NOT', a: { op: 'OR', a: { op: 'TERM', v: 'promo' }, b: { op: 'TERM', v: 'diskon' } } } });
  assert.deepEqual(positiveTerms(ast!), ['kuliner']);
});

test('rekomendasi: kata utama & aturan', async () => {
  const { guessKeyword, viralRules, earlyQueries, earlyRules } = await import('../src/lib/recommend');
  const t = { name: 'kuliner bogor viral', queries: ['kuliner bogor'], topicTags: 'Kuliner Bogor', matchExpr: '', excludeTags: '' };
  assert.equal(guessKeyword(t), 'bogor');
  assert.equal(guessKeyword({ ...t, topicTags: '', queries: [], name: 'Kopi Depok' }), 'depok');
  const v = viralRules(t, 'bogor');
  assert.equal(v.matchExpr, '"bogor" (kuliner OR makan OR jajan OR kopi OR resto OR cafe OR kafe OR warung OR enak OR menu OR kedai) -loker -lowongan -dijual');
  const ast = parseExpr(v.matchExpr)!;
  assert.equal(evalExpr(ast, 'Bogor hujan guys'), false);
  assert.equal(evalExpr(ast, 'CRV 2 Ciomas Bogor'), false);
  assert.equal(evalExpr(ast, 'Tempat makan enak di Bogor'), true);
  assert.equal(evalExpr(ast, 'Loker kuliner Bogor'), false);
  assert.equal(v.excludeTags, 'Loker Bogor');
  assert.equal(v.metricLogic, 'any');
  assert.ok(parseExpr(v.matchExpr));
  assert.deepEqual(earlyQueries(t, 'bogor'), ['kuliner bogor', 'makanan bogor', 'jajanan bogor']);
  const e = earlyRules(t, 'bogor', ['kuliner bogor']);
  assert.equal(e.name, 'Komentator awal Bogor');
  assert.equal(e.dryRun, true);
  assert.equal(e.minLikes + e.minReplies, 0);
});

test('hasSearchSource: trigger tanpa sumber pencarian ditolak', () => {
  const base = { queries: [] as string[], matchExpr: '', topicTags: '', tagAsSource: true };
  assert.equal(hasSearchSource(base), false);
  assert.equal(hasSearchSource({ ...base, queries: ['kuliner bogor'] }), true);
  assert.equal(hasSearchSource({ ...base, topicTags: 'Kuliner Bogor' }), true);
  assert.equal(hasSearchSource({ ...base, topicTags: 'Kuliner Bogor', tagAsSource: false }), false);
  assert.equal(hasSearchSource({ ...base, matchExpr: 'bogor -loker' }), true);
  assert.equal(hasSearchSource({ ...base, matchExpr: '-loker' }), false);
});

test('rekomendasi: kata utama berupa operator tetap aman', async () => {
  const { keywordExpr, title, isEarlyTrigger } = await import('../src/lib/recommend');
  for (const kw of ['atau', 'or', 'not', 'dan', 'bukan', '-bogor', 'kota bogor']) {
    const ast = parseExpr(keywordExpr(kw));
    assert.ok(ast, kw);
    assert.equal(evalExpr(ast!, `ada ${kw} di sini`), true, kw);
  }
  assert.equal(title('ñandu kota'), 'Ñandu Kota');
  assert.equal(isEarlyTrigger({ name: 'Komentator awal Bogor' }), true);
  assert.equal(isEarlyTrigger({ name: 'kuliner bogor viral' }), false);
});

test('jelajah otomatis: kata pencarian dari jawaban AI dirapikan', async () => {
  const { parseExploreQueries, pickForRun } = await import('../src/lib/explore');
  const raw = '<think>pikir dulu</think>Berikut kata pencarian:\n1. Kuliner Bogor\n- #JajananBogor\n• "tips jualan online"\n4) kuliner bogor\nini adalah kalimat yang terlalu panjang untuk dicari\nab';
  assert.deepEqual(parseExploreQueries(raw), ['kuliner bogor', 'jajananbogor', 'tips jualan online']);
  assert.deepEqual(parseExploreQueries('kopi, seblak, umkm'), ['kopi', 'seblak', 'umkm']);
  const picked = pickForRun(['a1', 'b2', 'c3', 'd4', 'e5'], 3, () => 0.5);
  assert.equal(picked.length, 3);
  assert.equal(new Set(picked).size, 3);
});
