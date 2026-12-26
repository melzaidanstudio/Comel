// Semua percakapan dengan server lewat berkas ini.
export async function api(path, body, method) {
  let r;
  try {
    r = await fetch('/api/' + path, { method: method || (body ? 'POST' : 'GET'), headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  } catch { throw Object.assign(new Error('Server tidak bisa dihubungi. Periksa koneksi internet Anda.'), { putus: true }); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'Permintaan gagal. Coba lagi.'), { kode: r.status });
  return data;
}
export const alamat = {
  sampul: (riset, iklan) => `/api/riset/${riset}/sampul/${iklan}`,
  layar: (riset, versi) => `/api/riset/${riset}/layar.jpg?v=${versi}`,
  csv: (riset) => `/api/riset/${riset}/unduh.csv`,
  ekstensi: '/ekstensi/riset-radar.zip',
};
