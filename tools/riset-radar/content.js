(() => {
  const C = globalThis.RadarCore;
  const KEY = 'radar.ads', MAX = 3000;
  const ads = new Map();
  let tab = 'kandidat', label = 'SEMUA', open = true;

  // ---------- baca kartu ----------
  const ID_RE = /^[^\d\n]{2,30}:\s*(\d{12,20})$/;
  const SPONSORED = /^(Sponsored|Bersponsor|Disponsori)$/i;

  function idNodes() {
    return [...document.querySelectorAll('span')].filter((s) => !s.querySelector('span') && ID_RE.test(s.textContent.trim()));
  }
  /** Leluhur terbesar yang masih memuat satu ID iklan saja. */
  function cardOf(node, all) {
    let c = node;
    for (let i = 0; i < 16; i++) {
      const p = c.parentElement;
      if (!p || p === document.body || all.some((n) => n !== node && p.contains(n))) break;
      c = p;
      if (all.length === 1 && c.innerText.split('\n').some((l) => SPONSORED.test(l.trim())) && c.querySelector('a[href*="l.facebook.com"],video')) break;
    }
    return c;
  }
  function readCard(node, all, viewPageId) {
    const card = cardOf(node, all);
    const lines = card.innerText.split('\n').map((l) => l.trim()).filter(Boolean);
    const sp = lines.findIndex((l) => SPONSORED.test(l));
    if (sp < 0) return null; // kartu belum selesai dimuat
    const id = node.textContent.trim().match(ID_RE)[1];
    const links = [...card.querySelectorAll('a[href]')];
    const slug = links.map((a) => C.pageSlug(a.href)).find(Boolean) || '';
    const dest = links.map((a) => C.unwrap(a.href)).filter((h) => h && !/(^|\.)facebook\.com$/.test(C.hostOf(h)));
    const target = dest.find((h) => C.shopeeHost(C.hostOf(h))) || dest[0] || '';
    const dates = C.parseDates(lines.slice(0, sp).join('\n'));
    const video = card.querySelector('video');
    const imgs = [...card.querySelectorAll('img')].filter((i) => (i.naturalWidth || i.width) >= 150);
    const clock = card.innerText.match(/\d+:\d{2}\s*\/\s*(\d+):(\d{2})/);
    let duration = video && Number.isFinite(video.duration) ? Math.round(video.duration) : 0;
    if (!duration && clock) duration = +clock[1] * 60 + +clock[2];
    const variants = (card.innerText.match(/(\d+) (?:ads? use|iklan (?:menggunakan|memakai))/i) || [])[1];
    const name = lines[sp - 1] || '';
    const src = video ? (video.currentSrc || video.src || video.querySelector('source')?.src || '') : '';
    const head = lines.slice(0, sp).join('\n');
    return {
      card,
      ad: {
        id, name, slug, target: target.split('?')[0].slice(0, 200),
        label: C.classify({ name, slug, linkHost: C.hostOf(target), viewPageId }),
        start: dates[0] ?? null, end: dates[1] ?? null,
        active: !/\b(Inactive|Tidak aktif|Nonaktif)\b/i.test(head),
        type: video ? 'video' : 'gambar',
        file: /^https:/.test(src) ? new URL(src).pathname.split('/').pop() : '',
        duration, variants: variants ? +variants : 1,
        text: lines.slice(sp + 1, sp + 5).join(' ').slice(0, 220),
        thumb: (video && video.poster) || imgs[0]?.src || '',
      },
    };
  }

  // ---------- sidik jari thumbnail ----------
  const queue = []; let busy = 0;
  function hashNext() {
    while (busy < 3 && queue.length) {
      const id = queue.shift(), ad = ads.get(id);
      if (!ad) continue;
      busy++;
      chrome.runtime.sendMessage({ type: 'hash', url: ad.thumb }).then((r) => {
        ad.hash = r?.hash || ''; ad.hashError = r?.error || '';
      }, (e) => { ad.hash = ''; ad.hashError = String(e); }).finally(() => { busy--; changed(); hashNext(); });
    }
  }

  const cards = new Map();
  function scan() {
    const all = idNodes();
    const viewPageId = new URL(location.href).searchParams.get('view_all_page_id') || '';
    let dirty = false;
    for (const n of all) {
      const known = n.dataset.radar && ads.has(n.dataset.radar);
      if (known && cards.get(n.dataset.radar)?.isConnected) continue;
      const r = readCard(n, all, viewPageId);
      if (!r) continue;
      const old = ads.get(r.ad.id);
      if (!old && ads.size >= MAX) continue;
      ads.set(r.ad.id, { ...r.ad, hash: old?.hash, seen: Date.now() });
      cards.set(r.ad.id, r.card);
      n.dataset.radar = r.ad.id;
      if (old?.hash === undefined && r.ad.type === 'video' && /^https:/.test(r.ad.thumb)) queue.push(r.ad.id);
      dirty = true;
    }
    if (dirty) { changed(); hashNext(); }
  }
  let saveT;
  function changed() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      chrome.storage.local.set({ [KEY]: [...ads.values()].map(({ thumb, ...a }) => a) });
      render();
    }, 300);
  }

  // ---------- panel ----------
  const host = document.createElement('div');
  host.id = 'riset-radar';
  const root = host.attachShadow({ mode: 'open' });
  const CSS = `
    :host{all:initial}
    *{box-sizing:border-box;font-family:Inter,system-ui,sans-serif}
    .p{position:fixed;right:16px;bottom:16px;width:430px;max-width:calc(100vw - 32px);max-height:72vh;display:flex;flex-direction:column;background:#fff;color:#063b3f;border:1px solid #cfe2df;border-radius:12px;box-shadow:0 12px 40px rgba(6,59,63,.22);z-index:2147483000;font-size:13px;line-height:1.45}
    header{display:flex;align-items:center;gap:8px;padding:10px 12px;background:#063b3f;color:#fff;border-radius:11px 11px 0 0}
    .min header{border-radius:11px} header b{flex:1;font-size:14px}
    button{font-size:12px;border:1px solid #cfe2df;background:#fff;color:#063b3f;border-radius:6px;padding:4px 9px;cursor:pointer}
    button:focus-visible{outline:2px solid #0fa3a3;outline-offset:1px} button.on{background:#063b3f;color:#fff;border-color:#063b3f}
    .bar{display:flex;flex-wrap:wrap;gap:6px;padding:8px 12px;border-bottom:1px solid #e3eeec}
    .list{overflow:auto;padding:2px 12px 10px;min-height:60px}
    .r{padding:9px 0;border-bottom:1px solid #e3eeec} .t{display:flex;gap:6px;align-items:baseline;flex-wrap:wrap}
    .n{font-weight:600;overflow-wrap:anywhere} .m{color:#4f6e6e;font-size:12px;overflow-wrap:anywhere}
    .l{font-size:10.5px;font-weight:700;padding:1px 6px;border-radius:4px;letter-spacing:.03em}
    .BOOST{background:#ffb627}.MANDIRI{background:#0b7f7f;color:#fff}.SHOPEE{background:#e3f0ee}.LAIN{background:#eee}
    a{color:#0b7f7f} .min .bar,.min .list{display:none}`;
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const tanggal = (t) => (t == null ? 'tanggal tidak terbaca' : new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
  const adUrl = (id) => 'https://www.facebook.com/ads/library/?id=' + id;
  const hari = (a) => C.daysRunning(a.start, a.active ? null : a.end, Date.now());

  function pageCounts(groups) {
    const m = new Map();
    for (const g of groups) for (const a of g.ads) m.set(a.id, g.pages.length);
    return m;
  }
  function adRow(a, pages, why) {
    const d = hari(a);
    return el('div', { className: 'r' },
      el('div', { className: 't' }, el('span', { className: 'l ' + a.label, textContent: a.label }), el('span', { className: 'n', textContent: a.label === 'BOOST' ? a.slug : a.name || a.slug })),
      el('div', { className: 'm', textContent: [d == null ? 'lama tayang ?' : `${d} hari`, a.active ? 'aktif' : 'berhenti', 'mulai ' + tanggal(a.start), pages > 1 ? `video di ${pages} fanpage` : '', a.variants > 1 ? `${a.variants} variasi` : ''].filter(Boolean).join(' · ') }),
      why?.length ? el('div', { className: 'm', textContent: 'Alasan: ' + why.join(', ') }) : '',
      el('div', { textContent: a.text.slice(0, 110) }),
      el('a', { href: adUrl(a.id), target: '_blank', rel: 'noopener', textContent: 'Buka iklan' }));
  }
  function exportCsv(list, pages) {
    const rows = [['id', 'label', 'fanpage', 'slug_mitra', 'hari_tayang', 'mulai', 'aktif', 'jumlah_fanpage_video', 'variasi', 'durasi_dtk', 'link_produk', 'teks', 'link_iklan']];
    for (const a of list) rows.push([a.id, a.label, a.name, a.slug, hari(a), a.start == null ? '' : new Date(a.start).toISOString().slice(0, 10), a.active ? 'ya' : 'tidak', pages.get(a.id) || 1, a.variants, a.duration || '', a.target, a.text, adUrl(a.id)]);
    const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(C.csvCell).join(',')).join('\r\n')], { type: 'text/csv' }));
    el('a', { href: url, download: `riset-radar-${new Date().toISOString().slice(0, 10)}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  function render() {
    const everything = [...ads.values()];
    const groups = C.groupVideos(everything), pages = pageCounts(groups);
    const list = everything.filter((a) => label === 'SEMUA' || a.label === label);
    const count = (l) => everything.filter((a) => a.label === l).length;
    const keep = root.querySelector('.list')?.scrollTop || 0;
    const body = el('div', { className: 'list' });
    const kosong = (t) => body.append(el('p', { className: 'm', textContent: t }));
    if (!everything.length) kosong('Belum ada iklan terbaca. Cari kata kunci di Ad Library, lalu gulir seperti biasa.');
    else if (tab === 'video') {
      const g = groups.map((x) => ({ ...x, ads: x.ads.filter((a) => label === 'SEMUA' || a.label === label) })).filter((x) => x.pages.length >= 2 && x.ads.length);
      if (!g.length) kosong('Belum ada video yang dipakai 2 fanpage atau lebih. Muat lebih banyak iklan.');
      for (const x of g.slice(0, 100)) {
        const a = x.ads[0];
        body.append(el('div', { className: 'r' },
          el('div', { className: 'n', textContent: `${x.pages.length} fanpage · ${x.ads.length} iklan` + (x.pages.length >= 3 ? ' · banyak dipakai' : '') }),
          el('div', { className: 'm', textContent: 'Pertama tayang ' + tanggal(x.firstStart) + ' · ' + x.pages.slice(0, 8).join(', ') }),
          el('div', { textContent: a.text.slice(0, 110) }),
          el('a', { href: adUrl(a.id), target: '_blank', rel: 'noopener', textContent: 'Buka contoh iklan' })));
      }
    } else if (tab === 'lama') {
      for (const a of list.filter((a) => a.active).sort((a, b) => (hari(b) ?? -1) - (hari(a) ?? -1)).slice(0, 150)) body.append(adRow(a, pages.get(a.id) || 1));
    } else {
      const s = list.map((a) => ({ a, ...C.score(a, pages.get(a.id) || 1, Date.now()) })).filter((x) => x.pts >= 2).sort((x, y) => y.pts - x.pts || (hari(y.a) ?? 0) - (hari(x.a) ?? 0));
      if (!s.length) kosong('Belum ada kandidat. Syaratnya aktif 14 hari atau lebih, atau videonya dipakai 3 fanpage atau lebih.');
      for (const x of s.slice(0, 50)) body.append(adRow(x.a, pages.get(x.a.id) || 1, x.why));
    }
    const btn = (text, on, fn) => el('button', { type: 'button', textContent: text, className: on ? 'on' : '', onclick: () => { fn(); render(); } });
    const panel = el('div', { className: 'p' + (open ? '' : ' min') },
      el('header', {}, el('b', { textContent: `Riset Radar · ${everything.length} iklan` }), btn(open ? 'Kecilkan' : 'Buka', false, () => { open = !open; })),
      el('div', { className: 'bar' }, btn('Kandidat', tab === 'kandidat', () => { tab = 'kandidat'; }), btn('Video sama', tab === 'video', () => { tab = 'video'; }), btn('Paling lama', tab === 'lama', () => { tab = 'lama'; })),
      el('div', { className: 'bar' },
        btn('Semua', label === 'SEMUA', () => { label = 'SEMUA'; }),
        btn(`Boost ${count('BOOST')}`, label === 'BOOST', () => { label = 'BOOST'; }),
        btn(`Mandiri ${count('MANDIRI')}`, label === 'MANDIRI', () => { label = 'MANDIRI'; }),
        btn(`Shopee ${count('SHOPEE')}`, label === 'SHOPEE', () => { label = 'SHOPEE'; }),
        el('button', { type: 'button', textContent: 'Unduh CSV', onclick: () => exportCsv(list, pages) }),
        btn('Kosongkan', false, () => { ads.clear(); cards.clear(); document.querySelectorAll('[data-radar]').forEach((n) => delete n.dataset.radar); chrome.storage.local.remove(KEY); })),
      body);
    root.replaceChildren(el('style', { textContent: CSS }), panel);
    body.scrollTop = keep;
  }

  chrome.storage.local.get(KEY).then((d) => {
    for (const a of d[KEY] || []) ads.set(a.id, a);
    document.documentElement.append(host);
    render(); scan();
    let t; // baca kartu baru setelah pengguna menggulir
    new MutationObserver(() => { clearTimeout(t); t = setTimeout(scan, 600); }).observe(document.body, { childList: true, subtree: true });
  });
})();
