/**
 * Port TypeScript dari threads-human (humanize.py) di github.com/melzaidanstudio/threads-skill
 * (MIT, © 2026 bangdirtop). Leksikon & pola: ./slop.json, disalin apa adanya dari skill itu.
 *
 * - bersihkan(): hapus karakter tak terlihat, em/en dash (dilarang total), luruskan tipografi,
 *   ganti kata klise AI; URL tidak disentuh.
 * - tandaiStruktur(): pola struktur khas AI yang perlu ditulis ulang (tidak diubah otomatis).
 */
import slop from './slop.json';

type Slop = {
  ganti: Record<string, string>;
  tak_terlihat: string[];
  spasi_aneh: string[];
  tipografi: Record<string, string>;
  struktur: { nama: string; regex: string; saran: string }[];
};
const S = slop as unknown as Slop;

const URL_RE = /https?:\/\/\S+|www\.\S+/g;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function cocokkanKapital(asli: string, ganti: string) {
  if (!ganti) return ganti;
  if (asli.length > 1 && asli === asli.toUpperCase() && asli !== asli.toLowerCase()) return ganti.toUpperCase();
  if (asli[0] !== asli[0].toLowerCase()) return ganti[0].toUpperCase() + ganti.slice(1);
  return ganti;
}

function rapikan(t: string) {
  return t
    .replace(/[ \t]+/g, ' ')
    .replace(/ +([,.!?;:])/g, '$1')
    .replace(/,\s*,/g, ',')
    .replace(/,\s*([.!?])/g, '$1')
    .replace(/([.!?])\s*,/g, '$1')
    .replace(/^[ ,]+/gm, '')
    .replace(/[ ]+$/gm, '')
    // huruf kapital di awal kalimat setelah frasa dihapus
    .replace(/(^|[.!?]\s+|\n)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
}

/** Pola kata klise, dibuat sekali (frasa terpanjang dulu). */
const LEKSIKON = Object.keys(S.ganti)
  .sort((a, b) => b.length - a.length)
  .map((frasa) => ({ frasa, ganti: S.ganti[frasa], re: new RegExp(`(?<![\\w-])${escapeRe(frasa)}(?![\\w-])`, 'gi') }));

/** Bersihkan jejak mesin dari teks. Return teks bersih + daftar perubahan. */
export function bersihkan(input: string): { text: string; changes: string[] } {
  let t = String(input ?? '');
  const changes: string[] = [];

  // 1. karakter tak terlihat & spasi aneh
  let n = 0;
  for (const c of S.tak_terlihat) { const k = t.split(c).length - 1; if (k) { n += k; t = t.split(c).join(''); } }
  t = t.replace(/[\u2000-\u200f\u2028-\u202f\u205f-\u206f\ufff0-\uffff]/g, (c) => {
    if (S.spasi_aneh.includes(c)) return c;
    n++; return '';
  });
  if (n) changes.push(`${n} karakter tak terlihat dihapus`);
  n = 0;
  for (const c of S.spasi_aneh) { const k = t.split(c).length - 1; if (k) { n += k; t = t.split(c).join(' '); } }
  if (n) changes.push(`${n} spasi aneh dijadikan spasi biasa`);

  // 2. em dash dan en dash: larangan total
  n = (t.match(/[\u2014\u2013\u2015]/g) || []).length;
  if (n) {
    t = t.replace(/(\d)\s*[\u2013\u2014]\s*(\d)/g, '$1-$2')
      .replace(/\s*[\u2014\u2013\u2015]\s*/g, ', ')
      .replace(/(?<=\w)\s+--\s+(?=\w)/g, ', ');
    changes.push(`${n} em/en dash diganti (larangan total)`);
  }

  // 3. tipografi
  n = 0;
  for (const [k, v] of Object.entries(S.tipografi)) { const c = t.split(k).length - 1; if (c) { n += c; t = t.split(k).join(v); } }
  if (n) changes.push(`${n} tanda tipografi diluruskan`);

  // 4. leksikon, URL dilindungi
  const simpan: string[] = [];
  t = t.replace(URL_RE, (m) => { simpan.push(m); return `\u0000${simpan.length - 1}\u0000`; });
  for (const { frasa, ganti, re } of LEKSIKON) {
    let hit = 0;
    t = t.replace(re, (m) => { hit++; return cocokkanKapital(m, ganti); });
    if (hit) changes.push(ganti ? `"${frasa}" -> "${ganti}" (${hit}x)` : `"${frasa}" dihapus (${hit}x)`);
  }
  t = t.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => simpan[Number(i)] ?? '');

  return { text: rapikan(t).trim(), changes };
}

/** Pola struktur dari slop.json; flag inline Python (`(?m)`, `(?i)`) dipindah ke flag JS. */
const STRUKTUR = S.struktur.map((s) => {
  let src = s.regex; let flags = 'g';
  const m = /^\(\?([a-z]+)\)/.exec(src);
  if (m) { flags += m[1]; src = src.slice(m[0].length); }
  return { ...s, re: new RegExp(src, flags) };
});

/** Pola struktur khas AI yang ditemukan (nama, jumlah, saran). */
export function tandaiStruktur(text: string): { nama: string; jumlah: number; saran: string }[] {
  const out: { nama: string; jumlah: number; saran: string }[] = [];
  for (const s of STRUKTUR) {
    const jumlah = (text.match(s.re) || []).length;
    if (s.nama === 'tiga serangkai' && jumlah < 2) continue;
    if (jumlah) out.push({ nama: s.nama, jumlah, saran: s.saran });
  }
  const tagar = text.match(/(?<!\w)#\w+/g) || [];
  if (tagar.length > 1) out.push({ nama: 'tag topik lebih dari satu', jumlah: tagar.length, saran: 'Threads memakai satu tag topik per postingan. Sisakan satu.' });
  const satuKata = text.split(/\r?\n/).filter((b) => /^\s*\w+[.!]\s*$/.test(b));
  if (satuKata.length >= 2) out.push({ nama: 'baris satu kata untuk drama', jumlah: satuKata.length, saran: 'Gabungkan ke kalimat di dekatnya.' });
  return out;
}
