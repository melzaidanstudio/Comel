'use client';

import { useState } from 'react';
import { BarChart3, Check, ExternalLink, Lightbulb, ListChecks, Pencil, Plus, RefreshCw, Send, Sparkles, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app/app-shell';
import { Empty, Pill } from '@/components/app/common';
import type { AccountJ, InsightJ, PostJ } from '@/components/app/types';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { ago, api, useAction, useApi } from '@/lib/client';

type Studio = { audit: InsightJ | null; viral: InsightJ | null; plan: InsightJ | null };
type Score = { skor: number; catatan: string };
type Review = { lolos: boolean; rata: number; plan: Score; viral: Score; audit: Score; cerita?: Score; lint: { gagal: string[]; awas: string[] }; rumus?: string };
type Tab = 'action' | 'queue' | 'scheduled' | 'done';

const STATUS: Record<string, { label: string; t: 'ok' | 'err' | 'warn' | 'info' | 'muted' }> = {
  draft: { label: 'menunggu diperiksa', t: 'muted' },
  revision: { label: 'revisi AI menunggu', t: 'warn' },
  needs_edit: { label: 'perlu diedit', t: 'err' },
  ready: { label: 'lolos, menunggu Setujui', t: 'info' },
  scheduled: { label: 'terjadwal di Repliz', t: 'ok' },
  published: { label: 'terbit', t: 'ok' },
  failed: { label: 'gagal', t: 'err' },
};
const TABS: Record<Tab, string[]> = {
  action: ['revision', 'needs_edit', 'ready', 'failed'],
  queue: ['draft'],
  scheduled: ['scheduled'],
  done: ['published'],
};

const fmtTime = (s: string | null) => (s ? new Date(s).toLocaleString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'belum diatur');
const toLocalInput = (s: string | null) => {
  if (!s) return '';
  const d = new Date(s);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);
const LABEL_BAGIAN = ['Hook + empati', 'Isi', 'Aksi', 'Aksi', 'Aksi', 'Aksi'];
const labelBagian = (i: number, n: number) => (n === 1 ? 'Postingan' : i === n - 1 ? 'CTA komentar' : LABEL_BAGIAN[i] || 'Lanjutan');

/** Tampilkan utas: bagian 1 + rantai balasan. */
function UtasView({ parts, tone }: { parts: string[]; tone?: 'revision' }) {
  return (
    <ol className="flex flex-col gap-2">
      {parts.map((t, i) => (
        <li key={i} className={`border-l-2 pl-3 ${tone ? 'border-amber-500/60' : 'border-border'}`}>
          {parts.length > 1 ? <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{i + 1}/{parts.length} · {labelBagian(i, parts.length)}</span> : null}
          <p className="whitespace-pre-wrap text-sm">{t}</p>
        </li>
      ))}
    </ol>
  );
}

/** Editor utas: satu kotak per bagian, bisa tambah/hapus bagian. */
function UtasEditor({ parts, onChange, placeholder }: { parts: string[]; onChange: (p: string[]) => void; placeholder?: string }) {
  const set = (i: number, v: string) => onChange(parts.map((x, j) => (j === i ? v : x)));
  return (
    <div className="flex flex-col gap-2">
      {parts.map((t, i) => (
        <div key={i} className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{parts.length > 1 ? `Bagian ${i + 1} · ${labelBagian(i, parts.length)}` : 'Postingan'}</span>
            <span className="flex items-center gap-2">
              <span className={t.length > 500 ? 'text-destructive' : ''}>{t.length}/500</span>
              {parts.length > 1 ? <button type="button" className="text-destructive" onClick={() => onChange(parts.filter((_, j) => j !== i))} aria-label={`Hapus bagian ${i + 1}`}><X className="size-3.5" /></button> : null}
            </span>
          </div>
          <Textarea value={t} onChange={(e) => set(i, e.target.value)} rows={i === 0 ? 4 : 3} placeholder={i === 0 ? placeholder : 'Lanjutan utas…'} />
        </div>
      ))}
      {parts.length < 10 ? <Button type="button" size="sm" variant="ghost" className="self-start" onClick={() => onChange([...parts, ''])}><Plus />Tambah bagian utas</Button> : null}
    </div>
  );
}
const utasValid = (parts: string[]) => !!parts[0]?.trim() && parts.every((t) => t.length <= 500);
const splitUtas = (parts: string[]) => ({ text: parts[0], replies: parts.slice(1).map((t) => t.trim()).filter(Boolean) });

export default function PostsPage() {
  const accs = useApi<AccountJ[]>('/accounts');
  const linked = (accs.data || []).filter((a) => a.replizAccountId);
  const [picked, setPicked] = useState<number | null>(null);
  const accountId = picked ?? linked[0]?.id ?? null;
  const account = linked.find((a) => a.id === accountId) || null;
  const list = useApi<PostJ[]>(accountId ? `/posts?accountId=${accountId}` : null, { refreshMs: 30000 });
  const studio = useApi<Studio>(accountId ? `/studio?accountId=${accountId}` : null, { refreshMs: 60000 });
  const [tab, setTab] = useState<Tab>('action');
  const { busy, run } = useAction();

  const setAccount = (patch: Partial<AccountJ>) => run('acc', async () => {
    await api(`/accounts/${accountId}`, { method: 'PUT', body: patch });
    await accs.reload();
  });
  const runReport = (kind: 'audit' | 'viral' | 'plan', label: string) => run(kind, async () => {
    const r = await api<{ drafts?: number }>('/studio/run', { method: 'POST', body: { accountId, kind } });
    toast.success(kind === 'plan' ? `Rencana disusun${r.drafts ? `, ${r.drafts} draf dibuat` : ''}` : `${label} selesai`);
    await Promise.all([studio.reload(), list.reload()]);
  });

  const posts = list.data || [];
  const shown = posts.filter((p) => TABS[tab].includes(p.status));
  const count = (t: Tab) => posts.filter((p) => TABS[t].includes(p.status)).length;

  return (
    <>
      <PageHeader title="Postingan" description="Jadwal postingan akun sendiri: diperiksa otomatis dengan threads-plan, threads-viral & threads-audit sebelum dikirim ke jadwal Repliz">
        {linked.length ? (
          <Select value={accountId ? String(accountId) : ''} onValueChange={(v) => setPicked(Number(v))}>
            <SelectTrigger className="w-52"><SelectValue placeholder="Pilih akun" /></SelectTrigger>
            <SelectContent>
              {linked.map((a) => <SelectItem key={a.id} value={String(a.id)}>{a.name}{a.username ? ` (@${a.username})` : ''}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : null}
      </PageHeader>

      {accs.data && !linked.length ? (
        <Alert><AlertDescription>Tambahkan akun Threads dari Repliz dulu di menu Akun Threads.</AlertDescription></Alert>
      ) : null}

      {account ? (
        <div className="flex flex-col gap-4">
          <Card className="py-4">
            <CardContent className="flex flex-col gap-4 px-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex items-start gap-3 text-sm">
                  <Switch checked={account.postEnabled} disabled={busy === 'acc'} onCheckedChange={(v) => setAccount({ postEnabled: v })} />
                  <span><b>Studio aktif</b><br /><span className="text-muted-foreground">Audit harian, riset viral & rencana mingguan, draf diperiksa tiap 5 menit dan diperiksa ulang tiap 6 jam.</span></span>
                </label>
                <label className="flex items-start gap-3 text-sm">
                  <Switch checked={account.postDryRun} disabled={busy === 'acc'} onCheckedChange={(v) => setAccount({ postDryRun: v })} />
                  <span><b>Dry-run</b><br /><span className="text-muted-foreground">{account.postDryRun ? 'Nyala: draf yang lolos menunggu tombol Setujui.' : 'Mati: draf yang lolos langsung dikirim ke jadwal Repliz.'}</span></span>
                </label>
                <label className="flex items-start gap-3 text-sm">
                  <Switch checked={account.postAutoPlan} disabled={busy === 'acc'} onCheckedChange={(v) => setAccount({ postAutoPlan: v })} />
                  <span><b>AI menulis draf dari rencana</b><br /><span className="text-muted-foreground">Setiap rencana mingguan baru, AI menulis draf untuk tiap slot.</span></span>
                </label>
                <div className="flex items-center gap-3 text-sm">
                  <Label htmlFor="ppw" className="font-bold">Postingan per minggu</Label>
                  <Input id="ppw" type="number" min={1} max={7} className="w-20" defaultValue={account.postsPerWeek} key={`ppw${account.id}`}
                    onBlur={(e) => { const n = Math.max(1, Math.min(7, Number(e.target.value) || 5)); if (n !== account.postsPerWeek) void setAccount({ postsPerWeek: n }); }} />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={!!busy} onClick={() => runReport('audit', 'Audit')}><BarChart3 />{busy === 'audit' ? 'Mengaudit…' : 'Audit sekarang'}</Button>
                <Button size="sm" variant="outline" disabled={!!busy} onClick={() => runReport('viral', 'Riset viral')}><Lightbulb />{busy === 'viral' ? 'Meriset…' : 'Riset viral sekarang'}</Button>
                <Button size="sm" variant="outline" disabled={!!busy} onClick={() => runReport('plan', 'Rencana')}><ListChecks />{busy === 'plan' ? 'Menyusun…' : 'Susun rencana minggu ini'}</Button>
              </div>
            </CardContent>
          </Card>

          <NewPost accountId={account.id} onSaved={() => { setTab('queue'); void list.reload(); }} />

          <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
            <TabsList className="w-full justify-start overflow-x-auto">
              <TabsTrigger value="action">Perlu tindakan ({count('action')})</TabsTrigger>
              <TabsTrigger value="queue">Antre periksa ({count('queue')})</TabsTrigger>
              <TabsTrigger value="scheduled">Terjadwal ({count('scheduled')})</TabsTrigger>
              <TabsTrigger value="done">Terbit ({count('done')})</TabsTrigger>
            </TabsList>
          </Tabs>
          {list.data && !shown.length ? <Empty>Tidak ada postingan di sini</Empty> : null}
          <div className="flex flex-col gap-3">
            {shown.map((p) => <PostCard key={`${p.id}-${p.updatedAt}`} p={p} dryRun={account.postDryRun} onChange={() => void list.reload()} />)}
          </div>

          <Reports studio={studio.data} />
        </div>
      ) : null}
    </>
  );
}

function NewPost({ accountId, onSaved }: { accountId: number; onSaved: () => void }) {
  const [parts, setParts] = useState<string[]>(['']);
  const [topic, setTopic] = useState('');
  const [at, setAt] = useState('');
  const { busy, run } = useAction();
  return (
    <Card className="py-4">
      <CardHeader className="px-4"><CardTitle className="text-base">Draf baru</CardTitle><CardDescription>Tulis sendiri (boleh ide mentah). Comel memeriksanya dalam beberapa menit; yang belum kuat ditulis ulang AI jadi utas HEIA untuk Anda setujui.</CardDescription></CardHeader>
      <CardContent className="flex flex-col gap-3 px-4">
        <UtasEditor parts={parts} onChange={setParts} placeholder="Baris pertama yang membuat orang berhenti menggulir…" />
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1"><Label htmlFor="nt">Topic tag</Label><Input id="nt" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Kuliner Bogor" className="w-48" /></div>
          <div className="flex flex-col gap-1"><Label htmlFor="na">Jadwal</Label><Input id="na" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className="w-56" /></div>
          <Button className="ml-auto" disabled={busy === 'new' || !utasValid(parts)} onClick={() => run('new', async () => {
            await api('/posts', { method: 'POST', body: { accountId, ...splitUtas(parts), topic, scheduleAt: fromLocalInput(at) } });
            setParts(['']); setTopic(''); setAt('');
            toast.success('Draf disimpan, menunggu pemeriksaan');
            onSaved();
          })}><Plus />Simpan draf</Button>
        </div>
      </CardContent>
    </Card>
  );
}

function ScoreRow({ label, s }: { label: string; s?: Score }) {
  if (!s) return null;
  const t = s.skor >= 70 ? 'ok' : s.skor >= 60 ? 'warn' : 'err';
  return (
    <li className="flex flex-col gap-0.5">
      <span className="flex items-center gap-2"><Pill t={t}>{label} {s.skor}</Pill></span>
      {s.catatan ? <span className="text-xs text-muted-foreground">{s.catatan}</span> : null}
    </li>
  );
}

function PostCard({ p, dryRun, onChange }: { p: PostJ; dryRun: boolean; onChange: () => void }) {
  const r = (p.review || null) as Review | null;
  const st = STATUS[p.status] || { label: p.status, t: 'muted' as const };
  const [editing, setEditing] = useState(false);
  const [parts, setParts] = useState<string[]>([p.text, ...(p.replies || [])]);
  const [topic, setTopic] = useState(p.topic);
  const [at, setAt] = useState(toLocalInput(p.scheduleAt));
  const { busy, run } = useAction();
  const act = (key: string, path: string, body: unknown, msg: string) => run(key, async () => {
    await api(path, { method: 'POST', body }); toast.success(msg); onChange();
  });

  return (
    <Card className="py-4">
      <CardContent className="flex flex-col gap-3 px-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Pill t={st.t}>{st.label}</Pill>
          <span>{fmtTime(p.scheduleAt)}</span>
          {p.topic ? <Pill t="info">#{p.topic}</Pill> : null}
          <span>{p.source === 'plan' ? `dari rencana${p.slot ? ` · ${p.slot.tipe} · ${p.slot.rumus}` : ''}` : 'ditulis manual'}</span>
          {p.checkedAt ? <span>diperiksa {ago(p.checkedAt)}</span> : null}
          {p.postUrl ? <a className="inline-flex items-center gap-1 underline" href={p.postUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-3" />lihat</a> : null}
        </div>

        {editing ? (
          <div className="flex flex-col gap-2">
            <UtasEditor parts={parts} onChange={setParts} />
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1"><Label htmlFor={`t${p.id}`}>Topic tag</Label><Input id={`t${p.id}`} value={topic} onChange={(e) => setTopic(e.target.value)} className="w-48" /></div>
              <div className="flex flex-col gap-1"><Label htmlFor={`a${p.id}`}>Jadwal</Label><Input id={`a${p.id}`} type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className="w-56" /></div>
              <Button size="sm" className="ml-auto" disabled={busy === 'save' || !utasValid(parts)} onClick={() => run('save', async () => {
                await api(`/posts/${p.id}`, { method: 'PUT', body: { ...splitUtas(parts), topic, scheduleAt: fromLocalInput(at) } });
                toast.success('Disimpan, akan diperiksa ulang'); setEditing(false); onChange();
              })}><Check />Simpan</Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Batal</Button>
            </div>
          </div>
        ) : <UtasView parts={[p.text, ...(p.replies || [])]} />}
        {p.slot?.kerangka ? (
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">Kerangka cerita (Story Spine)</summary>
            <ol className="mt-1 list-decimal pl-5">{p.slot.kerangka.split(' / ').map((k, i) => <li key={i}>{k}</li>)}</ol>
          </details>
        ) : null}

        {p.status === 'revision' && p.revision ? (
          <div className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
            <p className="text-xs font-semibold">Revisi dari AI (menunggu persetujuan):</p>
            <UtasView parts={[p.revision, ...(p.revisionReplies || [])]} tone="revision" />
            <div className="flex gap-2">
              <Button size="sm" disabled={!!busy} onClick={() => act('acc', `/posts/${p.id}/revision`, { action: 'accept' }, 'Revisi dipakai, diperiksa ulang')}><Check />Pakai revisi</Button>
              <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act('rej', `/posts/${p.id}/revision`, { action: 'reject' }, 'Revisi ditolak, silakan edit sendiri')}><X />Tolak</Button>
            </div>
          </div>
        ) : null}

        {r ? (
          <div className="flex flex-col gap-2 text-sm">
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <ScoreRow label="Cerita" s={r.cerita} />
              <ScoreRow label="Plan" s={r.plan} />
              <ScoreRow label="Viral" s={r.viral} />
              <ScoreRow label="Audit" s={r.audit} />
            </ul>
            {r.lint?.gagal?.length ? <p className="text-xs text-destructive">Lint gagal: {r.lint.gagal.join(' · ')}</p> : null}
            {r.lint?.awas?.length ? <p className="text-xs text-muted-foreground">Catatan: {r.lint.awas.join(' · ')}</p> : null}
          </div>
        ) : null}
        {p.error ? <p className="text-xs text-destructive">{p.error}</p> : null}

        <div className="flex flex-wrap gap-1.5">
          {p.status === 'ready' && dryRun ? (
            <Button size="sm" disabled={!!busy} onClick={() => act('ok', `/posts/${p.id}/approve`, {}, 'Dikirim ke jadwal Repliz')}><Send />Setujui &amp; jadwalkan</Button>
          ) : null}
          {p.status !== 'published' && p.status !== 'scheduled' ? (
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act('chk', `/posts/${p.id}/check`, {}, 'Pemeriksaan selesai')}><RefreshCw />{busy === 'chk' ? 'Memeriksa…' : 'Periksa sekarang'}</Button>
          ) : null}
          {!['published', 'scheduled'].includes(p.status) ? (
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => act('rw', `/posts/${p.id}/rewrite`, {}, 'Utas HEIA siap, cek revisinya')}><Sparkles />{busy === 'rw' ? 'Menulis…' : 'Tulis ulang (HEIA)'}</Button>
          ) : null}
          {p.status !== 'published' ? <Button size="sm" variant="ghost" onClick={() => setEditing((e) => !e)}><Pencil />Edit</Button> : null}
          <Button size="sm" variant="ghost" className="text-destructive" disabled={!!busy} onClick={() => {
            if (!confirm(p.status === 'scheduled' ? 'Hapus postingan ini? Jadwalnya di Repliz juga dibatalkan.' : 'Hapus draf ini?')) return;
            void run('del', async () => { await api(`/posts/${p.id}`, { method: 'DELETE' }); toast.success('Dihapus'); onChange(); });
          }}><Trash2 />Hapus</Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Reports({ studio }: { studio?: Studio }) {
  if (!studio) return null;
  const audit = studio.audit?.data as Record<string, unknown> | undefined;
  const viral = studio.viral?.data as Record<string, unknown> | undefined;
  const plan = studio.plan?.data as { ringkasan?: string; slot?: Array<Record<string, string>> } | undefined;
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="py-4">
        <CardHeader className="px-4"><CardTitle className="text-base">Audit (threads-audit)</CardTitle><CardDescription>{studio.audit ? `${ago(studio.audit.createdAt)} · ${String(audit?.n ?? 0)} postingan` : 'belum ada'}</CardDescription></CardHeader>
        {audit ? (
          <CardContent className="flex flex-col gap-2 px-4 text-sm">
            {audit.ringkasan ? <p>{String(audit.ringkasan)}</p> : null}
            {audit.stop ? <p><b>STOP:</b> {String(audit.stop)}</p> : null}
            {audit.perbanyak ? <p><b>PERBANYAK:</b> {String(audit.perbanyak)}</p> : null}
            <ul className="list-disc pl-5 text-xs text-muted-foreground">{list(audit.temuan).map((t, i) => <li key={i}>{t}</li>)}</ul>
          </CardContent>
        ) : null}
      </Card>
      <Card className="py-4">
        <CardHeader className="px-4"><CardTitle className="text-base">Riset viral (threads-viral)</CardTitle><CardDescription>{studio.viral ? `${ago(studio.viral.createdAt)} · ${String(viral?.n ?? 0)} postingan niche` : 'belum ada'}</CardDescription></CardHeader>
        {viral ? (
          <CardContent className="flex flex-col gap-2 px-4 text-sm">
            {viral.ringkasan ? <p>{String(viral.ringkasan)}</p> : null}
            {list(viral.rumus).length ? <p><b>Rumus dominan:</b> {list(viral.rumus).join(' · ')}</p> : null}
            <ul className="list-disc pl-5 text-xs text-muted-foreground">{list(viral.pola).map((t, i) => <li key={i}>{t}</li>)}</ul>
            {list(viral.hookUntukmu).length ? <div><b className="text-xs">Baris pertama untukmu:</b><ul className="list-disc pl-5 text-xs">{list(viral.hookUntukmu).map((t, i) => <li key={i}>{t}</li>)}</ul></div> : null}
          </CardContent>
        ) : null}
      </Card>
      <Card className="py-4">
        <CardHeader className="px-4"><CardTitle className="text-base">Rencana (threads-plan)</CardTitle><CardDescription>{studio.plan ? ago(studio.plan.createdAt) : 'belum ada'}</CardDescription></CardHeader>
        {plan ? (
          <CardContent className="flex flex-col gap-2 px-4 text-sm">
            {plan.ringkasan ? <p>{plan.ringkasan}</p> : null}
            <ul className="flex flex-col gap-1 text-xs">
              {(plan.slot || []).map((s, i) => <li key={i}><b>{s.hari} {s.jam}</b> · {s.tipe} · {s.rumus}<br /><span className="text-muted-foreground">{s.sudut}</span></li>)}
            </ul>
          </CardContent>
        ) : null}
      </Card>
    </div>
  );
}
