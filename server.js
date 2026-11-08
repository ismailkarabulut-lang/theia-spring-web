/**
 * Theia Web · Olay Günlüğü ucu
 * Gerçek kaynaklar: ~/.hermes/logs/*.log (son 24 saat) + systemd --user servis durumu.
 * Uydurma sayı üretmez: kaynak okunamazsa "okunamadı" der.
 */
import express from 'express';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileP = promisify(execFile);
const PORT = Number(process.env.THEIA_WEB_PORT || 8791);
const LOG_DIR = path.join(process.env.HOME || '/home/ismail', '.hermes', 'logs');
const MAX_FILES = 10;
const MAX_BYTES = 256 * 1024;      // dosya başına son 256 KB
const PENCERE_MS = 24 * 3600 * 1000;
const SERVISLER = ['hermes-gateway', 'pano', 'theia-nabiz', 'tasarim-dili'];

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

app.get('/api/sistem', (_req, res) => {
  res.json({ generatedAt: new Date().toISOString(), kaynak: '/proc/cpuinfo · /proc/loadavg · /sys/class/thermal', ...sistemOlcumu() });
});

/* ---- gerçek sohbet: Hermes gateway /v1/responses köprüsü ---- */
app.post('/api/sohbet', async (req, res) => {
  const mesaj = String(req.body?.mesaj || '').trim();
  if (!mesaj) return res.status(400).json({ hata: 'mesaj boş' });
  if (!GW_KEY) return res.status(503).json({ hata: 'gateway anahtarı bulunamadı (~/.hermes/.env API_SERVER_KEY)' });
  const basla = Date.now();
  try {
    const r = await fetch(GW_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GW_KEY}` },
      body: JSON.stringify({ model: 'hermes-agent', input: mesaj }),
      signal: AbortSignal.timeout(120000),
    });
    const d = await r.json();
    if (!r.ok) return res.status(502).json({ hata: d?.error?.message || `gateway HTTP ${r.status}` });
    const metin = (d.output || [])
      .flatMap((o) => (o.type === 'message' ? (o.content || []) : []))
      .map((c) => c.text || '')
      .filter(Boolean)
      .join('\n')
      .trim();
    res.json({ cevap: metin || '(boş yanıt)', sureMs: Date.now() - basla, id: d.id || null });
  } catch (e) {
    res.status(502).json({ hata: `gateway ulaşılamadı: ${e?.message || e}` });
  }
});
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  next();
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

app.use(express.static(path.join(process.cwd(), 'dist')));

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[theia-web] hazır http://127.0.0.1:${PORT}`);
});
