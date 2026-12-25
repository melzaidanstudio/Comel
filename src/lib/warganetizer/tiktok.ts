/**
 * Suara komentar TikTok dari warganetizer (github.com/dipqi/warganetizer, MIT,
 * (c) 2026 Pribadi Mumpuni Adhi dan dipqi): references/voice-tiktok-komentar.md,
 * references/id-sosmed-tells.md, dan aturan terlalu_gaul di scripts/metrik_sosmed.py.
 * Angka korpus adalah plafon, bukan target. Mode selalu disaring.
 */
import { kataDari, normalKata, umpatanDi } from './saringan';

const BENTUK = `## Suara komentar TikTok (warganetizer, mode disaring)
Bentuk tulisanmu meniru komentar warganet Indonesia di TikTok. Aturan ini menang atas aturan lain soal panjang dan bentuk, tapi isi tetap mengikuti jenis komentar yang dipilih.
- Pendek: satu giliran bicara, umumnya 4 sampai 12 kata, paling banyak dua kalimat pendek. Bukan paragraf, bukan ringkasan.
- Mulai dengan huruf kecil. Jangan akhiri dengan titik. Tanda tanya boleh.
- Emoji boleh satu di ujung, sering menempel tanpa spasi (😭 paling umum, lalu 🗿 😂 🤣). Tidak wajib: kira-kira sepertiga komentar saja yang pakai. Jangan dua atau tiga emoji berbeda berderet, jangan emoji presentasi (🚀 ✨ 💡 ✅ 📌 👉 🎯).
- Singkatan secukupnya, satu atau dua kata saja (bngt, lgi, tpi, jdi, skrng, jga, gk). Bentuk lengkap tetap boleh dan sering lebih wajar. Jangan semua kata disingkat.
- Pemanjangan huruf paling banyak satu kata (bgtt, lohh), biasanya kata emosinya.
- Partikel (sih, dong, deh, nih) jangan di tiap kalimat. Satu cukup, nol juga boleh.
- Kata ganti satu pasangan per komentar: aku/kamu untuk topik hubungan dan keluarga, gw/gua untuk film, bola, gim. Sapaan "kak" ke pembuat konten di akhir kalimat, tidak di setiap komentar.
- Campur Inggris paling satu dua kata (fr, btw, og).
- Bentuk yang sering dipakai: reaksi satu sampai tiga kata yang spesifik, pembuka "malah ..." atau "ternyata ...", tebakan "... gak sih?", pembanding "X>>>Y", "izin simpan 🙏" untuk konten yang bisa dipakai ulang, "tertampar" atau "pas lagi di fase ini" untuk nasihat, koreksi fakta singkat.
- Tanpa salam pembuka (halo guys, hai kak), tanpa tagar, tanpa ucapan terima kasih panjang, tanpa ajakan ke khalayak (yuk, jangan lupa, gimana menurut kalian, setuju gak).
- Tanpa kata baku tulis: merupakan, adalah, bahwa, namun, tersebut, yaitu, yakni, selain itu, oleh karena itu. Pakai soalnya, makanya, tapi, kalo.
- Tanpa slang basi: gaes, sobat, kuy, mantul, santuy, gercep, sabi, bestie.
- Mode disaring: tanpa umpatan sama sekali (termasuk jir, anjir, bjir) dan tanpa ejaan pengelak. Emosi tetap boleh lewat "parah", "asli", "sumpah", huruf dipanjangkan, atau 😭.
- Tetap terlarang: hinaan SARA, ejekan disabilitas/gender/orientasi (autis, idiot, cacat, banci), umpatan ke orang, ancaman, pelecehan.
- Jangan mengarang salah ketik. Fakta dari postingan dan persona tidak boleh berubah atau dikarang.
- Bila persona/instruksi meminta kalimat tertentu ditulis apa adanya, tulis kalimat itu apa adanya.`;

/** Komentar di postingan orang lain. */
export const TIKTOK_COMMENT_RULES = `${BENTUK}
- Komentar menanggapi satu hal spesifik dari postingan. Kalau bisa ditempel di postingan mana pun, itu kebisingan.`;

/** Balasan di kolom komentar sendiri: lebih pendek lagi. */
export const TIKTOK_REPLY_RULES = `${BENTUK}
- Balasan lebih pendek dari komentar yang dibalas (sering 2 sampai 8 kata). Balasan meluruskan atau menyambung, jarang membuka topik baru.
- Jawab pertanyaan langsung, singkat. Jangan ulangi isi komentarnya dulu.`;

const PARTIKEL = new Set(['ya', 'yaa', 'aja', 'aj', 'sih', 'si', 'kan', 'kok', 'ko', 'lah', 'tuh', 'tu', 'nih', 'ni', 'dah', 'mah', 'deh', 'doang', 'dong', 'toh', 'pun', 'lho', 'loh']);
const SINGKAT = new Set(['yg', 'udh', 'tp', 'tpi', 'jd', 'jdi', 'klo', 'kl', 'org', 'jg', 'jga', 'lg', 'lgi', 'krn', 'skrg', 'skrng', 'dr', 'bgt', 'bngt', 'blm', 'dgn', 'utk', 'bs', 'emg', 'gmn', 'trs', 'sm', 'gk', 'g']);
const FORMAL = new Set(['merupakan', 'adalah', 'bahwa', 'namun', 'tersebut', 'oleh', 'yaitu', 'yakni']);
const FRASA_FORMAL = /\b(?:selain itu|oleh karena itu|oleh sebab itu|dengan demikian|namun demikian|di sisi lain|sehubungan dengan|dalam rangka|terdapat beberapa|secara signifikan|hal ini|tidak hanya|tetapi juga|akan tetapi)\b/i;
const BASI = new Set(['gaes', 'sobat', 'kuy', 'mantul', 'santuy', 'gercep', 'ambyar', 'unch', 'sabi', 'bestie', 'bund']);
const PEMBUKA_MASSAL = /^\W*(?:(?:halo|hai|hi|hey|hei)\s+(?:gaes|guys|ges|sobat|semua|semuanya|teman[- ]teman|bestie|kak|kakak)\b|(?:gaes|guys),?\s+(?:tau|tahu)\b)/i;
const AJAKAN = /\b(?:yuk|kuy|jangan lupa|cek sekarang|share ke|gimana menurut (?:kalian|kamu)|setuju (?:gak|ga|nggak|tidak)|tulis di kolom komentar)\b/i;
const TERIMA_KASIH_PEMBUKA = /^\W*(?:wah\s+)?(?:makasih|terima ?kasih|thanks|thank you)\b[^.!?\n]{0,40}\b(?:udah|sudah|telah)\b/i;
const TAWA = /^(?:[wk]{4,}|(?:ha){2,}h?|(?:he){2,}h?|(?:hi){2,}h?|a?(?:wok){2,}s?)$/;
const PANJANG = /([a-z])\1{2,}/;

/** Satu emoji (termasuk pengubah warna kulit, ZWJ, dan penanda variasi). */
const EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*/gu;
const EMOJI_PRESENTASI = /(?:\u{1F680}|\u2728|\u{1F4A1}|\u2705|\u{1F4CC}|\u{1F449}|\u{1F3AF}|\u{1F4E2}|\u{1F511}|\u2B50)\uFE0F?/gu;
const EKOR_EMOJI = new RegExp(`(?:\\s*(?:${EMOJI.source}))+\\s*$`, 'u');

function kalimatDari(text: string) {
  return text.split('\n').flatMap((b) => b.split(/(?<=[.!?\u2026])\s+/)).map((k) => k.trim()).filter(Boolean);
}

/**
 * Rapikan bentuk komentar TikTok secara pasti (tanpa AI): tagar dan emoji presentasi dibuang,
 * deret emoji berbeda di ujung disisakan satu, titik dan seru tunggal di akhir dibuang,
 * huruf pertama dijadikan kecil (singkatan huruf besar seperti BPOM dibiarkan).
 */
export function rapikanTiktok(input: string): string {
  let t = String(input || '').trim();
  if (!t || t === 'SKIP') return t;
  t = t.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, '$1').replace(EMOJI_PRESENTASI, '').replace(/[ \t]{2,}/g, ' ').trim();

  // pisahkan emoji di ujung
  let ekor = '';
  const m = t.match(EKOR_EMOJI);
  if (m && m.index! > 0) {
    ekor = m[0];
    t = t.slice(0, m.index).trimEnd();
    const daftar = ekor.match(EMOJI) || [];
    if (new Set(daftar).size > 1) ekor = (/^\s/.test(ekor) ? ' ' : '') + daftar[0];
    else ekor = ekor.trimEnd();
  }
  // titik atau seru tunggal di akhir (elipsis, "!!", dan "?" dibiarkan)
  t = t.replace(/(?<![.!])[.!]$/, '');
  // huruf pertama kecil, kecuali singkatan huruf besar (BPOM, UMKM) atau mention
  t = t.replace(/^(["'(]?)(\p{Lu})(?=\p{Ll})/u, (_x, a: string, b: string) => a + b.toLowerCase());
  return (t + ekor).trim();
}

export type TandaTiktok = { nama: string; saran: string };

/** Tandai hal yang membuat komentar tidak terbaca seperti komentar TikTok (diminta tulis ulang). */
export function tandaiTiktok(text: string, kind: 'comment' | 'reply' = 'comment'): TandaTiktok[] {
  const t = String(text || '');
  if (!t || t === 'SKIP') return [];
  const out: TandaTiktok[] = [];
  const kata = kataDari(t);
  const kalimat = kalimatDari(t);
  const batas = kind === 'reply' ? 20 : 30;
  if (kata.length > batas) out.push({ nama: `terlalu panjang (${kata.length} kata)`, saran: `komentar TikTok pendek, ${kind === 'reply' ? 'balasan 2 sampai 8 kata' : 'umumnya 4 sampai 12 kata'}` });
  if (kalimat.length > 3) out.push({ nama: `${kalimat.length} kalimat`, saran: 'satu giliran bicara, paling banyak dua kalimat pendek' });

  const isi = kata.filter((k) => !TAWA.test(k));
  const norm = isi.map(normalKata);
  const formal = [...new Set(norm.filter((k) => FORMAL.has(k)))];
  if (formal.length || FRASA_FORMAL.test(t)) out.push({ nama: `kata baku tulis${formal.length ? ` (${formal.join(', ')})` : ''}`, saran: 'buang, atau ganti soalnya/makanya/tapi/itu' });
  const basi = [...new Set(norm.filter((k) => BASI.has(k)))];
  if (basi.length) out.push({ nama: `slang basi (${basi.join(', ')})`, saran: 'pakai kata biasa' });
  if (PEMBUKA_MASSAL.test(t)) out.push({ nama: 'salam pembuka ke khalayak', saran: 'langsung ke isi' });
  if (AJAKAN.test(t)) out.push({ nama: 'ajakan atau pancingan ke khalayak', saran: 'nyatakan pendapatmu saja' });
  if (kind === 'comment' && TERIMA_KASIH_PEMBUKA.test(t)) out.push({ nama: 'terima kasih pembuka', saran: 'langsung tanggapi isinya' });

  const panjang = isi.filter((k) => PANJANG.test(k)).length;
  if (panjang > 1) out.push({ nama: `${panjang} kata dipanjangkan`, saran: 'paling banyak satu, biasanya kata emosinya' });
  const partikel = norm.filter((k) => PARTIKEL.has(k)).length;
  if (kalimat.length >= 2 && partikel >= kalimat.length && partikel >= 2) out.push({ nama: `partikel di tiap kalimat (${partikel})`, saran: 'cukup satu partikel' });
  const singkat = norm.filter((k) => SINGKAT.has(k)).length;
  if (singkat > 3) out.push({ nama: `${singkat} kata disingkat`, saran: 'satu atau dua singkatan saja, sisanya bentuk lengkap' });
  const kak = norm.filter((k) => k === 'kak' || k === 'kakak').length;
  if (kak > 1) out.push({ nama: '"kak" lebih dari sekali', saran: 'cukup sekali di akhir' });

  const emoji = t.match(EMOJI) || [];
  if (emoji.length && /^\s*\p{Extended_Pictographic}/u.test(t)) out.push({ nama: 'emoji di awal', saran: 'emoji di ujung komentar' });
  if (new Set(emoji).size > 2) out.push({ nama: `${new Set(emoji).size} jenis emoji`, saran: 'satu emoji di ujung, atau tanpa emoji' });
  const jenis = [partikel, singkat, panjang, kata.length - isi.length, emoji.length, umpatanDi(t).length].filter(Boolean).length;
  if (jenis >= 4) out.push({ nama: `${jenis} jenis penanda gaul bertumpuk`, saran: 'kurangi, orang menulis campuran santai dan biasa' });

  const ump = umpatanDi(t);
  if (ump.length) out.push({ nama: `umpatan/kata terlarang (${ump.join(', ')})`, saran: 'mode disaring: tanpa umpatan, emosi lewat "parah", "asli", atau 😭' });
  return out;
}
