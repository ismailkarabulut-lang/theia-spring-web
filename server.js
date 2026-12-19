/**
 * Theia Web · Olay Günlüğü ucu
 * Gerçek kaynaklar: ~/.hermes/logs/*.log (son 24 saat) + systemd --user servis durumu.
 * Uydurma sayı üretmez: kaynak okunamazsa "okunamadı" der.
 */
import express from 'express';
import fs from 'fs';
import http from 'http';
import net from 'net';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';

const execFileP = promisify(execFile);
// Uygulama kökü: paketlendiğinde (asar) cwd farklı olur, __dirname her zaman doğru.
const KOK = path.dirname(fileURLToPath(import.meta.url));
// Yazılabilir veri klasörü: pakette asar salt-okunur, Electron kendi veri klasörünü verir.
const VERI_DIR = process.env.THEIA_DATA_DIR || path.join(KOK, 'data');
const PORT = Number(process.env.THEIA_WEB_PORT || 8791);
const LOG_DIR = path.join(process.env.HOME || '/home/ismail', '.hermes', 'logs');
const MAX_FILES = 10;
const MAX_BYTES = 256 * 1024;      // dosya başına son 256 KB
const PENCERE_MS = 24 * 3600 * 1000;
const SERVISLER = ['hermes-gateway', 'theia-nabiz', 'tasarim-dili'];   // pano (8780) 15.11: ölü referans, birim yok

const TS_RE = /(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/;

function sonBaytlar(dosya, n) {
  const fd = fs.openSync(dosya, 'r');
  try {
    const boy = fs.fstatSync(fd).size;
    const bas = Math.max(0, boy - n);
    const buf = Buffer.alloc(boy - bas);
    fs.readSync(fd, buf, 0, buf.length, bas);
    return buf.toString('utf8');
  } finally {
    fs.closeSync(fd);
  }
}

const DEVAM_RE = /^(\s*Traceback|\s*The above exception|\s*File "|\s{2,}|\^+$)/;

function sinifla(satir) {
  if (DEVAM_RE.test(satir)) return null;                  // traceback devam satırı: ayrı olay sayılmaz
  if (/\b(CRITICAL|FATAL|Exception|Error|HATA)\b/i.test(satir)) return 'bad';
  if (/\b(WARN|WARNING|UYARI)\b/i.test(satir)) return 'warn';
  return null;
}

/** Aynı hatanın tekrarını gruplamak için imza: sayı/id/yol/zaman gürültüsü atılır. */
function imza(satir) {
  return satir
    .replace(TS_RE, '')
    .replace(/0x[0-9a-f]+/gi, '0x…')
    .replace(/\b[0-9a-f]{8,}\b/gi, '…')
    .replace(/\/\S+/g, '/…')
    .replace(/\b\d+\b/g, 'N')
    .replace(/\s+/g, ' ')
    .replace(/^[^A-Za-zÇĞİÖŞÜçğıöşü]+/, '')
    .replace(/^N[\s,;:]+/, '')
    .trim()
    .slice(0, 120);
}

function olaylariTopla() {
  if (!fs.existsSync(LOG_DIR)) return { hata: 'log klasörü yok', olaylar: [] };
  const dosyalar = fs.readdirSync(LOG_DIR)
    .filter((f) => f.endsWith('.log'))
    .map((f) => {
      const p = path.join(LOG_DIR, f);
      try { return { ad: f, yol: p, mtime: fs.statSync(p).mtimeMs, boy: fs.statSync(p).size }; }
      catch { return null; }
    })
    .filter(Boolean)
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, MAX_FILES);

  const simdi = Date.now();
  const olaylar = [];
  for (const d of dosyalar) {
    let metin = '';
    try { metin = sonBaytlar(d.yol, MAX_BYTES); } catch { continue; }
    for (const satir of metin.split('\n')) {
      if (!satir.trim()) continue;
      const seviye = sinifla(satir);
      if (!seviye) continue;
      const m = satir.match(TS_RE);
      let ts = d.mtime;
      if (m) {
        const t = Date.parse(`${m[1]}T${m[2]}`);
        if (!Number.isNaN(t)) ts = t;
      }
      if (simdi - ts > PENCERE_MS) continue;
      olaylar.push({
        ts: new Date(ts).toISOString(),
        seviye,
        kaynak: d.ad,
        mesaj: satir.replace(TS_RE, '').trim().slice(0, 300),
      });
    }
  }
  olaylar.sort((a, b) => (a.ts < b.ts ? 1 : -1));

  // gruplama: imza + seviye + kaynak
  const grup = new Map();
  for (const o of olaylar) {
    const k = `${o.seviye}|${o.kaynak}|${imza(o.mesaj)}`;
    const g = grup.get(k);
    if (g) { g.adet += 1; if (o.ts > g.son) g.son = o.ts; }
    else grup.set(k, { imza: imza(o.mesaj), seviye: o.seviye, kaynak: o.kaynak, adet: 1, son: o.ts, ornek: o.mesaj });
  }
  const gruplar = [...grup.values()].sort((a, b) => b.adet - a.adet).slice(0, 20);
  return { olaylar, gruplar };
}

async function servisDurumlari() {
  const cikti = [];
  for (const ad of SERVISLER) {
    try {
      const { stdout } = await execFileP('systemctl', ['--user', 'is-active', ad], { timeout: 4000 });
      cikti.push({ ad, durum: stdout.trim() || 'bilinmiyor' });
    } catch (e) {
      cikti.push({ ad, durum: (e.stdout || '').trim() || 'yok' });
    }
  }
  return cikti;
}

const app = express();
app.use(express.json({ limit: '20mb' }));

/* ---- ERİŞİM SAYACI (09.12, kırpma ölçümü — 14 gün) -------------------------
   Yalnız YOL + SAYI tutulur: IP, gövde, kimlik, saat yazılmaz.
   data/erisim-sayac.json: { "<METOT> <normalize yol>": sayı }
   Ömür: 14 gün; sonra okunur ve silinir (yeni servis/parça değil, geçici ölçüm). */
const SAYAC_DOSYA = path.join(KOK, 'data', 'erisim-sayac.json');
let ERISIM = {};
try {
  if (fs.existsSync(SAYAC_DOSYA)) ERISIM = JSON.parse(fs.readFileSync(SAYAC_DOSYA, 'utf8')) || {};
} catch { ERISIM = {}; }
function sayacYaz() {
  try {
    fs.mkdirSync(path.dirname(SAYAC_DOSYA), { recursive: true });
    fs.writeFileSync(SAYAC_DOSYA, JSON.stringify(ERISIM, null, 1));
  } catch { /* yazamazsa sessiz geç — ölçüm sunucuyu düşürmesin */ }
}
function yolNorm(p) {
  return String(p).split('?')[0].replace(/\/[0-9a-f]{8,}/gi, '/:id').replace(/\/\d+/g, '/:n');
}
app.use((req, _res, next) => {
  try { const k = req.method + ' ' + yolNorm(req.path); ERISIM[k] = (ERISIM[k] || 0) + 1; } catch { /* yut */ }
  next();
});
setInterval(sayacYaz, 60000).unref();
process.on('exit', sayacYaz);
process.on('SIGTERM', () => { sayacYaz(); process.exit(0); });
/* -------------------------------------------------------------------------- */

/* ---- gateway anahtarı: ~/.hermes/.env içinden, hiçbir yere yazdırılmaz ---- */
function gatewayAnahtari() {
  try {
    const env = fs.readFileSync(path.join(process.env.HOME || '/home/ismail', '.hermes', '.env'), 'utf8');
    const m = env.match(/^API_SERVER_KEY=(.*)$/m);
    return m ? m[1].trim() : null;
  } catch { return null; }
}
const GW_KEY = gatewayAnahtari();

/* Danışman gateway'den DEĞİL doğrudan sağlayıcıdan konuşur: gateway her isteğe kendi ajan
   sistem promptunu (SOUL + hafıza + skill dizini) ekliyor, 5,7k'lık kanıt paketi 40k+ token'a
   çıkıyor ve cevap 180 sn'de 600 karakterde kalıyordu (ölçüldü 10.12, iki koşu).
   Doğrudan çağrı: aynı soru 2,6 sn / 1051 kr. */
function danisanAnahtari(ad = 'DEEPSEEK_API_KEY') {
  try {
    const env = fs.readFileSync(path.join(process.env.HOME || '/home/ismail', '.hermes', '.env'), 'utf8');
    const m = env.match(new RegExp('^' + ad + '=(.*)$', 'm'));
    return m ? m[1].trim() : null;
  } catch { return null; }
}
/* 12.12: sağlayıcı model adından seçilir — "grok-*" ise xAI (api.x.ai/v1, OpenAI uyumlu),
   değilse DeepSeek. Grok for Builders kapsamındaki Ultra aynı anahtarla API veriyor. */
const DANISAN_MODEL = process.env.DANISAN_MODEL || 'deepseek-chat';
const DANISAN_GROK = DANISAN_MODEL.toLowerCase().startsWith('grok');
const DANISAN_KEY = danisanAnahtari(DANISAN_GROK ? 'XAI_API_KEY' : 'DEEPSEEK_API_KEY');
const DANISAN_API = DANISAN_GROK
  ? 'https://api.x.ai/v1/chat/completions'
  : 'https://api.deepseek.com/v1/chat/completions';
const GW_URL = 'http://127.0.0.1:8642/v1/responses';

/* ---- gerçek sistem ölçümü: /proc/cpuinfo + /sys/class/thermal ---- */
function sistemOlcumu() {
  const out = { cekirdek: 0, mhz_ort: null, sicaklik_c: null, yuk: null, uptime_s: null };
  try {
    const cpuinfo = fs.readFileSync('/proc/cpuinfo', 'utf8');
    const mhz = [...cpuinfo.matchAll(/^cpu MHz\s*:\s*([\d.]+)/gm)].map((m) => Number(m[1]));
    out.cekirdek = (cpuinfo.match(/^processor\s*:/gm) || []).length;
    out.mhz_dizi = mhz.map((v) => Math.round(v));
    if (mhz.length) {
      out.mhz_ort = Math.round((mhz.reduce((a, b) => a + b, 0) / mhz.length) * 10) / 10;
      out.mhz_max = Math.round(Math.max(...mhz));
    }
  } catch {}
  try {
    const yuk = fs.readFileSync('/proc/loadavg', 'utf8').trim().split(/\s+/);
    out.yuk = { bir: Number(yuk[0]), bes: Number(yuk[1]), onbes: Number(yuk[2]) };
  } catch {}
  try {
    const z = fs.readdirSync('/sys/class/thermal').filter((f) => f.startsWith('thermal_zone'));
    const degerler = z.map((f) => {
      try { return Number(fs.readFileSync(`/sys/class/thermal/${f}/temp`, 'utf8').trim()) / 1000; }
      catch { return null; }
    }).filter((v) => v !== null && v > 0);
    if (degerler.length) out.sicaklik_c = Math.round(Math.max(...degerler) * 10) / 10;
  } catch {}
  try { out.uptime_s = Math.round(fs.readFileSync('/proc/uptime', 'utf8').split(' ')[0] | 0); } catch {}
  return out;
}

/* ---- persona snapshot: ~/bilissel-takip/persona_latest.json (bt üretir) ---- */
const PERSONA_DOSYA = path.join(process.env.HOME || '/home/ismail', 'bilissel-takip', 'persona_latest.json');

app.get('/api/persona', (_req, res) => {
  try {
    const st = fs.statSync(PERSONA_DOSYA);
    const d = JSON.parse(fs.readFileSync(PERSONA_DOSYA, 'utf8'));
    res.json({
      ...d,
      dosya: PERSONA_DOSYA,
      yazildi: st.mtime.toISOString(),
      yasGun: Math.floor((Date.now() - st.mtimeMs) / 86400000),
    });
  } catch (e) {
    res.status(503).json({ hata: `persona snapshot okunamadı: ${e?.message || e}`, dosya: PERSONA_DOSYA });
  }
});

app.get('/api/sistem', (_req, res) => {
  res.json({ generatedAt: new Date().toISOString(), kaynak: '/proc/cpuinfo · /proc/loadavg · /sys/class/thermal', ...sistemOlcumu() });
});

/* ---- gerçek sohbet: Hermes gateway /v1/responses köprüsü ---- */
/* ---- sohbet + arşiv: gateway oturum API'si (kalıcı, tarayıcıdan bağımsız) ---- */
const GW_API = 'http://127.0.0.1:8642';

async function gw(yol, secenek = {}) {
  if (!GW_KEY) throw new Error('gateway anahtarı yok (~/.hermes/.env API_SERVER_KEY)');
  const r = await fetch(`${GW_API}${yol}`, {
    ...secenek,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${GW_KEY}`,
      ...(secenek.headers || {}),
    },
    signal: AbortSignal.timeout(secenek.timeout || 300000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.error?.message || `gateway HTTP ${r.status}`);
  return d;
}

// ARŞİV: oturum listesi — kaynak state.db, tarayıcı verisi silinse de durur
app.get('/api/oturumlar', async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 60, 200);
    const offset = Number(req.query.offset) || 0;
    const d = await gw(`/api/sessions?limit=${limit}&offset=${offset}`, { timeout: 20000 });
    const oturumlar = (d.data || []).map((s) => ({
      id: s.id,
      baslik: s.title || '(başlıksız)',
      mesaj: s.message_count || 0,
      baslangic: s.started_at ? new Date(s.started_at * 1000).toISOString() : null,
      kaynak: s.source || null,
      model: s.model || null,
    }));
    res.json({ var_daha: !!d.has_more, oturumlar });
  } catch (e) {
    res.status(502).json({ hata: `arşiv okunamadı: ${e.message}` });
  }
});

// ARŞİV: tek oturumun tam transkripti (kırpma yok)
app.get('/api/oturum/:id', async (req, res) => {
  try {
    const d = await gw(`/api/sessions/${encodeURIComponent(req.params.id)}/messages?limit=1000`, { timeout: 60000 });
    const ham = d.data || [];
    const mesajlar = ham
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({
        rol: m.role,
        metin: typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? ''),
        ts: m.timestamp || null,
        arac: (m.tool_calls || [])
          .map((c) => c?.function?.name || c?.name || c?.tool || '')
          .filter(Boolean),
      }))
      .filter((m) => m.metin.trim());   /* metni boş araç mesajları gösterilmez: sohbette
                                           boş balon olarak yer kaplıyorlardı (29.11 ölçümü:
                                           92 mesajın 55'i böyleydi) */
    res.json({ id: req.params.id, toplam: ham.length, mesajlar });
  } catch (e) {
    res.status(502).json({ hata: `oturum okunamadı: ${e.message}` });
  }
});

// SOHBET: oturum sabit — her mesaj yeni oturum AÇMAZ
app.post('/api/sohbet', async (req, res) => {
  const mesaj = String(req.body?.mesaj || '').trim();
  if (!mesaj) return res.status(400).json({ hata: 'mesaj boş' });
  const basla = Date.now();
  try {
    let oturumId = String(req.body?.oturumId || '').trim();
    let yeniOturum = false;
    if (!oturumId) {
      const y = await gw('/api/sessions', {
        method: 'POST',
        body: JSON.stringify({ title: mesaj.slice(0, 60) }),
        timeout: 20000,
      });
      oturumId = y?.session?.id;
      if (!oturumId) throw new Error('oturum açılamadı');
      yeniOturum = true;
    }
    const c = await gw(`/api/sessions/${encodeURIComponent(oturumId)}/chat`, {
      method: 'POST',
      body: JSON.stringify({ message: mesaj }),
      timeout: 300000,
    });
    res.json({
      cevap: c?.message?.content || '(boş yanıt)',
      oturumId,
      yeniOturum,
      sureMs: Date.now() - basla,
      token: c?.usage || null,
    });
  } catch (e) {
    res.status(502).json({ hata: `sohbet: ${e.message}` });
  }
});

/* ---- DANIŞMAN (İç Ses): kanıt paketi + tek çağrı ----
   Hâkim araç kullanmaz. Kanıt paketi burada, deterministik olarak toplanır (DURUM, servisler,
   erişim sayacı, kod satırları); model yalnız elindeki kanıtı tartar ve yazar.
   Ölçüldü 10.12: oturum/ajan yolu (araçlı) 195-420 sn sürüyordu, iki koşu 7+ dakikada cevap bile
   üretmedi. Bu yol 15-40 sn'de bitiyor ve süre modelin tur sayısına bağlı değil. */
const DANISAN_PROMPT = path.join(KOK, 'danisan-prompt.md');
const DANISAN_GECMIS = path.join(VERI_DIR, 'danisan-gecmis.jsonl');

function danisanPromptMetni() {
  return fs.readFileSync(DANISAN_PROMPT, 'utf8').trim();
}

function satirSay(dizin, uzantilar = ['.ts', '.tsx', '.js', '.jsx']) {
  let dosya = 0, satir = 0;
  const gez = (d) => {
    let girisler = [];
    try { girisler = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const g of girisler) {
      const yol = path.join(d, g.name);
      if (g.isDirectory()) { if (!['node_modules', 'dist', 'build', '.git'].includes(g.name)) gez(yol); }
      else if (uzantilar.includes(path.extname(g.name))) {
        try { satir += fs.readFileSync(yol, 'utf8').split('\n').length; dosya += 1; } catch { /* atla */ }
      }
    }
  };
  gez(dizin);
  return { dosya, satir };
}

/* Kanıt paketi: her satır ölçülmüş; ölçülemeyen "okunamadı" diye yazılır. */
async function danisanKanitPaketi() {
  const p = [];
  p.push(`Ölçüm zamanı: ${new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}`);

  try {
    const durum = fs.readFileSync(path.join(process.env.HOME || '/home/ismail', 'bilissel-takip', 'DURUM.md'), 'utf8').trim();
    p.push(`--- DURUM.md (tek kaynak, tam metin) ---\n${durum}`);
  } catch { p.push('--- DURUM.md ---\nokunamadı'); }

  try {
    const { stdout } = await execFileP('systemctl', ['--user', 'list-units', '--state=active', '--type=service', '--no-legend'], { timeout: 8000 });
    const birimler = stdout.split('\n').map((s) => s.trim().split(/\s+/)[0]).filter((s) => s && /^(hermes|theia|tailnet|stt|tasarim|cord)/.test(s));
    p.push(`--- ayakta olan birimler (${birimler.length}) ---\n${birimler.join(' · ')}`);
  } catch { p.push('--- servisler ---\nokunamadı'); }

  try {
    const sayac = JSON.parse(fs.readFileSync(path.join(VERI_DIR, 'erisim-sayac.json'), 'utf8'));
    const toplam = Object.values(sayac).reduce((a, b) => a + b, 0);
    const ilk = Object.entries(sayac).sort((a, b) => b[1] - a[1]).slice(0, 10)
      .map(([k, v]) => `${k}=${v}`).join(' · ');
    p.push(`--- erişim sayacı (toplam ${toplam} tık, en çok 10) ---\n${ilk}`);
  } catch { p.push('--- erişim sayacı ---\nokunamadı'); }

  const kok = satirSay(path.join(KOK, 'src'));
  let sunucuSatir = 0;
  try { sunucuSatir = fs.readFileSync(path.join(KOK, 'server.js'), 'utf8').split('\n').length; } catch { /* yok */ }
  p.push(`--- kod ---\nsrc: ${kok.dosya} dosya / ${kok.satir} satır · server.js: ${sunucuSatir} satır`);

  const tarih = p.join('\n\n');
  if (tarih.length > 14000) return tarih.slice(0, 14000) + '\n…(kanıt paketi kırpıldı)';
  return tarih;
}

/* Geçmiş: son birkaç soru-cevap kanıt paketine eklenir ki süreklilik gerçek olsun.
   Kesilmiş (yarim) ve araç çağrısı metni taşıyan kayıtlar hatırlatılmaz. */
function danisanGecmisBlogu(adet = 4, simdikiSoru = '') {
  try {
    if (!fs.existsSync(DANISAN_GECMIS)) return { metin: '', adet: 0 };
    const satirlar = fs.readFileSync(DANISAN_GECMIS, 'utf8').split('\n').filter(Boolean);
    const secilen = [];
    for (let i = satirlar.length - 1; i >= 0 && secilen.length < adet; i--) {
      let k;
      try { k = JSON.parse(satirlar[i]); } catch { continue; }
      if (!k || !k.soru || !k.cevap || k.yarim) continue;
      if (/DSML/.test(k.cevap)) continue;
      if (k.soru.trim() === simdikiSoru.trim()) continue;
      if (secilen.some((s) => s.soru === k.soru)) continue;
      secilen.push(k);
    }
    if (!secilen.length) return { metin: '', adet: 0 };
    const kes = (s, n) => (s.length > n ? s.slice(0, n).trimEnd() + ' …' : s);
    const metin = secilen.reverse().map((k) => `S: ${kes(k.soru, 300)}\nC: ${kes(k.cevap.trim(), 700)}`).join('\n\n');
    return { metin, adet: secilen.length };
  } catch { return { metin: '', adet: 0 }; }
}

app.get('/api/danisan/gecmis', (_req, res) => {
  try {
    if (!fs.existsSync(DANISAN_GECMIS)) return res.json({ kayitlar: [] });
    const satirlar = fs.readFileSync(DANISAN_GECMIS, 'utf8').split('\n').filter(Boolean).slice(-60);
    const kayitlar = satirlar.map((s) => { try { return JSON.parse(s); } catch { return null; } }).filter(Boolean).reverse();
    const tekil = Array.from(new Map(kayitlar.map((k) => [k.soru, k])).values());
    res.json({ kayitlar: tekil.slice(0, 12), adet: kayitlar.length });
  } catch (e) {
    res.status(500).json({ hata: `geçmiş okunamadı: ${e.message}` });
  }
});

app.post('/api/danisan', async (req, res) => {
  const soru = String(req.body?.soru || '').trim();
  if (!soru) return res.status(400).json({ hata: 'soru boş' });

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.on('error', () => { /* soket gitti: akış sürer, cevap yine kaydedilir */ });
  const yaz = (ad, veri) => {
    if (res.writableEnded || res.destroyed) return;
    try { res.write(`event: ${ad}\ndata: ${JSON.stringify(veri)}\n\n`); } catch { /* kapanmış */ }
  };
  const basla = Date.now();
  const iz = (n, ek = '') => console.log(`[danisan] ${n} ${Date.now() - basla}ms ${ek}`);

  let sonMetin = '';
  let token = 0;
  // sağlayıcı bitiş işareti ([DONE] ya da finish_reason) görülmeden akış kapanırsa cevap YARIM sayılır
  let bitisGoruldu = false;
  let bosalt = null;
  const durdur = new AbortController();
  const bekci = setTimeout(() => durdur.abort(), 180000);
  res.on('close', () => { if (!res.writableEnded) { iz('istemci-ayrildi'); durdur.abort(); } });

  try {
    const kanit = await danisanKanitPaketi();
    yaz('adim', { adim: 1, ne: 'kanıt paketi', detay: `${kanit.length} kr · DURUM · servisler · sayaç · kod` });
    iz('kanit-hazir', `${kanit.length}kr`);

    const gecmis = danisanGecmisBlogu(4, soru);
    const kanitTam = gecmis.adet
      ? `${kanit}\n\n--- ÖNCEKİ SORULAR (gerçek geçmiş · danisan-gecmis.jsonl · ${gecmis.adet} kayıt) ---\n${gecmis.metin}`
      : `${kanit}\n\n--- ÖNCEKİ SORULAR ---\n(yok: bu ilk soru)`;
    yaz('adim', { adim: 2, ne: 'geçmiş', detay: gecmis.adet ? `${gecmis.adet} önceki soru yüklendi` : 'önceki soru yok' });

    if (!DANISAN_KEY) throw new Error('sağlayıcı anahtarı yok (~/.hermes/.env DEEPSEEK_API_KEY)');
    const r = await fetch(DANISAN_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${DANISAN_KEY}` },
      body: JSON.stringify({
        model: DANISAN_MODEL,
        stream: true,
        stream_options: { include_usage: true },
        max_tokens: 1200,
        messages: [
          { role: 'system', content: danisanPromptMetni() },
          { role: 'user', content: `KANIT PAKETİ (sunucuda ölçüldü, uydurma yok):\n\n${kanitTam}\n\nPATRON'UN SORUSU:\n${soru}` },
        ],
      }),
      signal: durdur.signal,
    });
    if (!r.ok || !r.body) {
      const h = await r.json().catch(() => ({}));
      throw new Error(h?.error?.message || `gateway HTTP ${r.status}`);
    }
    yaz('adim', { adim: 3, ne: 'hâkim', detay: 'kanıt tartılıyor' });

    const okuyucu = r.body.getReader();
    const cozucu = new TextDecoder();
    let tampon = '';
    for (;;) {
      const { value, done } = await okuyucu.read();
      if (done) break;
      tampon += cozucu.decode(value, { stream: true });
      const bloklar = tampon.split('\n\n');
      tampon = bloklar.pop() || '';
      for (const blok of bloklar) {
        const veriSatiri = blok.split('\n').find((x) => x.startsWith('data: '));
        if (!veriSatiri) continue;
        const govde = veriSatiri.slice(6).trim();
        if (govde === '[DONE]') {
          // iş bitti: döngüden ÇIK. Kalan varsa 300ms içinde okunur (usage bloğu geç gelebiliyor),
          // sonra okuyucu kapatılır — soket açık kalsa da istek 180 sn asılı kalmaz.
          bitisGoruldu = true;
          if (!bosalt) bosalt = setTimeout(() => { okuyucu.cancel().catch(() => {}); }, 300);
          break;
        }
        let v = {};
        try { v = JSON.parse(govde); } catch { continue; }
        const secim = (v.choices || [])[0] || {};
        const parca = secim.delta?.content || '';
        if (parca) { sonMetin += parca; yaz('cevap', { parca }); }
        if (v.usage?.total_tokens) token = Number(v.usage.total_tokens) || 0;
        if (secim.finish_reason) {
          bitisGoruldu = true; // finish_reason geldiyse model işini bitirmiş
          if (!bosalt) bosalt = setTimeout(() => { okuyucu.cancel().catch(() => {}); }, 300);
        }
      }
    }
    if (bitisGoruldu) iz('bitti', `${sonMetin.length}kr · ${token}tk`);
  } catch (e) {
    if (bitisGoruldu) {
      iz('bitti-gec', `${sonMetin.length}kr · ${token}tk · kapanış: ${e.message}`); // iş bitti, kuyruk hatası önemsiz
    } else {
      const kesik = durdur.signal.aborted;
      iz(kesik ? 'akis-kesildi' : 'hata', `${e.message} · ${sonMetin.length}kr`);
      yaz('hata', { mesaj: kesik ? 'akış kesildi (istemci ayrıldı ya da süre aşıldı)' : `danışman: ${e.message}` });
    }
  } finally {
    clearTimeout(bekci);
    if (bosalt) clearTimeout(bosalt);
  }

  const kayit = { soru, cevap: sonMetin, token, sure: Math.round((Date.now() - basla) / 100) / 10, ts: new Date().toISOString() };
  if (!bitisGoruldu && sonMetin.trim()) kayit.yarim = true; // sağlayıcı bitiş işareti yoktu: cevap kesilmiş olabilir
  try {
    if (sonMetin.trim()) {
      fs.mkdirSync(path.dirname(DANISAN_GECMIS), { recursive: true });
      fs.appendFileSync(DANISAN_GECMIS, JSON.stringify(kayit) + '\n');
      iz('gecmise-yazildi', `${kayit.cevap.length}kr`);
    }
  } catch { /* geçmiş yazılamazsa cevap yine gider */ }

  yaz('bitti', { token, sure: kayit.sure, parca: sonMetin.length });
  try { res.end(); } catch { /* soket yok */ }
});

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  next();
});

/* ---- harita: taşınmış gezegen konumları (kalıcı, dosyada) ---- */
try { fs.mkdirSync(VERI_DIR, { recursive: true }); } catch { /* var */ }
const KONUM_DOSYA = path.join(VERI_DIR, 'harita-konumlar.json');

function konumlariOku() {
  try { return JSON.parse(fs.readFileSync(KONUM_DOSYA, 'utf8')); } catch { return {}; }
}

app.get('/api/harita/konumlar', (_req, res) => {
  const k = konumlariOku();
  res.json({ konumlar: k, adet: Object.keys(k).length });
});

app.post('/api/harita/konumlar', (req, res) => {
  const id = String(req.body?.id || '').trim();
  const k = req.body?.konum;
  if (!id) return res.status(400).json({ hata: 'id boş' });
  if (!Array.isArray(k) || k.length !== 3 || !k.every((v) => Number.isFinite(v))) {
    return res.status(400).json({ hata: 'konum [x,y,z] sayı dizisi olmalı' });
  }
  const sinir = 300;
  const temiz = k.map((v) => Math.max(-sinir, Math.min(sinir, Number(v))));
  const hepsi = konumlariOku();
  hepsi[id] = temiz;
  try {
    fs.mkdirSync(path.dirname(KONUM_DOSYA), { recursive: true });
    fs.writeFileSync(KONUM_DOSYA, JSON.stringify(hepsi, null, 1));
  } catch (e) {
    return res.status(500).json({ hata: `yazılamadı: ${e.message}` });
  }
  res.json({ tamam: true, id, konum: temiz, adet: Object.keys(hepsi).length });
});

app.post('/api/harita/konumlar/sifirla', (_req, res) => {
  try {
    if (fs.existsSync(KONUM_DOSYA)) fs.unlinkSync(KONUM_DOSYA);
    res.json({ tamam: true, adet: 0 });

  } catch (e) {
    res.status(500).json({ hata: e.message });
  }
});

/* ---- harita süsleri (14.12): süs modu editörü buraya yazar; harita yalnız okur ---- */
const SUS_DOSYA = path.join(VERI_DIR, 'harita-sus.json');
const SUS_KLASOR = path.join(KOK, 'public', 'sus');

function susOku() {
  try {
    const v = JSON.parse(fs.readFileSync(SUS_DOSYA, 'utf8'));
    return Array.isArray(v.ogeler) ? v.ogeler : [];
  } catch { return []; }
}

app.get('/api/harita/sus', (_req, res) => {
  const ogeler = susOku();
  res.json({ ogeler, adet: ogeler.length });
});

app.post('/api/harita/sus', (req, res) => {
  const gelen = req.body && req.body.ogeler;
  if (!Array.isArray(gelen)) return res.status(400).json({ hata: 'ogeler dizisi gerekli' });
  const temiz = gelen.slice(0, 200).map((o) => ({
    id: String((o && o.id) || '').slice(0, 40) || ('s' + Math.random().toString(36).slice(2, 8)),
    dosya: String((o && o.dosya) || '').slice(0, 200),
    x: Number(o && o.x) || 0,
    y: Number(o && o.y) || 0,
    w: Math.max(4, Math.min(4000, Number(o && o.w) || 40)),
    h: Math.max(4, Math.min(4000, Number(o && o.h) || 40)),
  })).filter((o) => o.dosya.startsWith('/') && !o.dosya.includes('..'));
  try {
    fs.mkdirSync(path.dirname(SUS_DOSYA), { recursive: true });
    fs.writeFileSync(SUS_DOSYA, JSON.stringify({ ogeler: temiz }, null, 1));
  } catch (e) { return res.status(500).json({ hata: e.message }); }
  res.json({ tamam: true, adet: temiz.length });
});

/* ---- harita: ada (adacık) konumları — süs modundan taşınır, kokpit okur ---- */
const ADA_DOSYA = path.join(VERI_DIR, 'harita-adalar.json');

function adaKonumOku() {
  try {
    const v = JSON.parse(fs.readFileSync(ADA_DOSYA, 'utf8'));
    return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
  } catch { return {}; }
}

app.get('/api/harita/adalar', (_req, res) => {
  const a = adaKonumOku();
  res.json({ adalar: a, adet: Object.keys(a).length });
});

app.post('/api/harita/adalar', (req, res) => {
  const gelen = req.body && req.body.adalar;
  if (!gelen || typeof gelen !== 'object' || Array.isArray(gelen)) {
    return res.status(400).json({ hata: 'adalar nesnesi gerekli' });
  }
  const sinir = 3000;
  const temiz = {};
  for (const [id, k] of Object.entries(gelen).slice(0, 40)) {
    if (!Array.isArray(k) || k.length !== 2 || !k.every((v) => Number.isFinite(v))) continue;
    temiz[String(id).slice(0, 40)] = k.map((v) => Math.max(-sinir, Math.min(sinir, Math.round(Number(v)))));
  }
  try {
    fs.mkdirSync(path.dirname(ADA_DOSYA), { recursive: true });
    fs.writeFileSync(ADA_DOSYA, JSON.stringify(temiz, null, 1));
  } catch (e) { return res.status(500).json({ hata: e.message }); }
  res.json({ tamam: true, adet: Object.keys(temiz).length });
});

app.post('/api/harita/sus/gorsel', (req, res) => {
  const ad = String((req.body && req.body.ad) || 'gorsel');
  const veri = String((req.body && req.body.veri) || '');
  const m = veri.match(/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,([\s\S]+)$/);
  if (!m) return res.status(400).json({ hata: 'veri data:image/...;base64 olmali' });
  const uzanti = m[1] === 'svg+xml' ? 'svg' : (m[1] === 'jpeg' ? 'jpg' : m[1]);
  const govde = Buffer.from(m[2], 'base64');
  if (govde.length > 12 * 1024 * 1024) return res.status(413).json({ hata: 'gorsel 12 MB ustu' });
  const taban = (ad.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 30) || 'gorsel');
  const dosyaAdi = taban + '-' + Date.now().toString(36) + '.' + uzanti;
  try {
    fs.mkdirSync(SUS_KLASOR, { recursive: true });
    fs.writeFileSync(path.join(SUS_KLASOR, dosyaAdi), govde);
  } catch (e) { return res.status(500).json({ hata: e.message }); }
  res.json({ tamam: true, dosya: '/sus/' + dosyaAdi, bayt: govde.length });
});

app.use('/sus', express.static(SUS_KLASOR));

app.get('/api/olaylar', async (_req, res) => {
  const basla = Date.now();
  const { olaylar, gruplar, hata } = olaylariTopla();
  const servisler = await servisDurumlari();
  const hataSayisi = olaylar.filter((o) => o.seviye === 'bad').length;
  const uyariSayisi = olaylar.filter((o) => o.seviye === 'warn').length;
  res.json({
    generatedAt: new Date().toISOString(),
    kaynak: '~/.hermes/logs/*.log (son 24 saat) + systemctl --user',
    okumaMs: Date.now() - basla,
    ozet: { hata: hataSayisi, uyari: uyariSayisi, servisSayisi: servisler.length },
    hata: hata || null,
    servisler,
    gruplar: gruplar || [],
    olaylar: olaylar.slice(0, 60),
  });
});

// ---- /api/tts — ses hattı (ses-yonlendir.py) ----
// 08.12: ses her uygulamada VoiceStudio'nun o anki varsayılan sesiyle üretilir.
// Kokpit metne etiket eklemez; aylık tavan, hata düşüşü ve motor seçimi script'in içinde.
const SES_SCRIPT = path.join(process.env.HOME || '/home/ismail', '.hermes', 'scripts', 'ses-yonlendir.py');
const SES_TMP = path.join(process.env.HOME || '/home/ismail', '.hermes', 'cache', 'scratch');
// Soğuk açılış payı: VoiceStudio kapalıysa açılış + model yükleme süresi de bu bütçenin içinde.
const SES_ZAMAN_ASIMI = 260000;

app.post('/api/tts', async (req, res) => {
  /* Metne [ALEV]/[ELEVEN]/[EMEL] gibi ses etiketi sokulmaz: işaret temizlenir, böylece
     motor seçimi tek yerden (ses-yonlendir.py → VoiceStudio varsayılan ses) yapılır. */
  const metin = String((req.body && req.body.text) || '')
    .replace(/\[\s*(alev|eleven)\s*\]/gi, '')
    .slice(0, 2000).trim();
  if (!metin) return res.status(400).json({ hata: 'metin yok' });
  fs.mkdirSync(SES_TMP, { recursive: true });
  const damga = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const giris = path.join(SES_TMP, `tts-${damga}.txt`);
  const cikti = path.join(SES_TMP, `tts-${damga}.mp3`);
  try {
    fs.writeFileSync(giris, metin, 'utf8');
    const { stdout } = await execFileP('python3', [SES_SCRIPT, giris, cikti], { timeout: SES_ZAMAN_ASIMI });
    const ses = fs.readFileSync(cikti);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', String(ses.length));
    res.setHeader('X-Ses-Yol', String(stdout || '').trim().slice(0, 60));
    res.end(ses);
  } catch (e) {
    res.status(500).json({ hata: String((e && e.message) || e).slice(0, 200) });
  } finally {
    for (const f of [giris, cikti]) { try { fs.unlinkSync(f); } catch { /* yok say */ } }
  }
});

// ---- /api/stt — ses -> metin (faster-whisper, yerel, ücretsiz) ----
// Gövde: ham ses (audio/webm, audio/wav...). ffmpeg ile 16k mono wav'a çevrilir.
const STT_SCRIPT = path.join(process.env.HOME || '/home/ismail', '.hermes', 'scripts', 'stt.py');
// Kalıcı STT servisi (model bellekte). Yoksa ilk istekte başlatılır.
const STT_SUNUCU = path.join(process.env.HOME || '/home/ismail', '.hermes', 'scripts', 'stt-sunucu.py');
const STT_PORT = 8792;
let sttBasladi = false;

function sttServisiBaslat() {
  if (sttBasladi) return;
  sttBasladi = true;
  try {
    const p = spawn('python3', [STT_SUNUCU], { stdio: 'ignore', detached: false });
    p.on('error', () => { sttBasladi = false; });
    p.on('exit', () => { sttBasladi = false; });
  } catch { sttBasladi = false; }
}

/** kalıcı servise sor; olmazsa script'e düş */
async function sttCoz(wav) {
  sttServisiBaslat();
  for (let i = 0; i < 40; i++) {                    // servis ısınması için ~8 sn bekle
    try {
      const r = await fetch(`http://127.0.0.1:${STT_PORT}/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: fs.readFileSync(wav),
      });
      if (r.ok) return await r.json();
      throw new Error(`STT servisi HTTP ${r.status}`);
    } catch {
      await new Promise((s) => setTimeout(s, 200));
    }
  }
  // yedek yol: tek seferlik script (yavaş ama çalışır)
  const { stdout } = await execFileP('python3', [STT_SCRIPT, wav], { timeout: 300000 });
  return JSON.parse(String(stdout || '{}').trim() || '{}');
}

app.post('/api/stt', express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '30mb' }), async (req, res) => {
  const veri = req.body;
  if (!veri || !veri.length) return res.status(400).json({ hata: 'ses gövdesi boş' });
  fs.mkdirSync(SES_TMP, { recursive: true });
  const damga = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const giris = path.join(SES_TMP, `stt-${damga}.bin`);
  const wav = path.join(SES_TMP, `stt-${damga}.wav`);
  const basla = Date.now();
  try {
    fs.writeFileSync(giris, veri);
    // 16k mono + ses normalizasyonu (mikrofon kazancı düşükse model boğulmasın)
    /* Düşük frekans gümlemesini kes (Patron 19.11 ölçümü: kaydın ilk 1,2 sn'sinde enerji
       <200 Hz'de toplanıyor, konuşma bandı 11 dB altta kalıyor → kelimeler yutuluyor).
       highpass konuşma temelini korur (Patron F0 ~82-115 Hz), altındaki uğultuyu atar. */
    await execFileP('ffmpeg', ['-y', '-ss', '0.15', '-i', giris,
      '-ar', '16000', '-ac', '1',
      '-af', 'highpass=f=75,loudnorm=I=-18:TP=-2:LRA=11',
      '-c:a', 'pcm_s16le', wav], { timeout: 60000 });
    /* TANI: son sesi sakla (üzerine yazılır) — kalite sorununu ölçmek için */
    let seviye = null;
    try {
      fs.copyFileSync(giris, path.join(SES_TMP, 'stt-son.bin'));
      fs.copyFileSync(wav, path.join(SES_TMP, 'stt-son.wav'));
      const v = await execFileP('ffmpeg', ['-hide_banner', '-i', wav, '-af', 'volumedetect', '-f', 'null', '-'], { timeout: 20000 });
      const m1 = /mean_volume:\s*(-?[\d.]+) dB/.exec(v.stderr || '');
      const m2 = /max_volume:\s*(-?[\d.]+) dB/.exec(v.stderr || '');
      if (m1 || m2) seviye = { ort: m1 ? Number(m1[1]) : null, tepe: m2 ? Number(m2[1]) : null };
    } catch { /* tanı bilgisi opsiyonel */ }
    const d = await sttCoz(wav);
    if (d.hata) return res.status(500).json(d);
    res.json({ ...d, ms: Date.now() - basla, bayt: veri.length, seviye });
  } catch (e) {
    res.status(500).json({ hata: String((e && e.message) || e).slice(0, 240) });
  } finally {
    for (const f of [giris, wav]) { try { fs.unlinkSync(f); } catch { /* yok say */ } }
  }
});

// ---- SAHNE — canlı bellek evreni, kokpitten sunulur (Patron 30.11) ----
// Dosyalar yildiz dizininde üretilir (sahne-veri.timer 3 saatte bir, atomik yazım).
// Kopya TUTULMAZ: dist'e kopyalansaydı bayatlardı; tek kaynaktan, ETag ile sunulur.
const SAHNE_KOK = path.join(process.env.HOME || '/home/ismail', 'araclar', 'yildiz');
const sahneden = (ad) => (req, res) => {
  res.set('Cache-Control', 'no-cache');   /* tarayıcı her açılışta tazeliği sorsun; ETag 304 verir */
  res.sendFile(path.join(SAHNE_KOK, ad), (e) => {
    if (e && !res.headersSent) res.status(404).json({ hata: 'sahne dosyası yok: ' + ad });
  });
};
app.get(['/sahne', '/sahne.html'], sahneden('sahne.html'));
app.get('/sahne-veri.json', sahneden('sahne-veri.json'));
app.get('/sahne-bag.json', sahneden('sahne-bag.json'));

/* ═══ /bag/:kimlik — kümenin bellek metinleri (YEREL, 15.12.2026) ═════════════════════
   Kaynak: ~/araclar/yildiz/sahne-bag-metin.json — sahne-veri.py üretir:
     • canlı notlar : bellek.db tam metin
     • arşiv        : 07.12 dışa aktarımının başlığı (70 kr) — tam metinler ~/yedek ile
                      14.12'de silindi, Hindsight export zip'i yok.
   Eski sürüm Hindsight Postgres'e (psql) soruyordu; o sunucu 10.12'de kaldırıldı → 500. */
const BAG_METIN_YOL = path.join(SAHNE_KOK, 'sahne-bag-metin.json');
let bagMetinOnbellek = null, bagMetinDamga = 0;

function bagMetinHaritasi() {
  let damga = 0;
  try { damga = fs.statSync(BAG_METIN_YOL).mtimeMs; } catch { return null; }
  if (!bagMetinOnbellek || damga !== bagMetinDamga) {
    bagMetinOnbellek = JSON.parse(fs.readFileSync(BAG_METIN_YOL, 'utf8'));
    bagMetinDamga = damga;
  }
  return bagMetinOnbellek.bag || {};
}

app.get('/bag/:kimlik', (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const harita = bagMetinHaritasi();
    if (!harita) return res.status(503).json({ hata: 'bag metin indeksi yok — sahne-veri.py çalışmamış' });
    const kimlik = String(req.params.kimlik || '');
    const liste = harita[kimlik] || [];
    if (!liste.length) return res.status(404).json({ hata: 'küme bulunamadı', kimlik });
    const limit = Math.max(1, Math.min(Number(req.query.limit) || 5, 20));
    return res.json({ bellekler: liste.slice(0, limit), toplam: liste.length, gosterilen: Math.min(limit, liste.length) });
  } catch (e) {
    res.status(500).json({ hata: String((e && e.message) || e).slice(0, 200) });
  }
});

/* Tek kaynak (08.12): bu iki sayfa public/'ten sunulur. dist/'teki kopyalar bayatlıyordu
   (ekosistem haritası dist'te 07.12, public'te 08.12 durumunu gösteriyordu) → kopya tutulmaz. */
/* ── ZİHİN KÜMESİ (13.12): state.db oturumları → konu kümeleri; canlı sergi sayfası.
   Veri ayrı betikte üretilir (node'da sqlite bağlayıcısı yok); 5 dakikadan eskiyse tazelenir. */
const ZIHIN_VERI = path.join(process.env.HOME || '/home/ismail', 'bilissel-takip', 'zihin', 'zihin-veri.json');
const ZIHIN_BETIK = path.join(process.env.HOME || '/home/ismail', '.hermes', 'scripts', 'zihin-veri.py');
let zihinUretiyor = null;

app.get('/api/zihin', async (_req, res) => {
  try {
    let yas = Infinity;
    try { yas = Date.now() - fs.statSync(ZIHIN_VERI).mtimeMs; } catch { /* dosya yok */ }
    if (yas > 5 * 60 * 1000) {
      if (!zihinUretiyor) {
        zihinUretiyor = execFileP('python3', [ZIHIN_BETIK], { timeout: 90000 })
          .finally(() => { zihinUretiyor = null; });
      }
      await zihinUretiyor.catch(() => {});
    }
    res.type('application/json').send(fs.readFileSync(ZIHIN_VERI, 'utf8'));
  } catch (e) {
    res.status(503).json({ hata: `zihin verisi okunamadı: ${e.message}` });
  }
});

for (const sayfa of ['harita-deniz.html', 'harita-sus.html', 'palmiye.svg', 'sistem.html', 'ekosistem-harita.html']) {
  app.get('/' + sayfa, (req, res) => res.sendFile(path.join(KOK, 'public', sayfa)));
}

/* ---- /api/sistem — PC yükü (HUD ekranı). Uydurma sayı yok: kaynak okunamazsa null döner. ---- */
let _statOnce = null, _agOnce = null, _pahali = { t: 0, d: {} };
const _servisler = [
  { ad: 'GATEWAY', port: 8642 }, { ad: 'NABIZ', port: 8777 },
  { ad: 'KOKPIT', port: 8791 }, { ad: 'VOICESTUDIO', port: 3900 },
  { ad: 'DANISMAN', port: 8792 }, { ad: 'TASARIM', port: 8790 }
];

function statOku() {
  const satirlar = fs.readFileSync('/proc/stat', 'utf8').split('\n').filter(s => /^cpu\d*\s/.test(s));
  return satirlar.map(s => { const p = s.trim().split(/\s+/); return { ad: p[0], v: p.slice(1, 9).map(Number) }; });
}
function topla(x) { return x.slice(0, 8).reduce((a, b) => a + b, 0); }
function yuzde(eski, yeni) {
  const dT = topla(yeni) - topla(eski);
  const dB = (yeni[3] + yeni[4]) - (eski[3] + eski[4]);   // idle + iowait
  if (dT <= 0) return 0;
  return Math.max(0, Math.min(100, (1 - dB / dT) * 100));
}
function agOku() {
  const satirlar = fs.readFileSync('/proc/net/dev', 'utf8').split('\n')
    .filter(s => s.includes(':') && !s.trim().startsWith('lo:'));
  let al = 0, ver = 0;
  for (const s of satirlar) {
    const p = s.split(':')[1].trim().split(/\s+/).map(Number);
    al += p[0]; ver += p[8];
  }
  return { t: Date.now(), al, ver };
}
function memOku() {
  const h = {};
  for (const s of fs.readFileSync('/proc/meminfo', 'utf8').split('\n')) {
    const m = s.match(/^(\w+):\s+(\d+)/); if (m) h[m[1]] = Number(m[2]) * 1024;
  }
  const toplam = h.MemTotal || 0;
  const kullanilan = toplam - (h.MemAvailable || 0);
  const tToplam = h.SwapTotal || 0, tKullanilan = tToplam - (h.SwapFree || 0);
  return {
    toplam, kullanilan, yuzde: toplam ? kullanilan / toplam * 100 : 0,
    takas: { toplam: tToplam, kullanilan: tKullanilan, yuzde: tToplam ? tKullanilan / tToplam * 100 : 0 }
  };
}
function mhzOku() {
  try {
    const d = fs.readFileSync('/proc/cpuinfo', 'utf8').match(/cpu MHz\s*:\s*([\d.]+)/g) || [];
    const s = d.map(x => Number(x.split(':')[1]));
    if (!s.length) return null;
    return { ortalama: s.reduce((a, b) => a + b, 0) / s.length, enYuksek: Math.max(...s) };
  } catch { return null; }
}

async function pahaliOku() {
  if (Date.now() - _pahali.t < 2500) return _pahali.d;
  const d = { sicaklik: {}, gpu: null, disk: {} };
  try {
    const { stdout } = await execFileP('sensors', ['-j'], { timeout: 4000 });
    const j = JSON.parse(stdout);
    for (const [cip, ic] of Object.entries(j)) {
      if (ic.Tctl) d.sicaklik.cpu = ic.Tctl.temp1_input ?? null;
      if (ic.Composite) d.sicaklik.nvme = ic.Composite.temp1_input ?? null;
      if (ic.temp1 && cip.includes('mt7921')) d.sicaklik.wifi = ic.temp1.temp1_input ?? null;
    }
  } catch { /* sensör yok */ }
  try {
    const { stdout } = await execFileP('nvidia-smi',
      ['--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total,power.draw',
       '--format=csv,noheader,nounits'], { timeout: 4000 });
    const p = stdout.trim().split(',').map(s => Number(s.trim()));
    if (p.length >= 5 && p.every(n => !Number.isNaN(n))) {
      d.gpu = { yuk: p[0], sicaklik: p[1], vram: p[2] * 1048576, vramToplam: p[3] * 1048576, guc: p[4] };
    }
  } catch { /* nvidia yok */ }
  try {
    const { stdout } = await execFileP('df', ['-B1', '--output=source,size,used,pcent,target', '/', '/home'], { timeout: 4000 });
    for (const satir of stdout.trim().split('\n').slice(1)) {
      const p = satir.trim().split(/\s+/);
      if (p.length < 5) continue;
      const kayit = { toplam: Number(p[1]), kullanilan: Number(p[2]), yuzde: Number(String(p[3]).replace('%', '')) };
      if (p[4] === '/') d.disk.kok = kayit; else if (p[4] === '/home') d.disk.ev = kayit;
    }
  } catch { /* df yok */ }
  _pahali = { t: Date.now(), d };
  return d;
}
function portAcik(port) {
  return new Promise((coz) => {
    const s = new net.Socket();
    const bitir = (v) => { try { s.destroy(); } catch { /* yok say */ } coz(v); };
    s.setTimeout(300);
    s.once('connect', () => bitir(true));
    s.once('timeout', () => bitir(false));
    s.once('error', () => bitir(false));
    s.connect(port, '127.0.0.1');
  });
}

app.get('/api/hud', async (req, res) => {
  /* 09.12: masaüstündeki maskot dosyası (file://) bu ucu okuyabilsin — yerel, yalnız okuma. */
  res.set('Access-Control-Allow-Origin', '*');
  try {
    const simdi = statOku();
    const once = _statOnce;
    _statOnce = simdi;
    let cekirdekler = [];
    let cpuYuzde = 0;
    if (once) {
      const eski = Object.fromEntries(once.map(x => [x.ad, x.v]));
      cekirdekler = simdi.filter(x => x.ad !== 'cpu').map(x => yuzde(eski[x.ad] || x.v, x.v));
      if (eski.cpu) cpuYuzde = yuzde(eski.cpu, simdi[0].v);
    }
    const agSimdi = agOku();
    let ag = { indirme: 0, yukleme: 0 };
    if (_agOnce) {
      const dt = (agSimdi.t - _agOnce.t) / 1000;
      if (dt > 0) ag = {
        indirme: Math.max(0, (agSimdi.al - _agOnce.al) / dt),
        yukleme: Math.max(0, (agSimdi.ver - _agOnce.ver) / dt)
      };
    }
    _agOnce = agSimdi;
    const pahali = await pahaliOku();
    const servisler = await Promise.all(_servisler.map(async s => ({ ad: s.ad, port: s.port, acik: await portAcik(s.port) })));
    res.set('Cache-Control', 'no-store');
    res.json({
      zaman: Date.now(),
      cpu: { yuzde: cpuYuzde, cekirdekler, sayi: cekirdekler.length, yuk: os.loadavg(), mhz: mhzOku() },
      ram: memOku(),
      disk: pahali.disk,
      sicaklik: pahali.sicaklik,
      gpu: pahali.gpu,
      ag,
      servisler,
      calisma: os.uptime(),
      ilk: !once
    });
  } catch (e) {
    res.status(500).json({ hata: String((e && e.message) || e) });
  }
});

/* ==== EKOSİSTEM HARİTASI — ayrıştırıcı + canlı durum ======================
   Kaynak: ~/Masaüstü/ekosistem.md · calisan-scriptler.md · calisan-hook-skill.md ·
           calisan-plugin-uygulama.md . Dosyalara DOKUNULMAZ; her düğüm kaynak:satır taşır.
   Canlı katman: systemctl --user (servis/timer durumu) + ss -ltnH (dinlenen portlar).
   ========================================================================= */
/* Ekosistem haritası ayrıştırıcı — 4 markdown dosyası → düğüm + kenar.
   Kaynak dosyalara dokunmaz, yalnız okur. Sayı uydurmaz: her düğüm kaynak dosya:satır taşır. */

const EHA_EV = process.env.HOME || '/home/ismail';
const EHA_DOSYALAR = {
  ekosistem: path.join(EHA_EV, 'Masaüstü', 'ekosistem.md'),
  scriptler: path.join(EHA_EV, 'Masaüstü', 'calisan-scriptler.md'),
  hooks: path.join(EHA_EV, 'Masaüstü', 'calisan-hook-skill.md'),
  pluginler: path.join(EHA_EV, 'Masaüstü', 'calisan-plugin-uygulama.md'),
};
/* ekosistem-tara.py'nin canlıdan ürettiği otomatik düğümler (md'de karşılığı olmayanlar) */
const EHA_OTO = path.join(EHA_EV, '.hermes', 'ekosistem-oto.json');

const ehaSade = (s) => (s || '')
  .toLocaleLowerCase('tr')
  .replace(/ı/g, 'i').replace(/İ/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g')
  .replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]+/g, '');

function ehaSlug(s) {
  return (s || '').toLocaleLowerCase('tr')
    .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g')
    .replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function ehaAyristir() {
  const dugumler = new Map();
  const kenarlar = [];
  const ekle = (d) => { if (!dugumler.has(d.id)) dugumler.set(d.id, d); return dugumler.get(d.id); };
  const bagla = (k, h, tur) => {
    if (!k || !h || k === h) return;
    if (kenarlar.some(e => e.k === k && e.h === h && e.tur === tur)) return;
    kenarlar.push({ k, h, tur });
  };

  /* ---------- 1) ekosistem.md ---------- */
  const ev = fs.readFileSync(EHA_DOSYALAR.ekosistem, 'utf8').split('\n');
  let bolum = 0;
  const satirNo = (i) => `ekosistem.md:${i + 1}`;
  for (let i = 0; i < ev.length; i++) {
    const l = ev[i];
    const b = l.match(/^## (\d+)\)/);
    if (b) { bolum = Number(b[1]); continue; }

    if (bolum === 1) {
      const m = l.match(/^- \*\*(.+?)\*\* — (.*)$/);
      if (m) ekle({ id: 'cron:' + ehaSlug(m[1]), ad: m[1], katman: 'zamanlanmis',
                    aciklama: m[2].trim(), kaynak: satirNo(i), dosya: 'ekosistem.md' });
    }
    if (bolum === 2) {
      const m = l.match(/^- \*\*(Timer'lar|Uzun süreli servisler \(aktif\)|Sistem servisleri \(aktif\)|Kapalı \([\d.]+\)):\*\* (.*)$/);
      if (m) {
        const tur = m[1].startsWith('Timer') ? 'timer' : m[1].startsWith('Uzun') ? 'servis'
          : m[1].startsWith('Sistem') ? 'sistem' : 'kapali';
        for (const parca of m[2].split('·')) {
          const t = parca.trim(); if (!t) continue;
          if (tur === 'kapali') {
            const ad = t.replace(/\s*\(.*$/, '').trim();
            const aciklama = (t.match(/\((.*)\)/) || [])[1] || '';
            const katman = ad.endsWith('.timer') ? 'timer' : 'servis';
            const temiz = ad.replace(/\.timer$/, '');
            ekle({ id: `${katman}:${ehaSlug(temiz)}`, ad: temiz, katman, aciklama: `kapalı — ${aciklama}`,
                   kaynak: satirNo(i), dosya: 'ekosistem.md', durumDosya: 'kapali' });
            const pm = aciklama.match(/:(\d+)/);
            if (pm) { /* port 8000/8188 zaten kendi açıklamasında kapalı */ }
          } else {
            ekle({ id: `${tur}:${ehaSlug(t)}`, ad: t, katman: tur,
                   aciklama: tur === 'timer' ? 'systemd kullanıcı timer'
                     : tur === 'sistem' ? 'sistem servisi (system-wide)' : 'uzun süreli aktif servis',
                   kaynak: satirNo(i), dosya: 'ekosistem.md' });
          }
        }
      }
    }
    if (bolum === 3) {
      const re = /`:(\d+)`\s*(?:—\s*([^·]+))?/g;
      let m;
      while ((m = re.exec(l)) !== null) {
        const port = m[1];
        let aciklama = (m[2] || '').replace(/\*\*/g, '').trim();
        const kapali = /kapalı/.test(aciklama);
        ekle({ id: 'port:' + port, ad: ':' + port, katman: 'port',
               aciklama: aciklama || 'açık port', kaynak: satirNo(i), dosya: 'ekosistem.md',
               durumDosya: kapali ? 'kapali' : null });
      }
    }
    if (bolum === 4) {
      const re = /\*\*(.+?)\*\*(?:\s*\((.+?)\))?/g;
      let m;
      while ((m = re.exec(l)) !== null) {
        ekle({ id: 'proje:' + ehaSlug(m[1]), ad: m[1], katman: 'proje', takmaAd: m[2] || '',
               aciklama: (m[2] ? m[2] + ' — ' : '') + '~/projeler/' + m[1], kaynak: satirNo(i), dosya: 'ekosistem.md' });
      }
    }
    if (bolum === 5) {
      const m = l.match(/^- `([^`]+)`(.*)$/);
      if (m) {
        const ad = m[1];
        const aciklama = m[2].replace(/^\s*—\s*/, '').replace(/\*\*/g, '').trim();
        ekle({ id: 'veri:' + ehaSlug(ad), ad, katman: 'veri', aciklama: aciklama || 'veri',
               kaynak: satirNo(i), dosya: 'ekosistem.md' });
      }
    }
    if (bolum === 6) {
      if (/^Kokpit ekranları/.test(l.replace(/^- /, ''))) {
        const parca = l.match(/\(([^)]+)/);
        const adlar = parca ? parca[1].split('·').map(s => s.trim()).filter(Boolean) : [];
        for (const ad of adlar)
          ekle({ id: 'ekran:' + ehaSlug(ad), ad: ad + '.html', katman: 'ekran',
                 aciklama: 'kokpit ekranı · public/' + ad + '.html', kaynak: satirNo(i), dosya: 'ekosistem.md' });
      } else {
        const re = /`([^`]+)`/g;
        let m;
        while ((m = re.exec(l)) !== null) {
          const ad = m[1];
          ekle({ id: 'kimlik:' + ehaSlug(ad), ad, katman: 'kimlik', aciklama: 'yapılandırma / kimlik dosyası',
                 kaynak: satirNo(i), dosya: 'ekosistem.md' });
        }
      }
    }
  }

  /* ---------- 2) calisan-scriptler.md ---------- */
  const sc = fs.readFileSync(EHA_DOSYALAR.scriptler, 'utf8').split('\n');
  let sonScript = null;
  for (let i = 0; i < sc.length; i++) {
    const l = sc[i];
    const m = l.match(/^- \*\*(.+?)\*\* — (.*)$/);
    if (m) {
      sonScript = ekle({ id: 'script:' + ehaSlug(m[1]), ad: m[1], katman: 'script',
                         aciklama: m[2].trim(), kaynak: `calisan-scriptler.md:${i + 1}`, dosya: 'calisan-scriptler.md',
                         baglantilar: [] });
      sonScript.baglantilar = [];
      continue;
    }
    const b = l.match(/^\s+_bağlantı:_ (.*)$/);
    if (b && sonScript) sonScript.baglantilar = b[1].split(',').map(s => s.trim()).filter(Boolean);
  }

  /* ---------- 3) calisan-hook-skill.md ---------- */
  const hs = fs.readFileSync(EHA_DOSYALAR.hooks, 'utf8').split('\n');
  let bolumAd = '';
  let sonKayit = null;
  for (let i = 0; i < hs.length; i++) {
    const l = hs[i];
    if (l.startsWith('## ')) { bolumAd = l.slice(3).trim(); sonKayit = null; continue; }
    const m = l.match(/^- \*\*(.+?)\*\*(?: \((?:`([^`]+)`|([^)]+))\))? — (.*)$/);
    if (m && bolumAd.startsWith('Hook')) {
      sonKayit = ekle({ id: 'hook:' + ehaSlug(m[1]), ad: m[1], katman: 'hook', aciklama: m[4].trim(),
                        kaynak: `calisan-hook-skill.md:${i + 1}`, dosya: 'calisan-hook-skill.md' });
      continue;
    }
    if (m && bolumAd.startsWith('Skiller — yerel')) {
      const yol = m[2] || m[3] || '';
      const kategori = yol.includes('/') ? yol.split('/')[0] : 'kök';
      ekle({ id: 'skill:' + ehaSlug(m[1]), ad: m[1], katman: 'skill', kategori,
             aciklama: m[4].trim(), kaynak: `calisan-hook-skill.md:${i + 1}`, dosya: 'calisan-hook-skill.md' });
      continue;
    }
    if (m && bolumAd.startsWith('Skiller — plugin')) {
      ekle({ id: 'pskill:' + ehaSlug(m[1]), ad: m[1], katman: 'pskill', kategori: m[2] || m[3] || '',
             aciklama: m[4].trim(), kaynak: `calisan-hook-skill.md:${i + 1}`, dosya: 'calisan-hook-skill.md' });
      continue;
    }
    const t = l.match(/^\s+_tetik:_ (.*)$/);
    if (t && sonKayit) {
      const nokta = (t[1].match(/^(\S+)/) || [])[1] || t[1];
      const id = 'kanca:' + ehaSlug(nokta);
      ekle({ id, ad: nokta, katman: 'kanca', aciklama: 'kanca noktası — ' + t[1].trim(),
             kaynak: `calisan-hook-skill.md:${i + 1}`, dosya: 'calisan-hook-skill.md' });
      sonKayit.tetik = id;
    }
  }

  /* ---------- 4) calisan-plugin-uygulama.md ---------- */
  const pu = fs.readFileSync(EHA_DOSYALAR.pluginler, 'utf8').split('\n');
  let altBolum = '';
  for (let i = 0; i < pu.length; i++) {
    const l = pu[i];
    if (l.startsWith('## ') || l.startsWith('### ')) { altBolum = l.replace(/^#+ /, '').trim(); continue; }
    if (!l.startsWith('- ')) continue;
    const parcalar = l.slice(2).split(/,\s*(?=\*\*)/);
    for (const parca of parcalar) {
      const m = parca.match(/^\*\*(.+?)\*\*(?: \(([^)]*)\))?((?: _\([^)]*\)_)?(?: — .*)?)$/);
      if (!m) continue;
      const ad = m[1], ek = (m[2] || '').trim();
      let des = (m[3] || '').replace(/^ _\(([^)]*)\)_/, '').replace(/^ — /, '').trim();
      const tur = ((m[3] || '').match(/_\(([^)]*)\)_/) || [])[1] || '';
      if (altBolum.startsWith('Plugin')) {
        ekle({ id: 'plugin:' + ehaSlug(ad), ad, katman: 'plugin', tur: tur || ek,
               aciklama: des, kaynak: `calisan-plugin-uygulama.md:${i + 1}`, dosya: 'calisan-plugin-uygulama.md' });
      } else {
        const altKat = altBolum.split(' ')[0];
        ekle({ id: 'uygulama:' + ehaSlug(ad), ad, katman: 'uygulama', altKat: ek || altKat,
               aciklama: des || ek || 'araç', kaynak: `calisan-plugin-uygulama.md:${i + 1}`, dosya: 'calisan-plugin-uygulama.md' });
      }
    }
  }

  /* ---------- kenarlar: scriptlerin bağlantı satırları ---------- */
  const timerIdleri = new Map(), servisIdleri = new Map(), skillKategori = new Map();
  for (const d of dugumler.values()) {
    if (d.katman === 'timer') timerIdleri.set(ehaSlug(d.ad), d.id);
    if (d.katman === 'servis') servisIdleri.set(ehaSlug(d.ad), d.id);
    if (d.katman === 'skill') {
      if (!skillKategori.has(d.kategori)) skillKategori.set(d.kategori, []);
      skillKategori.get(d.kategori).push(d.id);
    }
  }
  const coz = (metin) => {
    const m = metin.match(/^(skill|systemd|cron|proje|içe alan|config\.yaml|elle \/ tanım yok)\s*:?\s*(.*)$/);
    if (!m) return [];
    const tur = m[1], deger = (m[2] || '').trim();
    if (tur === 'elle / tanım yok') return [];
    if (tur === 'config.yaml') {
      for (const d of dugumler.values())
        if (d.katman === 'kimlik' && /config\.yaml$/.test(d.ad)) return [d.id];
      return [];
    }
    if (tur === 'skill') {
      const k = ehaSlug(deger);
      if (dugumler.has('skill:' + k)) return ['skill:' + k];
      if (skillKategori.has(deger)) return skillKategori.get(deger);
      if (skillKategori.has(k)) return skillKategori.get(k);
      return [];
    }
    if (tur === 'systemd') {
      const temiz = ehaSlug(deger.replace(/\.(service|timer)$/, ''));
      if (timerIdleri.has(temiz)) return [timerIdleri.get(temiz)];
      if (servisIdleri.has(temiz)) return [servisIdleri.get(temiz)];
      return [];
    }
    if (tur === 'cron') {
      const hedef = ehaSlug(deger);
      for (const d of dugumler.values())
        if (d.katman === 'zamanlanmis' && (ehaSlug(d.ad) === hedef || hedef.startsWith(ehaSlug(d.ad)))) return [d.id];
      return [];
    }
    if (tur === 'proje') {
      /* dosya adı → proje: yeri `find ~/projeler -name ...` ile ölçüldü */
      const esle = { 'server.js': 'theia-spring-web', 'server.py': 'theia-nabiz',
                     'tartisma.py': 'ekip', 'harita3d.html': 'theia-spring-web' };
      if (esle[deger.toLowerCase()]) return ['proje:' + ehaSlug(esle[deger.toLowerCase()])];
      const k = ehaSlug(deger.replace(/\.(py|js|html|json)$/, ''));
      if (dugumler.has('proje:' + k)) return ['proje:' + k];
      for (const d of dugumler.values()) if (d.katman === 'proje' && k.startsWith(ehaSlug(d.ad))) return [d.id];
      const yeni = ekle({ id: 'proje:' + k, ad: deger, katman: 'proje', aciklama: 'dosya (proje listesinde yok)',
                          kaynak: 'calisan-scriptler.md', dosya: 'calisan-scriptler.md' });
      return [yeni.id];
    }
    if (tur === 'içe alan') {
      const k = ehaSlug(deger);
      if (dugumler.has('script:' + k)) return ['script:' + k];
      return [];
    }
    return [];
  };

  for (const d of dugumler.values()) {
    if (d.katman !== 'script') continue;
    for (const b of d.baglantilar || []) {
      for (const hedef of coz(b)) {
        if (!dugumler.has(hedef)) continue;
        const hedefKatman = dugumler.get(hedef).katman;
        const etiket = hedefKatman === 'proje' ? 'ait'
          : hedefKatman === 'skill' ? 'kullanır'
          : b.startsWith('içe alan') ? 'içe alır'
          : hedefKatman === 'zamanlanmis' ? 'zamanlar'
          : 'servis eder';
        bagla(d.id, hedef, etiket);
      }
    }
  }
  /* hook → kanca noktası */
  for (const d of dugumler.values()) if (d.katman === 'hook' && d.tetik) bagla(d.id, d.tetik, 'tetikler');

  /* cron → script: seyir-defteri.py ↔ Seyir Defteri (dosyada adla geçiyor) */
  // ek: port açıklamasındaki düğüm adı eşleşmeleri ("dinler")
  const adDizin = [];
  for (const d of dugumler.values()) {
    if (['servis', 'timer', 'uygulama', 'proje', 'script'].includes(d.katman)) {
      adDizin.push({ id: d.id, k: ehaSade(d.ad), ad: d.ad });
      if (d.takmaAd) adDizin.push({ id: d.id, k: ehaSade(d.takmaAd), ad: d.takmaAd });
    }
  }
  for (const d of dugumler.values()) {
    if (d.katman !== 'port') continue;
    const ac = ehaSade(d.aciklama);
    for (const h of adDizin) {
      if (h.k.length >= 5 && ac.includes(h.k)) bagla(h.id, d.id, 'dinler');
    }
  }
  /* aynı adlı timer + servis (ör. theia-zamanlayici) */
  for (const d of dugumler.values()) {
    if (d.katman === 'timer' && servisIdleri.has(ehaSlug(d.ad))) bagla(d.id, servisIdleri.get(ehaSlug(d.ad)), 'tetikler');
  }

  const liste = [...dugumler.values()].map(d => ({ ...d, baglantilar: undefined, tetik: undefined }));
  return { dugumler: liste, kenarlar, zaman: new Date().toISOString() };
}


/* ---- /api/ekosistem-harita — düğüm+kenar (4 md dosyasından) + canlı durum ---- */
let _ehaSon = { imza: '', dugumler: [], kenarlar: [], ozet: '', hata: null };
function ehaStatik() {
  let imza = 'yok';
  try {
    imza = Object.values(EHA_DOSYALAR).map(f => { const s = fs.statSync(f); return f + ':' + s.mtimeMs + ':' + s.size; }).join('|');
    try { const s = fs.statSync(EHA_OTO); imza += '|oto:' + s.mtimeMs + ':' + s.size; } catch (e) { imza += '|oto:yok'; }
  } catch (e) { return { ..._ehaSon, hata: 'kaynak dosya okunamadı: ' + (e.message || e) }; }
  if (imza === _ehaSon.imza && _ehaSon.dugumler.length) return _ehaSon;
  try {
    const v = ehaAyristir();
    /* otomatik düğümler: ekosistem-tara.py'nin canlıdan ürettiği, md'de olmayan öğeler */
    try {
      const oto = JSON.parse(fs.readFileSync(EHA_OTO, 'utf8'));
      const ids = new Set(v.dugumler.map(d => d.id));
      for (const d of (oto.dugumler || [])) {
        if (!d || !d.id || ids.has(d.id)) continue;
        v.dugumler.push({ id: d.id, ad: d.ad, katman: d.katman, aciklama: d.aciklama || '',
                          kaynak: 'ekosistem-tara.py', dosya: 'oto', auto: true, not: !!d.not });
        ids.add(d.id);
      }
    } catch (e) { /* oto dosyası yoksa sessiz geç */ }
    const ozet = crypto.createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 12);
    _ehaSon = { imza, dugumler: v.dugumler, kenarlar: v.kenarlar, ozet, hata: null };
  } catch (e) {
    _ehaSon = { ..._ehaSon, imza, hata: 'ayrıştırma hatası: ' + (e.message || e) };
  }
  return _ehaSon;
}

let _ehaCanli = { t: 0, veri: null };
async function ehaCanliOku() {
  const simdi = Date.now();
  if (_ehaCanli.veri && simdi - _ehaCanli.t < 2500) return _ehaCanli.veri;
  const sistemd = {}; const portlar = {}; const hatalar = [];
  try {
    const { stdout } = await execFileP('systemctl', ['--user', 'list-units', '--all', '--type=service,timer',
      '--no-legend', '--plain', '--no-pager'], { timeout: 6000, maxBuffer: 4 * 1024 * 1024 });
    for (const l of stdout.split('\n')) {
      const p = l.trim().split(/\s+/);
      if (p.length >= 4) sistemd[p[0]] = { aktif: p[2], alt: p[3] };
    }
  } catch (e) { hatalar.push('systemctl: ' + (e.message || e)); }
  try {
    const { stdout } = await execFileP('ss', ['-ltnH'], { timeout: 4000 });
    for (const l of stdout.split('\n')) {
      const p = l.trim().split(/\s+/);
      const m = p.length >= 4 ? p[3].match(/:(\d+)$/) : null;
      if (m) portlar[m[1]] = true;
    }
  } catch (e) { hatalar.push('ss: ' + (e.message || e)); }
  const veri = { zaman: new Date().toISOString(), sistemd, portlar, hata: hatalar.length ? hatalar.join(' · ') : null };
  _ehaCanli = { t: simdi, veri };
  return veri;
}

async function ehaApi(req, res) {
  res.set('Cache-Control', 'no-store');
  const s = ehaStatik();
  const canli = await ehaCanliOku();
  if (req.query.ozet && req.query.ozet === s.ozet && s.dugumler.length) {
    return res.json({ ozet: s.ozet, degismedi: true, canli, hata: s.hata });
  }
  return res.json({ ozet: s.ozet, dugumler: s.dugumler, kenarlar: s.kenarlar, canli, hata: s.hata });
}
app.get('/api/ekosistem-harita', ehaApi);
const ehaSayfa = (req, res) => res.sendFile(path.join(KOK, 'public', 'ekosistem-harita.html'));

/* /api/ekosistem — ekosistem haritası için CANLI veri.
   Kaynak: nabız /pulse (127.0.0.1:8777). Tarayıcı :8777'ye CORS'suz gidemez,
   bu yüzden sunucu içinden okunur. Ölçülemezse "hata" alanı dolar; sayı uydurulmaz. */
let _ekoCache = { t: 0, veri: null };
function pulseOku() {
  return new Promise((cozum, red) => {
    const istek = http.get({ host: '127.0.0.1', port: 8777, path: '/pulse', timeout: 1500 }, r => {
      let g = '';
      r.setEncoding('utf8');
      r.on('data', p => { g += p; });
      r.on('end', () => { try { cozum(JSON.parse(g)); } catch (e) { red(e); } });
    });
    istek.on('timeout', () => istek.destroy(new Error('nabız yanıt vermedi (1500 ms)')));
    istek.on('error', red);
  });
}

app.get('/api/ekosistem', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.set('Access-Control-Allow-Origin', '*');   /* 14.12: masaüstü HTML (file://) canlı okuyabilsin */
  const simdi = Date.now();
  if (_ekoCache.veri && simdi - _ekoCache.t < 1500) return res.json(_ekoCache.veri);
  try {
    const p = await pulseOku();
    const veri = { kaynak: 'nabiz/pulse', zaman: new Date().toISOString(), nabiz: p, hata: null };
    _ekoCache = { t: simdi, veri };
    return res.json(veri);
  } catch (e) {
    return res.json({ kaynak: 'nabiz/pulse', zaman: new Date().toISOString(), nabiz: null,
                      hata: String((e && e.message) || e) });
  }
});

app.use(express.static(path.join(KOK, 'dist')));

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[theia-web] hazır http://127.0.0.1:${PORT}`);
});

/* ---- Tailnet dinleyicisi: YALNIZ ekosistem haritası (Patron 15.12.2026) ----
   Kokpitin geri kalanı PC'ye özel kalır (127.0.0.1). Bu ikinci Express uygulaması
   tailscale0 adresine bağlanır ve sadece iki yolu açar: sayfa + api. Diğer yol → 404. */
const TAIL_PORT = Number(process.env.THEIA_HARITA_TAIL_PORT || PORT);
const tailIp = Object.values(os.networkInterfaces()).flat()
  .filter(i => i && i.family === 'IPv4' && /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(i.address))
  .map(i => i.address)[0];
if (tailIp) {
  const tail = express();
  tail.get('/', (req, res) => res.redirect('/ekosistem-harita.html'));
  tail.get('/ekosistem-harita.html', ehaSayfa);
  tail.get('/api/ekosistem-harita', ehaApi);
  tail.listen(TAIL_PORT, tailIp, () => {
    console.log(`[theia-web] harita tailnet'te: http://${tailIp}:${TAIL_PORT}/ekosistem-harita.html`);
  }).on('error', (e) => console.error(`[theia-web] tailnet dinleyicisi açılamadı: ${e.message}`));
} else {
  console.log('[theia-web] tailnet adresi (100.x) bulunamadı — harita tailnet dinleyicisi açılmadı');
}
