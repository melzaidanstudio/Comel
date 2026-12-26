(() => {
  const app = document.getElementById('app');
  const h = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k in e ? (e[k] = v) : e.setAttribute(k, v); e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false)); return e; };
  let timer; const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };

  async function api(path, body, method) {
    let r; try { r = await fetch('/api/' + path, { method: method || (body ? 'POST' : 'GET'), headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); } catch { throw new Error('Server tidak bisa dihubungi. Periksa koneksi internet.'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.error || 'Permintaan gagal.'); e.code = r.status; throw e; }
    return d;
  }
  const waktu = (t) => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const tanggal = (t) => (t == null ? 'tanggal tidak terbaca' : new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }));
  const adUrl = (id) => 'https://www.facebook.com/ads/library/?id=' + id;
  const STATUS = { antre: 'Antre', berjalan: 'Berjalan', selesai: 'Selesai', diblokir: 'Ditolak Facebook', gagal: 'Gagal', dibatalkan: 'Dibatalkan' };
  const tag = (s) => h('span', { className: 'tag ' + s, textContent: STATUS[s] || s });

  function form(kids, button, run) {
    const err = h('p', { className: 'error', role: 'alert', hidden: true }), b = h('button', { className: 'btn main', textContent: button });
    return h('form', { className: 'stack', onsubmit: async (e) => { e.preventDefault(); b.disabled = true; err.hidden = true; try { await run(); } catch (x) { err.textContent = x.message; err.hidden = false; } b.disabled = false; } }, kids, err, h('div', {}, b));
  }

  // ---------- masuk / daftar ----------
  let info;
  async function auth(baru = false) {
    clearTimeout(timer);
    info ??= await api('info').catch(() => null);
    const signup = info?.signup;
    const email = h('input', { id: 'email', type: 'email', autocomplete: 'email', required: true });
    const pw = h('input', { id: 'sandi', type: 'password', autocomplete: baru ? 'new-password' : 'current-password', required: true, minLength: baru ? 10 : 1 });
    app.replaceChildren(h('div', { className: 'auth stack' },
      h('div', { className: 'row' }, h('img', { src: '/icon.svg', alt: '', width: 44, height: 44 }), h('h1', { textContent: 'Riset Radar' })),
      h('p', { className: 'muted', textContent: 'Cari tahu iklan affiliate Shopee mana yang bertahan lama, di-boost Shopee, dan videonya dipakai banyak fanpage.' }),
      h('div', { className: 'card' }, form([h('h2', { textContent: baru ? 'Buat akun' : 'Masuk' }), h('label', {}, 'Email', email), h('label', {}, 'Sandi', pw, baru && h('span', { className: 'muted small', textContent: 'Minimal 10 karakter' }))],
        baru ? 'Buat akun' : 'Masuk', async () => { await api(baru ? 'daftar' : 'masuk', { email: email.value, password: pw.value }); await route(); })),
      signup && h('p', {}, baru ? 'Sudah punya akun? ' : 'Belum punya akun? ', h('button', { className: 'btn link', type: 'button', textContent: baru ? 'Masuk' : 'Buat akun', onclick: () => auth(!baru) }))));
  }
  const shell = (me, ...kids) => app.replaceChildren(
    h('header', { className: 'top' }, h('div', {}, h('a', { href: '/' }, h('img', { src: '/icon.svg', alt: '' }), 'Riset Radar'), h('span', { className: 'small', textContent: `${me.email} · Paket ${me.paket.nama}` }),
      h('button', { className: 'btn', textContent: 'Keluar', onclick: async () => { await api('keluar', {}); history.replaceState(null, '', '/'); auth(); } }))), h('main', {}, kids));

  // ---------- beranda ----------
  async function home() {
    const me = await api('saya');
    const kw = h('input', { id: 'kata', required: true, minLength: 2, maxLength: 80, placeholder: 'contoh: tisu, dress, rak dapur' });
    const scope = h('select', { id: 'sumber' }, h('option', { value: 'semua', textContent: 'Semua pengiklan (boost dan mandiri)' }), h('option', { value: 'shopee', textContent: 'Halaman Shopee saja (cari boost)' }));
    const max = h('select', { id: 'jumlah' }, [30, 60, 100, 200].filter((n) => n <= me.paket.maxAds).map((n) => h('option', { value: n, textContent: n + ' iklan', selected: n === 60 })));
    const kw2 = h('input', { id: 'nama-impor', required: true, minLength: 2, maxLength: 80 }), csv = h('input', { id: 'csv', type: 'file', accept: '.csv,text/csv', required: true });
    const list = h('ul', { className: 'list' });
    shell(me,
      me.diblokirSampai && h('p', { className: 'box', textContent: `Facebook sedang menolak browser server. Sesi baru dibuka lagi pukul ${waktu(me.diblokirSampai)}. Sementara itu, pakai ekstensi lalu impor CSV.` }),
      h('div', { className: 'two' },
        h('section', { className: 'card stack' }, h('div', {}, h('h2', { textContent: 'Riset baru' }), h('p', { className: 'muted small', textContent: `Browser di server membuka Ad Library Indonesia. Hari ini terpakai ${me.terpakai} dari ${me.paket.perHari} sesi.` })),
          form([h('label', {}, 'Kata kunci produk', kw), h('label', {}, 'Cari di', scope), h('label', {}, 'Jumlah iklan', max)], 'Mulai riset', async () => { const r = await api('riset', { keyword: kw.value, scope: scope.value, maxAds: max.value }); go('/riset/' + r.id); })),
        h('section', { className: 'card stack' }, h('div', {}, h('h2', { textContent: 'Impor dari ekstensi' }), h('p', { className: 'muted small', textContent: 'CSV dari ekstensi Chrome Riset Radar. Tidak mengurangi kuota sesi.' })),
          form([h('label', {}, 'Nama riset', kw2), h('label', {}, 'File CSV', csv)], 'Impor CSV', async () => { if (csv.files[0].size > 2.5e6) throw new Error('File terlalu besar (maksimal 2,5 MB).'); const r = await api('riset/impor', { keyword: kw2.value, csv: await csv.files[0].text() }); go('/riset/' + r.id); }))),
      h('section', { className: 'card stack' }, h('h2', { textContent: 'Riwayat riset' }), list));
    const fill = async () => {
      const rows = await api('riset');
      list.replaceChildren(...(rows.length ? rows.map((r) => h('li', {}, h('a', { className: 'sess', href: '/riset/' + r.id }, h('b', { textContent: r.keyword }), tag(r.status), h('span', { className: 'muted small', textContent: `${r.found} iklan · ${r.source === 'impor' ? 'impor' : 'browser'} · ${waktu(r.created_at)}` })))) : [h('li', { className: 'muted', textContent: 'Belum ada riset. Mulai dengan satu kata kunci produk.' })]));
      if (location.pathname === '/' && rows.some((r) => ['antre', 'berjalan'].includes(r.status))) later(() => fill().catch(() => {}), 5000);
    };
    await fill();
  }

  // ---------- satu sesi ----------
  function row(a) {
    const meta = [a.days == null ? 'lama tayang tidak terbaca' : `${a.days} hari`, a.active ? 'aktif' : 'berhenti', 'mulai ' + tanggal(a.start), a.pages > 1 && `video di ${a.pages} fanpage`, a.variants > 1 && `${a.variants} variasi`].filter(Boolean).join(' · ');
    return h('li', { className: 'ad' }, h('div', { className: 'row' }, h('span', { className: 'tag ' + a.label, textContent: a.label }), h('span', { className: 'name', textContent: a.label === 'BOOST' ? (a.caption ? `${a.caption} (${a.slug})` : a.slug) : a.name || a.slug })),
      h('p', { className: 'small muted', textContent: meta }), a.why.length > 0 && h('p', { className: 'small', textContent: 'Alasan: ' + a.why.join(', ') }), h('p', { textContent: a.text }),
      h('a', { href: adUrl(a.id), target: '_blank', rel: 'noopener noreferrer', textContent: 'Buka iklan di Ad Library' }));
  }
  async function detail(id) {
    const me = await api('saya');
    let tab = 'kandidat', label = 'SEMUA';
    const box = h('div', { className: 'stack' });
    shell(me, h('a', { href: '/', textContent: '← Semua riset' }), box);
    const act = (text, fn) => h('button', { className: 'btn', textContent: text, onclick: async (e) => { e.target.disabled = true; try { if ((await fn()) === false) e.target.disabled = false; } catch (x) { alert(x.message); e.target.disabled = false; } } });
    const load = async () => {
      const { riset: r, hasil } = await api('riset/' + id);
      if (location.pathname !== '/riset/' + id) return;
      const live = ['antre', 'berjalan'].includes(r.status);
      const head = h('div', { className: 'stack' }, h('div', { className: 'row' }, h('h1', { textContent: r.keyword }), tag(r.status)),
        h('p', { className: 'muted', textContent: r.status === 'antre' ? `Menunggu giliran, nomor ${r.posisi} di antrean.` : r.status === 'berjalan' ? `Browser sedang bekerja: ${r.found} dari ${r.max_ads} iklan terbaca.` : [`${r.found} iklan terbaca`, r.note].filter(Boolean).join(' · ') }),
        h('div', { className: 'row' }, live && act('Batalkan', async () => { await api(`riset/${id}/batal`, {}); await load(); }), hasil && h('a', { className: 'btn', href: `/api/riset/${id}/unduh.csv`, textContent: 'Unduh CSV' }),
          !live && act('Hapus riset', async () => { if (!confirm('Hapus riset ini beserta hasilnya?')) return false; await api('riset/' + id, undefined, 'DELETE'); go('/'); })));
      const shot = r.has_shot && h('section', { className: 'card stack' }, h('h2', { textContent: live ? 'Layar browser saat ini' : 'Layar terakhir browser' }), h('img', { className: 'shot', width: 1366, height: 900, alt: 'Tangkapan layar browser server', src: `/api/riset/${id}/layar.jpg?t=${Date.now()}` }));
      const out = h('div', { className: 'stack' });
      const draw = () => {
        const by = (a) => label === 'SEMUA' || a.label === label, rows = hasil.rows.filter(by), map = new Map(hasil.rows.map((a) => [a.id, a]));
        const pick = (on, text, fn) => h('button', { className: 'btn' + (on ? ' on' : ''), 'aria-pressed': String(on), textContent: text, onclick: () => { fn(); draw(); } });
        let items, kosong;
        if (tab === 'kandidat') { items = rows.filter((a) => a.pts >= 2 && (a.affiliate || label !== 'SEMUA')).sort((a, b) => b.pts - a.pts || b.days - a.days).slice(0, 50).map(row); kosong = 'Belum ada kandidat. Syaratnya aktif 14 hari atau lebih, atau videonya dipakai 3 fanpage atau lebih.'; }
        else if (tab === 'video') {
          items = hasil.videos.map((v) => ({ ...v, a: v.ids.map((i) => map.get(i)).filter(by) })).filter((v) => v.a.length).map((v) => h('li', { className: 'ad' }, h('span', { className: 'name', textContent: `${v.pages.length} fanpage memakai video ini` }), h('p', { className: 'small muted', textContent: `Pertama tayang ${tanggal(v.firstStart)} · ${v.pages.slice(0, 10).join(', ')}` }), h('p', { textContent: v.a[0].text }), h('a', { href: adUrl(v.a[0].id), target: '_blank', rel: 'noopener noreferrer', textContent: 'Buka contoh iklan' })));
          kosong = 'Belum ada video yang dipakai 2 fanpage atau lebih di hasil ini.';
        } else { items = rows.filter((a) => a.active).sort((a, b) => (b.days ?? -1) - (a.days ?? -1)).slice(0, 200).map(row); kosong = 'Tidak ada iklan aktif untuk saringan ini.'; }
        out.replaceChildren(h('div', { className: 'row' }, pick(tab === 'kandidat', 'Kandidat winning', () => { tab = 'kandidat'; }), pick(tab === 'video', 'Video sama', () => { tab = 'video'; }), pick(tab === 'lama', 'Paling lama tayang', () => { tab = 'lama'; })),
          h('div', { className: 'row' }, pick(label === 'SEMUA', `Semua ${hasil.rows.length}`, () => { label = 'SEMUA'; }), [['BOOST', 'Boost'], ['MANDIRI', 'Mandiri'], ['TOKO', 'Toko/brand'], ['SHOPEE', 'Iklan Shopee'], ['LAIN', 'Lainnya']].map(([k, t]) => pick(label === k, `${t} ${hasil.count[k]}`, () => { label = k; }))),
          h('ul', { className: 'list card' }, items.length ? items : h('li', { className: 'muted', textContent: kosong })),
          h('p', { className: 'small muted', textContent: 'Boost: Shopee mengiklankan konten fanpage. Mandiri: fanpage beriklan sendiri dengan link affiliate. Kandidat hanya memuat keduanya. Jumlah fanpage hanya dihitung dari iklan di riset ini. Lama tayang adalah petunjuk, bukan bukti penjualan.' }));
      };
      if (hasil) draw();
      box.replaceChildren(...[head, r.status === 'diblokir' && h('p', { className: 'box', textContent: 'Sesi ini tidak mengurangi kuota. Alternatifnya: jalankan ekstensi Riset Radar di Chrome Anda, unduh CSV, lalu impor di beranda.' }), hasil && out, shot].filter(Boolean));
      if (live) later(() => load().catch(fail), 3000);
    };
    await load();
  }

  const fail = (e) => { if (e.code === 401) return auth(); app.replaceChildren(h('div', { className: 'pad stack' }, h('p', { className: 'error', textContent: e.message }), h('p', {}, h('a', { href: '/', textContent: 'Kembali ke beranda' })))); };
  const route = () => { clearTimeout(timer); const m = location.pathname.match(/^\/riset\/([\w-]+)$/); return (m ? detail(m[1]) : home()).catch(fail); };
  const go = (p) => { history.pushState(null, '', p); route(); };
  addEventListener('popstate', route);
  addEventListener('click', (e) => { const a = e.target.closest?.('a'); if (a && a.origin === location.origin && !a.pathname.startsWith('/api/') && !a.target && !e.ctrlKey && !e.metaKey) { e.preventDefault(); go(a.pathname); } });
  route();
})();
