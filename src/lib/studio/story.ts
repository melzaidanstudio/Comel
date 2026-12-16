/**
 * Kerangka cerita postingan: utas HEIA (Hook+Empati, Isi, Aksi, CTA komentar Call to Value) dari skill `ogut`
 * (prinsip buku The Art of Story Telling) + rumus hook threads-hook + aturan threads-post/threads-human.
 */
import type { Provider } from '../db/schema';
import { bersihkan } from '../threads-skill/humanize';
import { askJson } from './ai';
import { RUMUS_TEXT } from './hooks';
import { lintPost, type LintResult } from './lint';

export const MAX_BAGIAN = 6;

export const STORY_RULES = `KERANGKA WAJIB: utas Threads HEIA yang bercerita sambil mengedukasi (skill ogut, prinsip The Art of Story Telling).
Tulis 3 sampai 5 bagian. Tiap bagian maksimal 500 karakter (idealnya 200-420), urutan tidak boleh dibalik:
1. Bagian 1 = HOOK + EMPATI. Kalimat pertama memakai rumus hook yang diminta lewat salah satu pintu masuk: (a) kasih lihat hasilnya duluan, (b) buka pertanyaan atau gap yang sering disalahpahami, (c) tabrak ekspektasi. Masuk langsung ke momen paling tegang (in medias res): tanpa sapaan, tanpa kronologi "jadi ceritanya kemarin". Lalu 2-3 kalimat empati: situasi spesifik yang dialami pembaca sampai mereka merasa "ini gue banget". Bagian 1 membuka loop yang belum dijawab.
2. Bagian 2 = ISI. Ada tokoh dan konflik yang jelas, lalu kupas pelajarannya lapis demi lapis (teknik onion): apa yang terjadi, kenapa, dan penjelasan sederhana yang mengedukasi. Wajib 1 detail spesifik (jam, benda, tempat, situasi) dan show don't tell: tunjukkan emosi lewat tindakan atau sensasi, bukan kata sifat.
3. Bagian 3 (dan 4 bila perlu) = AKSI. Langkah praktis yang bisa dicoba pembaca hari ini: apa, kapan, berapa lama. Boleh bernomor 1. 2. 3. Akhiri tiap bagian dengan dorongan halus ke bagian berikutnya, tanpa kalimat kosong seperti "tunggu sampai akhir".
4. Bagian terakhir = CTA KOMENTAR CALL TO VALUE: ajak berkomentar dengan alasan "biar apa", berbasis GAIN (manfaat yang didapat) atau PAIN (masalah yang dihindari). Dilarang CTA pasif seperti "komen di bawah ya".
Sebelum menulis, petakan Story Spine 5 kalimat: Dulu ada..., Setiap hari..., Suatu hari... (bahan hook), Gara-gara itu..., Sampai akhirnya.... Payoff wajib sepadan dengan janji hook (bukan clickbait).
GAYA: seperti ngobrol dengan teman, bukan ceramah. Kalimat pendek dengan panjang bervariasi, paragraf 1-3 baris dipisah baris kosong, boleh kalimat satu kata. Nada mengikuti tipe (tegang untuk cerita, ringan untuk opini).
ETIKA (wajib): jangan mengarang kejadian, angka, hasil, atau testimoni. Angka, pengalaman pribadi, dan cerita hanya boleh dari persona, memori, atau data audit yang diberikan. Kalau datanya tidak ada, bercerita dari situasi yang umum dialami pembaca ("kamu", "banyak orang") tanpa angka dan tanpa mengaku pengalaman yang tidak ada di persona. Topik kesehatan, keuangan, hukum: fakta harus akurat, tanpa janji sembuh atau untung.
PROMOSI: ajakan ke bio/link/produk dari persona hanya boleh satu kali, di akhir bagian terakhir setelah CTA komentar. Jangan pernah di bagian lain.
LARANGAN: em dash dan en dash, markdown (**tebal**), hashtag di teks (topic tag diisi terpisah), emoji berlebihan, kata klise AI ("di era digital", "mari kita bahas", "yuk simak", "kunci sukses", "krusial", "faktanya", "bukan sekadar X tapi Y", "ini bukan tentang X, ini tentang Y"), rentetan pertanyaan retoris, penutup moral yang menggurui.`;

const STORY_JSON = `JSON: {"spine":["Dulu ada ...","Setiap hari ...","Suatu hari ...","Gara-gara itu ...","Sampai akhirnya ..."],"pintu":"hasil|gap|tabrak","rumus":"#n Nama","utas":["bagian 1 (hook + empati)","bagian 2 (isi)","bagian 3 (aksi)","bagian terakhir (CTA komentar)"],"topik":"satu topic tag tanpa #, boleh kosong"}`;

// kalimat ajakan ke bio/link/profil (mis. "Btw yang butuh jamu sehat, mampir ke bio ya kak.")
const PROMO_SENTENCE = /[^.!?\n]*\b(?:(?:mampir|cek|klik|kunjungi|intip|lihat|buka)\b[^.!?\n]{0,25}\b(?:bio|profil|link)\b|link\s+(?:di|ada\s+di)\s+bio)[^.!?\n]*[.!?]*/gi;

const tidy = (s: string) => s
  .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').replace(/^\s*[.,]\s*/gm, '').trim();

/** Potong ke batas karakter di akhir kalimat/paragraf terdekat. */
function potong(s: string, max = 500) {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const at = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return (at > max * 0.6 ? cut.slice(0, at + 1) : cut).trim();
}

/**
 * Rapikan bagian-bagian utas: humanize, buang markdown, pindahkan ajakan ke bio ke akhir bagian terakhir,
 * potong ke 500 karakter, batasi jumlah bagian (bagian terakhir/CTA selalu dipertahankan).
 */
export function rapikanUtas(parts: unknown[]): string[] {
  let xs = (Array.isArray(parts) ? parts : [])
    .map((p) => bersihkan(String(p ?? '')).text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1'))
    .map(tidy).filter(Boolean);
  if (!xs.length) return [];
  if (xs.length > MAX_BAGIAN) xs = [...xs.slice(0, MAX_BAGIAN - 1), xs[xs.length - 1]];
  const promo: string[] = [];
  xs = xs.map((p) => tidy(p.replace(PROMO_SENTENCE, (m) => {
    const t = m.trim();
    if (t && !promo.some((x) => x.toLowerCase() === t.toLowerCase())) promo.push(t);
    return '';
  })));
  if (promo.length) xs[xs.length - 1] = tidy(`${xs[xs.length - 1]}\n\n${promo[0]}`);
  return xs.filter(Boolean).map((p) => potong(p));
}

/** Lint threads-post untuk tiap bagian utas; pesan diberi nomor bagian bila lebih dari satu. */
export function lintUtas(parts: string[], topic = ''): LintResult {
  const out: LintResult = { gagal: [], awas: [], info: [] };
  if (!parts.length) out.gagal.push('postingan kosong');
  parts.forEach((p, i) => {
    const r = lintPost(p, i === 0 ? topic : '');
    const pre = parts.length > 1 ? `bagian ${i + 1}: ` : '';
    out.gagal.push(...r.gagal.map((x) => pre + x));
    // aturan baris pertama hanya berlaku untuk bagian 1
    out.awas.push(...r.awas.filter((x) => i === 0 || !/baris pertama/.test(x)).map((x) => pre + x));
    if (i === 0) out.info.push(...r.info);
  });
  return out;
}

export type StoryResult = { utas: string[]; topik: string; spine: string[]; rumus: string };

/** Tulis utas HEIA dari brief (slot rencana atau ide/draf mentah). */
export async function writeStory(provider: Provider, o: { persona: string; brief: string; hooks?: unknown; audit?: unknown }): Promise<StoryResult> {
  const d = await askJson<{ utas?: unknown[]; topik?: string; spine?: unknown[]; rumus?: string }>(provider,
    `Kamu penulis utas Threads untuk akun ini, ahli storytelling yang mengedukasi.\n\n${STORY_RULES}`,
    `Persona & memori akun (satu-satunya sumber pengalaman, angka, dan produk):\n${o.persona}\n\n${o.audit ? `Hasil audit akun (yang jalan dan yang harus dihentikan): ${JSON.stringify(o.audit)}\n` : ''}${o.hooks ? `Contoh baris pertama yang sedang jalan di niche (tiru rumusnya, bukan kalimatnya): ${JSON.stringify(o.hooks)}\n` : ''}\nRumus hook (threads-hook):\n${RUMUS_TEXT}\n\nBRIEF:\n${o.brief}\n\n${STORY_JSON}`, 3000);
  return {
    utas: rapikanUtas(d.utas || []),
    topik: String(d.topik || '').replace(/^#/, '').trim().slice(0, 50),
    spine: (Array.isArray(d.spine) ? d.spine : []).map(String).slice(0, 5),
    rumus: String(d.rumus || ''),
  };
}

export const fullText = (p: { text: string; replies?: string[] | null }) => [p.text, ...(p.replies || [])].filter(Boolean);
