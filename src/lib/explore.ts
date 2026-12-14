/**
 * Jelajah otomatis: trigger tanpa kata pencarian, ekspresi, dan topic tag.
 *
 * Beranda (For You) akun Threads tidak tersedia lewat Repliz, jadi Comel "menjelajah" dengan
 * kata pencarian yang disusun AI dari niche akun (persona soul.md / memory.md + instruksi trigger).
 * Hasilnya disimpan di trigger selama EXPLORE_TTL_HOURS supaya AI tidak dipanggil tiap putaran,
 * dan tiap putaran memakai sebagian kata secara bergiliran agar hasilnya beragam.
 */
import { eq } from 'drizzle-orm';
import { db } from './db';
import { triggers, type ThreadsAccount, type Trigger } from './db/schema';
import { chat, resolveProvider } from './llm';
import { log } from './logger';
import { effectivePersona } from './persona';

export const EXPLORE_TTL_HOURS = 24;
export const EXPLORE_PER_RUN = 3;
const MAX_QUERIES = 6;

/** Rapikan jawaban AI menjadi daftar kata pencarian (satu per baris, tanpa nomor/pagar/kutip). */
export function parseExploreQueries(raw: string): string[] {
  const text = String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^[\s\S]*?<\/think>/i, '');
  const out: string[] = [];
  for (const line of text.split(/\r?\n|,/)) {
    const q = line
      .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '')
      .replace(/["'“”‘’`#]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    if (q.length < 3 || q.length > 40) continue;
    if (q.split(' ').length > 4) continue; // kalimat, bukan kata pencarian
    if (/^(berikut|tentu|kata pencarian|here|sure)\b/.test(q)) continue;
    if (!out.includes(q)) out.push(q);
    if (out.length >= MAX_QUERIES) break;
  }
  return out;
}

/** Pilih sebagian kata secara bergiliran (acak) untuk satu putaran. */
export function pickForRun(queries: string[], n = EXPLORE_PER_RUN, rand = Math.random): string[] {
  const a = [...queries];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
}

const LANG_NAMES: Record<string, string> = { id: 'Indonesia', en: 'Inggris', ms: 'Melayu', jv: 'Jawa', su: 'Sunda' };

/** Kata pencarian jelajah untuk trigger ini: dari simpanan bila masih segar, selain itu disusun AI. */
export async function exploreQueries(t: Trigger, a: ThreadsAccount, opts: { refresh?: boolean } = {}): Promise<string[]> {
  const fresh = t.autoQueriesAt && Date.now() - new Date(t.autoQueriesAt).getTime() < EXPLORE_TTL_HOURS * 3600_000;
  if (!opts.refresh && fresh && t.autoQueries?.length) return t.autoQueries;

  const persona = await effectivePersona(a.id);
  const soul = persona.soul.trim().slice(0, 2500);
  const memory = persona.memory.trim().slice(0, 1200);
  const instruction = (t.instruction || '').trim().slice(0, 1200);
  if (!soul && !memory && !instruction) {
    throw new Error('Jelajah otomatis butuh petunjuk niche akun: isi Persona (soul.md / memory.md) atau Instruksi AI di trigger, atau isi kata pencarian/topic tag.');
  }
  const langs = (t.languages || '').split(',').map((x) => x.trim()).filter(Boolean);
  const langText = langs.length ? langs.map((l) => LANG_NAMES[l] || l).join(' atau ') : 'Indonesia';

  const provider = await resolveProvider(t.providerId, a.providerId);
  const raw = await chat(provider, [
    { role: 'system', content: 'Kamu membantu memilih kata pencarian Threads untuk menemukan postingan yang cocok dikomentari sebuah akun. Jawab HANYA daftar kata pencarian, satu per baris, tanpa nomor, tanpa tanda pagar, tanpa penjelasan.' },
    { role: 'user', content: [
      soul ? `Persona akun (soul.md):\n"""${soul}"""` : '',
      memory ? `Fakta akun (memory.md):\n"""${memory}"""` : '',
      instruction ? `Instruksi trigger:\n"""${instruction}"""` : '',
      `Buat ${MAX_QUERIES - 1} kata pencarian pendek (1–3 kata) dalam bahasa ${langText} yang kemungkinan besar menemukan postingan Threads terbaru yang sesuai niche akun ini. Campur topik umum dan spesifik (mis. lokasi atau jenis produk) bila ada di persona. Hindari kata yang memancing iklan atau lowongan kerja.`,
    ].filter(Boolean).join('\n\n') },
  ], { temperature: 0.7, maxTokens: 600 });

  const queries = parseExploreQueries(raw);
  if (!queries.length) throw new Error('AI tidak menghasilkan kata pencarian untuk Jelajah otomatis. Coba lagi atau isi kata pencarian manual.');
  await db.update(triggers).set({ autoQueries: queries, autoQueriesAt: new Date() }).where(eq(triggers.id, t.id));
  await log('info', `trigger:${t.name}`, `Jelajah otomatis: kata pencarian baru — ${queries.join(' · ')}`);
  return queries;
}
