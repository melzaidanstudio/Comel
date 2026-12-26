// Pembaca kartu Ad Library dari DOM. Dipakai content.js (ekstensi) dan worker Playwright (saas/).
(function (root) {
  const C = root.RadarCore;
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
    // isi iklan berhenti di pemutar video atau blok link (NAMA.DOMAIN)
    const DOMAIN = /^[A-Z0-9-]+(\.[A-Z0-9-]+)+$/, TROUBLE = /trouble playing this video|kesulitan memutar video/i;
    const rest = lines.slice(sp + 1);
    const cut = rest.findIndex((l) => DOMAIN.test(l) || TROUBLE.test(l) || /^\d+:\d{2}\s*\/\s*\d+:\d{2}$/.test(l));
    const dom = rest.findIndex((l) => DOMAIN.test(l));
    const caption = dom >= 0 && !/^(Shop now|Learn more|Beli sekarang|Belanja sekarang|Pelajari selengkapnya)$/i.test(rest[dom + 1] || '') ? rest[dom + 1] || '' : '';
    const src = video ? (video.currentSrc || video.src || video.querySelector('source')?.src || '') : '';
    const head = lines.slice(0, sp).join('\n');
    return {
      node, card,
      ad: {
        id, name, slug, target: (/\/an_redir\b/.test(target) ? target : target.split('?')[0]).slice(0, 400), caption: caption.slice(0, 120),
        label: C.classify({ name, slug, linkHost: C.hostOf(target), viewPageId }),
        start: dates[0] ?? null, end: dates[1] ?? null,
        active: !/\b(Inactive|Tidak aktif|Nonaktif)\b/i.test(head),
        type: video || rest.some((l) => TROUBLE.test(l)) ? 'video' : 'gambar',
        file: /^https:/.test(src) ? new URL(src).pathname.split('/').pop() : '',
        duration, variants: variants ? +variants : 1,
        text: (cut < 0 ? rest.slice(0, 6) : rest.slice(0, cut)).join(' ').slice(0, 220),
        thumb: (video && video.poster) || (video ? '' : imgs[0]?.src) || '',
      },
    };
  }

  /** Semua kartu yang sudah selesai dimuat di halaman ini. */
  function readAll(viewPageId) {
    const all = idNodes();
    return all.map((n) => readCard(n, all, viewPageId)).filter(Boolean);
  }
  root.RadarReader = { idNodes, readCard, readAll };
})(globalThis);
