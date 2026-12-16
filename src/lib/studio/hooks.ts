/** 26 rumus baris pertama dari threads-hook (hooks.json, threads-skill, MIT). */
import data from '../threads-skill/hooks.json';

type Rumus = { id: number; nama: string; pola: string; contoh: string; deteksi?: string[] };
export const RUMUS = (data as unknown as { rumus: Rumus[] }).rumus;

/** Daftar ringkas untuk prompt AI. */
export const RUMUS_TEXT = RUMUS.map((r) => `#${r.id} ${r.nama}: ${r.pola}`).join('\n');

/** Tebak rumus dari baris pertama memakai kata deteksi (kasar, untuk petunjuk saja). */
export function detectRumus(text: string): Rumus | null {
  const first = (String(text || '').split(/\r?\n/)[0] || '').toLowerCase();
  let best: Rumus | null = null; let hits = 0;
  for (const r of RUMUS) {
    const h = (r.deteksi || []).filter((d) => first.includes(d.toLowerCase())).length;
    if (h > hits) { hits = h; best = r; }
  }
  return best;
}
