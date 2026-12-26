// Logika murni Riset Radar (tanpa DOM), dipakai content.js dan test/core.test.cjs.
(function (root) {
  const SHOPEE_PAGE_ID = '1542166686041969';
  const SHOPEE_SLUG = 'shopeeid';
  const DAY = 86400000;
  // Awalan bulan bahasa Inggris dan Indonesia
  const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6, agu: 7, ags: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11 };

  function toDate(day, mon, year) {
    const m = MONTHS[mon.slice(0, 3).toLowerCase()];
    if (m === undefined || day < 1 || day > 31) return null;
    return Date.UTC(+year, m, +day);
  }
  /** Semua tanggal di sebuah teks: "Oct 23, 2026" atau "23 Okt 2026". */
  function parseDates(text) {
    const out = [];
    const re = /\b([A-Za-z]{3,9})\.? (\d{1,2}), (\d{4})\b|\b(\d{1,2}) ([A-Za-z]{3,9})\.? (\d{4})\b/g;
    for (const m of String(text).matchAll(re)) {
      const t = m[1] ? toDate(+m[2], m[1], m[3]) : toDate(+m[4], m[5], m[6]);
      if (t !== null) out.push(t);
    }
    return out;
  }
  /** Hari tayang. Iklan nonaktif dihitung sampai tanggal berhentinya. */
  function daysRunning(start, end, now) {
    if (start == null) return null;
    return Math.max(0, Math.floor(((end ?? now) - start) / DAY));
  }

  /** Link pendek yang dibuat lewat program affiliate Shopee. */
  function affiliateHost(host) {
    return /^(s\.shopee\.co\.id|id\.shp\.ee|shope\.ee)$/i.test(host || '');
  }
  function shopeeHost(host) {
    return /^(s\.shopee\.co\.id|shopee\.co\.id|id\.shp\.ee|shope\.ee)$/i.test(host || '');
  }
  /** Buka bungkus l.facebook.com/l.php?u=... */
  function unwrap(href) {
    try {
      const u = new URL(href);
      if (/^lm?\.facebook\.com$/.test(u.hostname)) return u.searchParams.get('u') || '';
      return u.href;
    } catch { return ''; }
  }
  function hostOf(href) { try { return new URL(href).hostname; } catch { return ''; } }
  /** Slug atau id fanpage dari link kepala kartu. */
  function pageSlug(href) {
    try {
      const u = new URL(href);
      if (!/(^|\.)facebook\.com$/.test(u.hostname) || /^lm?\./.test(u.hostname)) return '';
      if (u.pathname.startsWith('/ads/')) return '';
      if (u.pathname.includes('profile.php')) return u.searchParams.get('id') || '';
      return u.pathname.split('/').filter(Boolean).pop() || '';
    } catch { return ''; }
  }

  /**
   * BOOST   : pengiklan Shopee, kepala kartu mengarah ke fanpage lain
   * SHOPEE  : iklan Shopee sendiri
   * MANDIRI : dipasang fanpage itu sendiri dengan link affiliate (s.shopee.co.id)
   * TOKO    : dipasang sendiri, link langsung ke shopee.co.id (biasanya toko atau brand)
   * LAIN    : bukan iklan Shopee
   */
  function classify({ name, slug, linkHost, viewPageId }) {
    const s = String(slug || '').toLowerCase();
    const ownSlug = s === SHOPEE_SLUG || s === SHOPEE_PAGE_ID;
    const byShopee = ownSlug || viewPageId === SHOPEE_PAGE_ID || /^shopee( indonesia)?$/i.test(String(name || '').trim());
    if (byShopee) return s && !ownSlug ? 'BOOST' : 'SHOPEE';
    return affiliateHost(linkHost) ? 'MANDIRI' : shopeeHost(linkHost) ? 'TOKO' : 'LAIN';
  }
  const isAffiliate = (ad) => ad.label === 'BOOST' || ad.label === 'MANDIRI';

  function hamming(a, b) {
    if (!a || !b || a.length !== b.length) return 64;
    let n = 0;
    for (let i = 0; i < a.length; i++) {
      let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
      while (x) { n += x & 1; x >>= 1; }
    }
    return n;
  }
  const MAX_DISTANCE = 5;
  function sameVideo(a, b) {
    if (a.type !== 'video' || b.type !== 'video') return false;
    if (a.file && a.file === b.file) return true;
    if (a.duration && b.duration && Math.abs(a.duration - b.duration) > 1) return false;
    return hamming(a.hash, b.hash) <= MAX_DISTANCE;
  }
  /** Kelompokkan iklan yang memakai video sama; hitung fanpage berbeda. */
  function groupVideos(ads) {
    const vids = ads.filter((a) => a.type === 'video' && (a.hash || a.file));
    const parent = vids.map((_, i) => i);
    const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
    for (let i = 0; i < vids.length; i++) for (let j = i + 1; j < vids.length; j++) if (sameVideo(vids[i], vids[j])) parent[find(j)] = find(i);
    const map = new Map();
    vids.forEach((a, i) => { const r = find(i); if (!map.has(r)) map.set(r, []); map.get(r).push(a); });
    return [...map.values()].map((list) => {
      const pages = [...new Set(list.map((a) => a.slug || a.name).filter(Boolean))];
      const starts = list.map((a) => a.start).filter((x) => x != null);
      return { ads: list, pages, firstStart: starts.length ? Math.min(...starts) : null };
    }).sort((a, b) => b.pages.length - a.pages.length || b.ads.length - a.ads.length);
  }

  /** Skor terbuka: setiap poin punya alasan yang ditampilkan. */
  function score(ad, pageCount, now) {
    const why = []; let pts = 0;
    const d = daysRunning(ad.start, ad.active ? null : ad.end, now);
    if (ad.active && d >= 30) { pts += 3; why.push(`aktif ${d} hari`); }
    else if (ad.active && d >= 14) { pts += 2; why.push(`aktif ${d} hari`); }
    if (pageCount >= 5) { pts += 3; why.push(`video di ${pageCount} fanpage`); }
    else if (pageCount >= 3) { pts += 2; why.push(`video di ${pageCount} fanpage`); }
    if (ad.variants >= 3) { pts += 1; why.push(`${ad.variants} variasi`); }
    if (ad.label === 'BOOST') { pts += 1; why.push('di-boost Shopee'); }
    return { pts, why };
  }

  function csvCell(v) {
    let s = v == null ? '' : String(v).replace(/\s+/g, ' ').trim();
    if (/^[=+\-@]/.test(s)) s = "'" + s; // cegah rumus spreadsheet dari teks iklan
    return '"' + s.replace(/"/g, '""') + '"';
  }

  const api = { SHOPEE_PAGE_ID, parseDates, daysRunning, affiliateHost, shopeeHost, isAffiliate, unwrap, hostOf, pageSlug, classify, hamming, sameVideo, groupVideos, score, csvCell };
  root.RadarCore = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
