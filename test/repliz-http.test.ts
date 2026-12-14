import { test } from 'node:test';
import assert from 'node:assert/strict';
import { networkErrorCode, ReplizError, sendWithRetry, type HttpRequest } from '../src/lib/repliz';
import { MAX_NETWORK_FAILS, searchSources } from '../src/lib/search-sources';

/** Error seperti yang dilempar fetch Node (undici): "fetch failed" dengan kode di `cause`. */
function fetchFailed(code: string) {
  return Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error(code.toLowerCase()), { code }) });
}
const ok = (status = 200, body = '{"ok":true}') => new Response(body, { status });

/** fetch palsu: tiap panggilan mengambil langkah berikutnya (Response, Error, atau 'hang' sampai di-abort). */
function fakeFetch(steps: Array<Response | Error | 'hang'>) {
  const calls: string[] = [];
  const impl = (async (_url: string | URL | Request, init?: RequestInit) => {
    calls.push(String(init?.method));
    const step = steps[Math.min(calls.length - 1, steps.length - 1)];
    if (step === 'hang') {
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      });
    }
    if (step instanceof Error) throw step;
    return step.clone();
  }) as typeof fetch;
  return { impl, calls };
}

const deps = (f: typeof fetch) => ({ fetch: f, sleep: async () => {}, delays: [0, 0] });
const req = (method: string, timeoutMs = 1000): HttpRequest => ({ method, url: 'https://api.repliz.test/x', headers: {}, timeoutMs });

test('networkErrorCode: kode dari cause, cause bertingkat, dan AggregateError', () => {
  assert.equal(networkErrorCode(fetchFailed('ECONNRESET')), 'ECONNRESET');
  const nested = Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('x'), { cause: { code: 'UND_ERR_SOCKET' } }) });
  assert.equal(networkErrorCode(nested), 'UND_ERR_SOCKET');
  const agg = Object.assign(new TypeError('fetch failed'), { cause: new AggregateError([Object.assign(new Error('v6'), { code: 'ENETUNREACH' })]) });
  assert.equal(networkErrorCode(agg), 'ENETUNREACH');
  assert.equal(networkErrorCode(new Error('tanpa kode')), '');
});

test('GET: koneksi putus sekali lalu berhasil → diulang, tercatat pulih', async () => {
  const f = fakeFetch([fetchFailed('ECONNRESET'), ok()]);
  const r = await sendWithRetry(req('GET'), deps(f.impl));
  assert.equal(r.status, 200);
  assert.equal(r.attempts, 2);
  assert.equal(r.recovered, 'ECONNRESET');
  assert.equal(f.calls.length, 2);
});

test('GET: gateway 503 lalu 200 → diulang', async () => {
  const f = fakeFetch([ok(503, 'busy'), ok()]);
  const r = await sendWithRetry(req('GET'), deps(f.impl));
  assert.equal(r.ok, true);
  assert.equal(r.recovered, 'HTTP 503');
});

test('GET: 503 terus-menerus → maks 3 percobaan, jawaban terakhir dikembalikan', async () => {
  const f = fakeFetch([ok(503, 'busy')]);
  const r = await sendWithRetry(req('GET'), deps(f.impl));
  assert.equal(r.status, 503);
  assert.equal(f.calls.length, 3);
});

test('GET: error 4xx tidak diulang', async () => {
  const f = fakeFetch([ok(429, '{"message":"limit"}')]);
  const r = await sendWithRetry(req('GET'), deps(f.impl));
  assert.equal(r.status, 429);
  assert.equal(f.calls.length, 1);
});

test('GET: koneksi gagal terus → 3 percobaan, pesan menyebut kode error', async () => {
  const f = fakeFetch([fetchFailed('ECONNRESET')]);
  await assert.rejects(sendWithRetry(req('GET'), deps(f.impl)), (e: unknown) => {
    assert.ok(e instanceof ReplizError);
    assert.equal(e.status, 0);
    assert.match(e.message, /Gagal menghubungi Repliz \(ECONNRESET, 3× percobaan\)/);
    return true;
  });
  assert.equal(f.calls.length, 3);
});

test('GET: timeout diulang sekali saja', async () => {
  const f = fakeFetch(['hang']);
  await assert.rejects(sendWithRetry(req('GET', 20), deps(f.impl)), /Repliz tidak menjawab \(timeout 0 dtk, 2× percobaan\)/);
  assert.equal(f.calls.length, 2);
});

test('GET dengan retryOnTimeout: false (pencarian) → timeout tidak diulang', async () => {
  const f = fakeFetch(['hang']);
  await assert.rejects(sendWithRetry({ ...req('GET', 20), retryOnTimeout: false }, deps(f.impl)), /timeout 0 dtk\)/);
  assert.equal(f.calls.length, 1);
});

test('POST: koneksi putus (bisa sudah terkirim) TIDAK diulang → tidak pasti', async () => {
  const f = fakeFetch([fetchFailed('ECONNRESET'), ok()]);
  await assert.rejects(sendWithRetry(req('POST'), deps(f.impl)), (e: unknown) => {
    assert.ok(e instanceof ReplizError);
    assert.equal(e.status, 0);
    assert.equal(e.notSent, false);
    return true;
  });
  assert.equal(f.calls.length, 1);
});

test('POST: timeout TIDAK diulang', async () => {
  const f = fakeFetch(['hang']);
  await assert.rejects(sendWithRetry(req('POST', 20), deps(f.impl)), /timeout/);
  assert.equal(f.calls.length, 1);
});

test('POST: gagal sebelum terkirim (DNS) → aman diulang', async () => {
  const f = fakeFetch([fetchFailed('ENOTFOUND'), ok(201, '{"commentId":"c1"}')]);
  const r = await sendWithRetry(req('POST'), deps(f.impl));
  assert.equal(r.status, 201);
  assert.equal(f.calls.length, 2);
});

test('POST: gagal sebelum terkirim terus → notSent = true (pasti belum terkirim)', async () => {
  const f = fakeFetch([fetchFailed('ECONNREFUSED')]);
  await assert.rejects(sendWithRetry(req('POST'), deps(f.impl)), (e: unknown) => {
    assert.ok(e instanceof ReplizError);
    assert.equal(e.notSent, true);
    return true;
  });
  assert.equal(f.calls.length, 3);
});

test('POST: 503 tidak diulang (gateway mungkin sudah meneruskan)', async () => {
  const f = fakeFetch([ok(503, 'busy'), ok()]);
  const r = await sendWithRetry(req('POST'), deps(f.impl));
  assert.equal(r.status, 503);
  assert.equal(f.calls.length, 1);
});

const net = (label: string) => new ReplizError(0, `Repliz tidak menjawab (timeout) ${label}`);

test('searchSources: satu sumber gagal jaringan, sumber lain tetap dicari', async () => {
  const sources = ['a', 'b', 'c'].map((label) => ({ label }));
  const r = await searchSources(sources, async (s) => { if (s.label === 'b') throw net('b'); return s.label.toUpperCase(); });
  assert.deepEqual(r.found.map((x) => x.result), ['A', 'C']);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /"b"/);
});

test(`searchSources: ${MAX_NETWORK_FAILS} sumber berturut-turut gagal jaringan → sisa sumber dilewati`, async () => {
  const sources = ['a', 'b', 'c', 'd', 'e'].map((label) => ({ label }));
  const tried: string[] = [];
  const r = await searchSources(sources, async (s) => { tried.push(s.label); if (s.label !== 'a') throw net(s.label); return 1; });
  assert.deepEqual(tried, ['a', 'b', 'c']);
  assert.equal(r.found.length, 1);
  assert.match(r.errors.at(-1) || '', /tidak stabil: 2 sumber lain dilewati/);
});

test('searchSources: kegagalan bukan-beruntun tidak memicu penghentian', async () => {
  const sources = ['a', 'b', 'c', 'd'].map((label) => ({ label }));
  const r = await searchSources(sources, async (s) => { if (s.label === 'a' || s.label === 'c') throw net(s.label); return s.label; });
  assert.deepEqual(r.found.map((x) => x.result), ['b', 'd']);
});

test('searchSources: error tingkat akun (401/402/403/429) menghentikan semuanya', async () => {
  const sources = ['a', 'b'].map((label) => ({ label }));
  await assert.rejects(searchSources(sources, async () => { throw new ReplizError(402, 'paket'); }), /paket/);
});

test('searchSources: error lain (mis. 500) dicatat per sumber, tidak menghentikan', async () => {
  const sources = ['a', 'b', 'c'].map((label) => ({ label }));
  const r = await searchSources(sources, async (s) => { if (s.label !== 'c') throw new ReplizError(500, 'server'); return s.label; });
  assert.deepEqual(r.found.map((x) => x.result), ['c']);
  assert.equal(r.errors.length, 2);
});
