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
app.use(express.json({ limit: '256kb' }));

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

/* ═══ /bag/:kimlik — kümenin GERÇEK bellek metinleri (Hindsight Postgres) ═══════════
   sahne.html kart açılışında buradan okur. Kimlik → sahne-bag.json'daki UUID listesi →
   memory_units.content. Bulunamazsa 404; ekran bozulmaz, "içerik okunamadı" yazar. */
const BAG_YOL = path.join(SAHNE_KOK, 'sahne-bag.json');
const PG_PSQL = path.join(process.env.HOME || '/home/ismail', '.pg0/installation/18.1.0/bin/psql');
const PG_ORNEK = path.join(process.env.HOME || '/home/ismail', '.pg0/instances/hindsight-embed-hermes/instance.json');
let bagOnbellek = null;
let bagDamga = 0;

function bagHaritasi() {
  const damga = fs.statSync(BAG_YOL).mtimeMs;
  if (!bagOnbellek || damga !== bagDamga) {
    bagOnbellek = JSON.parse(fs.readFileSync(BAG_YOL, 'utf8'));
    bagDamga = damga;
  }
  return bagOnbellek.bag || {};
}

app.get('/bag/:kimlik', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const harita = bagHaritasi();
    const kimlik = String(req.params.kimlik || '');
    const uuids = harita[kimlik] || [];
    if (!uuids.length) return res.status(404).json({ hata: 'küme bulunamadı', kimlik });
    const limit = Math.max(1, Math.min(Number(req.query.limit) || 5, 20));
    const secili = uuids.slice(0, limit);
    const liste = secili.map((u) => `'${String(u).replace(/'/g, "''")}'`).join(',');
    const sql = `select id::text || E'\\t' || coalesce(text, '') from memory_units where id in (${liste})`;
    const port = JSON.parse(fs.readFileSync(PG_ORNEK, 'utf8')).port || 5432;
    const { stdout } = await execFileP(
      PG_PSQL,
      ['-h', '127.0.0.1', '-p', String(port), '-U', 'hindsight', '-d', 'hindsight', '-tAc', sql],
      {
        env: { ...process.env, PGPASSWORD: 'hindsight', PGOPTIONS: '-c default_transaction_read_only=on' },
        timeout: 20000,
        maxBuffer: 4 * 1024 * 1024,
      },
    );
    const metinler = stdout
      .split('\n')
      .filter(Boolean)
      .map((s) => s.split('\t').slice(1).join('\t').trim())
      .filter(Boolean);
    res.json({ bellekler: metinler, toplam: uuids.length, gosterilen: metinler.length });
  } catch (e) {
    res.status(500).json({ hata: String((e && e.message) || e).slice(0, 200) });
  }
});

/* Tek kaynak (08.12): bu iki sayfa public/'ten sunulur. dist/'teki kopyalar bayatlıyordu
   (ekosistem haritası dist'te 07.12, public'te 08.12 durumunu gösteriyordu) → kopya tutulmaz. */
for (const sayfa of ['theia-ekosistem.html', 'harita3d.html', 'sistem.html', 'donanim.html', 'donanim.svg']) {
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
