import { chat } from '../llm';
import type { Provider } from '../db/schema';

/** Ambil objek JSON pertama dari jawaban AI (toleran terhadap ```json, teks pembuka, dan <think>). */
export function extractJson<T = Record<string, unknown>>(raw: string): T {
  const t = String(raw || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s\S]*?<\/think>/i, '');
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  const src = fenced ? fenced[1] : t;
  const start = src.search(/[[{]/);
  if (start < 0) throw new Error('AI tidak mengembalikan JSON');
  const open = src[start]; const close = open === '{' ? '}' : ']';
  let depth = 0; let inStr = false; let esc = false;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return JSON.parse(src.slice(start, i + 1)) as T;
  }
  throw new Error('JSON dari AI terpotong (coba naikkan Max tokens)');
}

/** Tanya AI dan minta jawaban JSON. */
export async function askJson<T = Record<string, unknown>>(provider: Provider, system: string, user: string, maxTokens = 1800): Promise<T> {
  const raw = await chat(provider, [{ role: 'system', content: `${system}\n\nJawab HANYA dengan JSON yang valid, tanpa teks lain.` }, { role: 'user', content: user }], { temperature: 0.5, maxTokens });
  return extractJson<T>(raw);
}
