import { z } from 'zod';
import { parseExpr } from './filters';
import { isValidTimezone } from './hours';

const int = (min = 0, max = 1_000_000) => z.number().int().min(min).max(max);
const hhmm = z.string().regex(/^([01]\d|2[0-4]):[0-5]\d$/, 'format jam HH:MM');
const T = '([01]?\\d|2[0-4])[:.][0-5]\\d';
const RANGE = `${T}\\s*-\\s*${T}`;
const activeHours = z.string().max(100).refine(
  (v) => v === '' || v === '24h' || v === 'default' || new RegExp(`^${RANGE}(\\s*,\\s*${RANGE})*$`).test(v),
  'format jam aktif: kosong, 24h, atau 06:00-22:00',
);

export const settingsSchema = z.object({
  timezone: z.string().min(1).max(64).refine(isValidTimezone, 'zona waktu tidak dikenal (contoh: Asia/Jakarta)'),
  activeStart: hhmm,
  activeEnd: hhmm,
  paused: z.boolean(),
  delayMinSeconds: int(0, 3600),
  delayMaxSeconds: int(0, 3600),
  metricLookupMax: int(0, 50),
  maxChars: int(20, 500),
  skipSensitive: z.boolean(),
  threadsSkill: z.boolean(),
  replyVoice: z.enum(['tiktok', 'threads']),
}).partial();

export const providerSchema = z.object({
  name: z.string().min(1).max(100),
  kind: z.enum(['openai', 'anthropic']),
  baseUrl: z.string().url('Base URL tidak valid'),
  apiKey: z.string().max(2000).optional(),
  clearApiKey: z.boolean().optional(),
  model: z.string().min(1).max(200),
  temperature: z.number().min(0).max(2),
  maxTokens: int(16, 32000),
  isDefault: z.boolean(),
});

export const accountSchema = z.object({
  name: z.string().min(1).max(100),
  username: z.string().max(100).transform((s) => s.replace(/^@/, '').trim()),
  replizAccountId: z.string().min(1, 'pilih akun Threads dari Repliz').max(64),
  dailyLimit: int(0, 1000),
  hourlyLimit: int(0, 100),
  providerId: z.number().int().positive().nullable(),
  enabled: z.boolean(),
  replyEnabled: z.boolean(),
  replyIntervalMinutes: int(5, 1440),
  replyPerRun: int(0, 50),
  replyMaxAgeHours: int(1, 24 * 30),
  replyInstruction: z.string().max(5000),
  replyDryRun: z.boolean(),
  replyActiveHours: activeHours,
  // studio postingan (opsional: diatur dari halaman Postingan)
  postEnabled: z.boolean().optional(),
  postDryRun: z.boolean().optional(),
  postAutoPlan: z.boolean().optional(),
  postsPerWeek: int(1, 7).optional(),
});

export const postSchema = z.object({
  accountId: z.number().int().positive(),
  text: z.string().trim().min(1, 'isi postingan kosong').max(500, 'maksimal 500 karakter (batas Threads)'),
  // bagian lanjutan utas (dikirim sebagai rantai balasan)
  replies: z.array(z.string().trim().max(500, 'tiap bagian utas maksimal 500 karakter')).max(9, 'maksimal 10 bagian utas')
    .transform((xs) => xs.filter(Boolean)).optional(),
  topic: z.string().trim().max(50).transform((s) => s.replace(/^#/, '')).default(''),
  scheduleAt: z.string().datetime({ offset: true }).nullable().optional(),
});

export const replizKeysSchema = z.object({
  accessKey: z.string().max(500).optional(),
  secretKey: z.string().max(500).optional(),
  clear: z.boolean().optional(),
});

export const triggerSchema = z.object({
  name: z.string().min(1).max(100),
  accountId: z.number().int().positive(),
  enabled: z.boolean(),
  queries: z.array(z.string().max(200)).max(20),
  matchExpr: z.string().max(1000).refine((v) => { try { parseExpr(v); return true; } catch { return false; } }, {
    message: 'ekspresi kata kunci tidak valid (cek tanda kurung/operator)',
  }),
  excludeWords: z.string().max(2000),
  excludeUsers: z.string().max(2000),
  includeReplies: z.boolean(),
  languages: z.string().max(50).regex(/^([a-z]{2}(,[a-z]{2})*)?$/, 'kode bahasa tidak valid (mis. "id" atau "id,en")'),
  topicTags: z.string().max(2000),
  excludeTags: z.string().max(2000),
  tagMatch: z.enum(['exact', 'contains']),
  tagAsSource: z.boolean(),
  minLikes: int(),
  minReplies: int(),
  minReposts: int(),
  minShares: int(),
  minQuotes: int(),
  metricLogic: z.enum(['all', 'any']),
  maxAgeHours: int(0, 24 * 365),
  minAgeMinutes: int(0, 60 * 24 * 30),
  activeHours,
  sortBy: z.enum(['engagement', 'newest']),
  actionsPerRun: int(0, 50),
  intervalMinutes: int(1, 1440),
  authorCooldownHours: int(0, 24 * 365),
  instruction: z.string().max(5000),
  providerId: z.number().int().positive().nullable(),
  dryRun: z.boolean(),
});

export const personaSchema = z.object({
  soul: z.string().max(50_000).optional(),
  memory: z.string().max(100_000).optional(),
});
