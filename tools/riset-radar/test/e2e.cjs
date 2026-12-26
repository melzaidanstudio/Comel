// Muat ekstensi asli di Chromium terhadap halaman TIRUAN Ad Library. Pakai: node test/e2e.cjs [folder-screenshot]
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const https = require('node:https'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), assert = require('node:assert/strict');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-'));
const sh = (c, a) => execFileSync(c, a, { stdio: ['ignore', 'ignore', 'pipe'] });
sh('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${tmp}/k.pem`, '-out', `${tmp}/c.pem`, '-days', '2', '-subj', '/CN=localhost']);
const img = (src, name, size, q) => sh('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', src, '-frames:v', '1', '-vf', `scale=${size}`, '-q:v', q, `${tmp}/${name}.jpg`]);
img('testsrc=s=640x640', 'a1', '640:640', '2');
img('testsrc=s=640x640', 'a2', '400:400', '20'); // video sama, diunggah ulang: lebih kecil, kompresi lain
img('testsrc=s=640x640', 'a3', '500:500', '10');
img('mandelbrot=s=640x640', 'b1', '640:640', '2');
img('color=black:s=640x640', 'h1', '640:640', '2');
img('color=black:s=640x640', 'h2', '640:640', '2');

const ago = (d) => new Date(Date.now() - d * 864e5).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
let n = 0;
const card = (o) => `<div class="card"><div><div><span>Active</span></div><div><span>Library ID: ${100000000000000 + ++n}</span></div><div><span>Started running on ${ago(o.days)}</span></div>
 ${o.variants ? `<div><b>${o.variants} ads</b> use this creative and text</div>` : ''}<div role="button">See ad details</div></div><hr>
 <div><a href="https://www.facebook.com/${o.slug}/"><img width="32" height="32" alt=""></a><a href="https://www.facebook.com/${o.slug}/"><span>${o.name}</span></a><div><span>Sponsored</span></div></div>
 <div>${o.text}</div><video width="200" height="200" poster="https://video.fbcdn.net/${o.img}.jpg"></video><div>0:00 / 0:${o.dur || 15}</div>
 <a href="https://l.facebook.com/l.php?u=${encodeURIComponent(o.to || 'https://s.shopee.co.id/x' + n)}"><div>S.SHOPEE.CO.ID</div><div>Shop now</div></a></div>`;
const first = [
  card({ name: 'Shopee', slug: 'racunemak', days: 45, img: 'a1', text: 'Tisu tebal hemat', variants: 4 }),
  card({ name: 'Racun Jajan', slug: 'racunjajan', days: 20, img: 'a2', text: 'Tisu paling awet' }),
  card({ name: 'Info Diskon', slug: 'profile.php?id=615001', days: 3, img: 'a3', text: '=1+1 &lt;img src=x onerror=window.__xss=1&gt;' }),
  card({ name: 'Shopee', slug: 'ShopeeID', days: 60, img: 'b1', text: 'Gratis ongkir' }),
  card({ name: 'Toko WA', slug: 'tokowa', days: 2, img: 'h1', text: 'Chat kami', to: 'https://wa.me/62' }),
];
const later = card({ name: 'PROMO Shopee', slug: 'promoshopee', days: 1, img: 'h2', text: 'Promo tengah malam' });
const page = `<!doctype html><meta charset="utf-8"><style>body{font:14px sans-serif;background:#f0f2f5}.grid{display:grid;grid-template-columns:repeat(3,260px);gap:12px}.card{background:#fff;padding:12px}</style><h1>Ad Library (tiruan untuk tes)</h1><div class="grid" id="g">${first.join('')}</div>`;
const server = https.createServer({ key: fs.readFileSync(`${tmp}/k.pem`), cert: fs.readFileSync(`${tmp}/c.pem`) }, (q, r) => {
  const m = q.url.match(/^\/(\w+)\.jpg$/);
  if (q.headers.host.includes('fbcdn.net') && m) { r.setHeader('content-type', 'image/jpeg'); return r.end(fs.readFileSync(`${tmp}/${m[1]}.jpg`)); }
  if (q.url.startsWith('/ads/library')) { r.setHeader('content-type', 'text/html'); return r.end(page); }
  r.statusCode = 404; r.end();
});
(async () => {
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const port = server.address().port, ext = path.resolve(__dirname, '..');
  const ctx = await chromium.launchPersistentContext(path.join(tmp, 'prof'), {
    channel: 'chromium', headless: true, viewport: { width: 1366, height: 900 }, deviceScaleFactor: 2,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, `--host-resolver-rules=MAP * 127.0.0.1:${port}`, '--ignore-certificate-errors', '--no-proxy-server'],
  });
  try {
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto('https://www.facebook.com/ads/library/?q=tisu');
    const panel = p.locator('#riset-radar');
    await panel.getByText('Riset Radar · 5 iklan').waitFor({ timeout: 15000 });
    await p.evaluate((h) => document.getElementById('g').insertAdjacentHTML('beforeend', h), later); // meniru gulir
    await panel.getByText('Riset Radar · 6 iklan').waitFor({ timeout: 15000 });
    for (const t of ['Boost Shopee 1', 'Mandiri 3', 'Iklan Shopee 1']) assert.equal(await panel.getByRole('button', { name: t, exact: true }).count(), 1, t);
    await panel.getByText('video di 3 fanpage').first().waitFor({ timeout: 15000 });
    const top = await panel.locator('.r').first().innerText();
    assert.match(top, /Boost Shopee/); assert.match(top, /racunemak/); assert.match(top, /45 hari/); assert.match(top, /4 variasi/);
    if (process.argv[2]) await p.screenshot({ path: path.join(process.argv[2], 'radar-kandidat.png') });
    await panel.getByRole('button', { name: 'Video sama' }).click();
    assert.equal(await panel.locator('.r').count(), 1, 'thumbnail hitam polos tidak boleh dianggap video sama');
    assert.match(await panel.locator('.r').innerText(), /3 fanpage · 3 iklan · banyak dipakai/);
    if (process.argv[2]) await p.screenshot({ path: path.join(process.argv[2], 'radar-video.png') });
    const [dl] = await Promise.all([p.waitForEvent('download'), panel.getByRole('button', { name: 'Unduh CSV' }).click()]);
    const csv = fs.readFileSync(await dl.path(), 'utf8');
    assert.equal(csv.trim().split('\r\n').length, 7); assert.match(csv, /"'=1\+1/);
    assert.equal(await p.evaluate(() => window.__xss), undefined);
    await p.reload();
    await panel.getByText('Riset Radar · 6 iklan').waitFor({ timeout: 15000 }); // tersimpan setelah muat ulang
    assert.deepEqual(errs, []);
    console.log('e2e lolos');
  } finally { await ctx.close(); server.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
})().catch((e) => { console.error(e); process.exit(1); });
