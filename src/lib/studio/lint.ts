/**
 * Port TypeScript dari threads-post/lint_post.py (github.com/melzaidanstudio/threads-skill, MIT, (c) 2026 bangdirtop).
 * Pemeriksaan pasti sebelum postingan dijadwalkan.
 */
const BATAS = 500;
const TAK_TERLIHAT = /[\u200B-\u200F\u2060-\u2064\uFEFF\u00AD\u202A-\u202E\u2066-\u2069]/g;
const EMOJI = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF\u2B50\u2B06\u2194-\u21AA]/gu;
const TAGAR = /(?<![\w/])#\w+/g;
const LINK = /https?:\/\/\S+|www\.\S+|\b\w+\.(com|id|app|md|co|io|net|org|ai)(\/\S*)?\b/gi;
const SAPAAN = /^(halo|hai|hi|hello|selamat (pagi|siang|sore|malam)|assalamu|guys|gaes|warga|teman-teman|temen-temen|oke jadi|jadi gini|izin)\b/i;
const AJAKAN = [
  /\brepost\b/, /\bsimpan\b/, /\bsave\b/, /\bfollow\b/, /\bikuti\b/,
  /\bkomen\b/, /\bkomentari\b/, /\btulis\b/, /\bbalas\b/, /\bketik\b/, /\bklik\b/, /\bdm\b/,
  /\blink (di|ada di)\b/, /\bcek (link|bio)\b/, /\bdaftar\b/, /\bbeli\b/,
  /\bshare\b/, /\bbagikan\b/, /\bvote\b/, /\bpilih\b/,
];

export type LintResult = { gagal: string[]; awas: string[]; info: string[] };

/** Periksa satu postingan Threads (teks + topic tag opsional). */
export function lintPost(text: string, topic = ''): LintResult {
  const b = String(text || '').trim();
  const gagal: string[] = []; const awas: string[] = []; const info: string[] = [];
  const n = b.length;
  if (!n) gagal.push('postingan kosong');
  if (n > BATAS) gagal.push(`${n} karakter, lebih ${n - BATAS} dari batas 500`);
  const dash = (b.match(/[\u2014\u2013\u2015]/g) || []).length;
  if (dash) gagal.push(`${dash} em/en dash, ganti koma, titik dua, atau tulis ulang`);
  const tak = (b.match(TAK_TERLIHAT) || []).length;
  if (tak) gagal.push(`${tak} karakter tak terlihat`);
  const tag = b.match(TAGAR) || [];
  if (tag.length + (topic.trim() ? 1 : 0) > 1) gagal.push(`lebih dari satu tag topik (${[...tag, topic && `#${topic}`].filter(Boolean).join(' ')}), Threads memakai satu per postingan`);
  const emoji = (b.match(EMOJI) || []).length;
  if (n && (emoji / n) * 100 > 4) awas.push(`${emoji} emoji di ${n} karakter, terlalu ramai`);

  const pertama = b.split(/\r?\n/)[0] || '';
  if (SAPAAN.test(pertama)) awas.push('baris pertama dibuka sapaan, mulai dari klaim atau angka');
  if (pertama && new RegExp(`^(?:${EMOJI.source})`, 'u').test(pertama)) awas.push('baris pertama dibuka emoji');
  if (pertama.length > 120) awas.push(`baris pertama ${pertama.length} karakter, usahakan di bawah 120`);
  if (pertama && /(?<![\w/])#\w+/.test(pertama)) awas.push('tag topik ada di baris pertama, pindah ke akhir');

  const links = b.match(LINK) || [];
  if (links.length > 1) awas.push(`${links.length} link, satu tujuan saja`);
  const low = b.toLowerCase();
  const adaAjakan = AJAKAN.some((p) => p.test(low));
  const kalimatAjakan = b.split(/(?<=[.!?])\s+|\n/).filter((k) => {
    const awal = k.toLowerCase().split(/\s+/).slice(0, 3).join(' ');
    return k.trim() && AJAKAN.some((p) => p.test(awal));
  });
  if (kalimatAjakan.length > 1) awas.push(`${kalimatAjakan.length} kalimat berisi ajakan, pilih satu`);
  else if (!adaAjakan) info.push('tidak ada ajakan (wajar untuk opini)');
  return { gagal, awas, info };
}
