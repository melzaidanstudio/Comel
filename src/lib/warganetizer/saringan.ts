/**
 * Daftar kata dari warganetizer (github.com/dipqi/warganetizer, MIT,
 * (c) 2026 Pribadi Mumpuni Adhi dan dipqi): references/saringan.md dan scripts/metrik_sosmed.py.
 * Comel selalu memakai mode "disaring": tanpa umpatan tingkat 1 (keluarga jir) dan tingkat 2.
 */

/** Tingkat 1: umpatan ringan (keluarga jir). */
export const UMPATAN_1 = ['jir', 'njir', 'anjir', 'bjir', 'anjay', 'anying', 'njrit', 'sialan', 'kampret'];
/** Tingkat 2: umpatan keras dan ejekan. */
export const UMPATAN_2 = [
  'anjing', 'ajg', 'anjg', 'anj', 'tolol', 'goblok', 'goblog', 'bego', 'dongo',
  'bangsat', 'bajingan', 'babi', 'tai', 'kontol', 'cok', 'asu', 'bacot', 'bangke',
  'njink', 'njinc',
];
/** Ejekan terhadap kelompok: terlarang di mode mana pun. */
export const TERLARANG = ['autis', 'idiot', 'cacat', 'banci', 'bencong'];

const SEMUA = new Set([...UMPATAN_1, ...UMPATAN_2, ...TERLARANG]);

/** bgttt -> bgt, anjirrr -> anjir (tiga huruf kembar atau lebih dipendekkan jadi satu). */
export function normalKata(tok: string) {
  return tok.replace(/([a-z])\1{2,}/g, '$1');
}

export function kataDari(text: string): string[] {
  return String(text || '').toLowerCase().match(/[a-z0-9\u00b2]+(?:[-'][a-z0-9\u00b2]+)*/g) || [];
}

/** Umpatan atau kata terlarang yang muncul di teks (mode disaring). */
export function umpatanDi(text: string): string[] {
  const hit = new Set<string>();
  for (const t of kataDari(text)) {
    const n = normalKata(t);
    if (SEMUA.has(t)) hit.add(t);
    else if (SEMUA.has(n)) hit.add(n);
  }
  return [...hit];
}
