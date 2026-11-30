import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Send, Loader2, AlertTriangle, Mic, Square, Volume2, X, RefreshCw, Plus, MessageSquare,
  Maximize2, Minimize2, Copy, Check, Search, ChevronRight, VolumeX,
} from 'lucide-react';
import { UCLAR } from '../config';

/**
 * SOHBET — üç sekmeli sade sohbet ekranı (Patron 29.11)
 *
 * Patron'un isteği (birebir): "geçmiş sohbet sekmesi olmalı, sade bir tasarım böylece
 * düşünce dökümü veya uzun metinleri kolayca okuyayım, metin seslendirme asistan
 * tarafında emel".
 *
 * Eski tasarım: ekranın sahibi orb'du, yazı yarı şeffaf şeritte 11px'e sıkışıyordu.
 * Uzun cevabı okumak mümkün değildi. Bu yüzden orb sahipliği kaldırılmadı, SEKMEYE
 * taşındı: SOHBET (sade metin) · GEÇMİŞ (oturum listesi) · SES (orb + mikrofon).
 *
 * SES KURALI (Patron 29.11: "sakın alev olmasın işin içinde"): seslendirme yalnız Emel.
 * Sunucu tarafında da /api/tts metninden [ALEV]/[ELEVEN] işaretleri silinir — bu ekrandan
 * ElevenLabs'e gitmek imkânsız. Varsayılan zaten Emel (tr-TR-EmelNeural).
 *
 * Okunabilirlik ölçütü: gövde 15,5px · satır aralığı 1,72 · satır uzunluğu ~68ch.
 * Uzun cevap katlanır (ilk bölüm açık, devamı "▸ devamı" ile) — okuma sırası bozulmasın.
 */
interface Mesaj { rol: 'user' | 'assistant'; metin: string; ts?: number | null; arac?: string[] }
interface OturumOzet { id: string; baslik: string; mesaj: number; baslangic: string | null; kaynak: string | null; model: string | null }

type Sekme = 'sohbet' | 'gecmis' | 'ses';

const KATLA_ESIK = 900;      // bu uzunluktan sonra cevap katlanır
const KATLA_GOSTER = 700;    // katlanınca açık kalan kısım

const saat = (ts?: number | null) => {
  if (!ts) return '';
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const tarih = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const gunEtiketi = (iso: string | null) => {
  if (!iso) return 'TARİHSİZ';
  const d = new Date(iso); const b = new Date();
  const g = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  const dun = new Date(b.getTime() - 86400000);
  if (g(d) === g(b)) return 'BUGÜN';
  if (g(d) === g(dun)) return 'DÜN';
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
};

/* SOHBET KALICILIĞI (Patron 19.11): sektör değişince bileşen sökülüyor, mesajlar uçuyordu. */
const SOHBET_ANAHTAR = 'theia-sohbet-v1';
type SohbetKaydi = { oturumId: string | null; mesajlar: Mesaj[] };
function sohbetOku(): SohbetKaydi {
  try {
    const d = JSON.parse(localStorage.getItem(SOHBET_ANAHTAR) || 'null');
    if (d && Array.isArray(d.mesajlar)) {
      /* eski kayıtlarda sunucudan gelen boş araç mesajları birikmişti — okurken ayıkla */
      const temiz = d.mesajlar.filter((m: Mesaj) => (m?.metin || '').trim());
      return { oturumId: d.oturumId ?? null, mesajlar: temiz };
    }
  } catch { /* bozuk kayıt: boş başla */ }
  return { oturumId: null, mesajlar: [] };
}

/** Hermes'in kendi teknik ambalajını görünümden ayıklar (Patron 29.11: okuma akışını bozuyordu).
 *  İçerik kaybı YOK: yalnız ajan protokol etiketleri ve JSON başlıkları gizlenir, kullanıcının
 *  yazdığı asıl mesaj ortaya çıkar. Ölçüm: bu oturumda 17 kullanıcı mesajının 2'si ambalajlıydı. */
function temizMetin(s: string): string {
  let t = s || '';
  t = t.replace(/\[OUT-OF-BAND USER MESSAGE[^\]]*\]\s*([\s\S]*?)\s*\[\/OUT-OF-BAND USER MESSAGE\]/g, '$1');
  t = t.replace(/Gateway message origin \(JSON data[^\n]*\):\s*\n?\{[^\n]*\}\s*\n?Do not guess a reply destination[^\n]*\n?/g, '');
  t = t.replace(/\[PRIOR CONTEXT[\s\S]*?\[END OF PRIOR CONTEXT[^\]]*\]\s*/g, '');
  t = t.replace(/\[CONTEXT COMPACTION[\s\S]*?--- END OF CONTEXT SUMMARY[^\n]*---\s*/g, '');
  return t.trim();
}

/** Satır biçimlendirici: **kalın**, `kod`, "- " madde, "### " başlık. */
const SatirBicim: React.FC<{ metin: string }> = ({ metin }) => {
  const satirlar = metin.split('\n');
  return (
    <>
      {satirlar.map((s, i) => {
        const kalin = (t: string) => {
          const p = t.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
          return p.map((x, k) => {
            if (x.startsWith('**') && x.endsWith('**')) return <b key={k} className="text-white font-semibold">{x.slice(2, -2)}</b>;
            if (x.startsWith('`') && x.endsWith('`')) return <code key={k} className="rounded border border-white/10 bg-white/[0.06] px-1 py-[1px] text-[13px] text-white/85">{x.slice(1, -1)}</code>;
            return <React.Fragment key={k}>{x}</React.Fragment>;
          });
        };
        if (!s.trim()) return <div key={i} className="h-3" />;
        if (/^#{1,4}\s/.test(s)) {
          return <h4 key={i} className="mt-5 mb-2 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[#FFD689]/80">{s.replace(/^#{1,4}\s/, '')}</h4>;
        }
        if (/^\s*[-•]\s+/.test(s)) {
          return (
            <div key={i} className="mb-1 flex gap-2.5 pl-1">
              <span className="mt-[9px] h-[3px] w-[3px] shrink-0 rounded-full bg-white/35" />
              <span className="flex-1">{kalin(s.replace(/^\s*[-•]\s+/, ''))}</span>
            </div>
          );
        }
        if (/^\s*\d+[.)]\s+/.test(s)) {
          return (
            <div key={i} className="mb-1 flex gap-2.5 pl-1">
              <span className="shrink-0 text-[13px] text-white/40">{s.match(/^\s*(\d+)/)![1]}.</span>
              <span className="flex-1">{kalin(s.replace(/^\s*\d+[.)]\s+/, ''))}</span>
            </div>
          );
        }
        return <p key={i} className="mb-3">{kalin(s)}</p>;
      })}
    </>
  );
};

/** Kod bloğu — ``` ile ayrılmış bloklar okunabilir kutuya düşer, dilleri etiketlenir. */
const KodBlok: React.FC<{ kod: string; dil: string }> = ({ kod, dil }) => {
  const [kopya, setKopya] = useState(false);
  return (
    <div className="mb-4 overflow-hidden rounded-lg border border-white/10 bg-black/60">
      <div className="flex items-center gap-2 border-b border-white/[0.07] px-3 py-1.5">
        <span className="text-[10px] tracking-[0.14em] text-white/30">{dil || 'KOD'}</span>
        <button
          onClick={async () => { try { await navigator.clipboard.writeText(kod); setKopya(true); setTimeout(() => setKopya(false), 1400); } catch { /* yok say */ } }}
          className="ml-auto flex items-center gap-1 text-[10.5px] text-white/30 hover:text-white/70"
        >
          {kopya ? <><Check className="h-2.5 w-2.5" /> alındı</> : <><Copy className="h-2.5 w-2.5" /> kopyala</>}
        </button>
      </div>
      <pre className="overflow-x-auto px-3.5 py-3 text-[12.5px] leading-[1.6] text-white/80"><code>{kod}</code></pre>
    </div>
  );
};

/** Gövde: ``` bloklarını ayır, gerisini satır satır biçimlendir. */
const Bicim: React.FC<{ metin: string }> = ({ metin }) => {
  const parcalar = metin.split('```');
  return (
    <>
      {parcalar.map((p, i) => {
        if (i % 2 === 1) {
          const satir = p.replace(/^\n/, '').split('\n');
          let dil = '';
          if (satir.length && /^[A-Za-z0-9+#._-]{1,14}$/.test((satir[0] || '').trim())) { dil = satir[0].trim(); satir.shift(); }
          return <KodBlok key={i} kod={satir.join('\n').replace(/\n$/, '')} dil={dil} />;
        }
        return p.trim() ? <SatirBicim key={i} metin={p} /> : null;
      })}
    </>
  );
};

export const SectorSohbet: React.FC = () => {
  const [sekme, setSekme] = useState<Sekme>('sohbet');
  const [oturumlar, setOturumlar] = useState<OturumOzet[]>([]);
  const [arsivHata, setArsivHata] = useState<string | null>(null);
  const [oturumId, setOturumId] = useState<string | null>(() => sohbetOku().oturumId);
  const [mesajlar, setMesajlar] = useState<Mesaj[]>(() => sohbetOku().mesajlar);
  const [girdi, setGirdi] = useState('');
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [konusan, setKonusan] = useState<number | null>(null);
  const [kayit, setKayit] = useState(false);
  const [arama, setArama] = useState('');
  const [acikUzun, setAcikUzun] = useState<Record<number, boolean>>({});
  const [kopyalanan, setKopyalanan] = useState<number | null>(null);
  const [tamEkran, setTamEkran] = useState(false);
  /* sesli okuma anahtarı: açıkken cevap gelince Emel okur; kapalıyken yalnız elle.
     Tercih tarayıcıda saklanır (Patron 21.11: "kalıcı": her açılışta yeniden kurmasın). */
  const [sesAcik, setSesAcik] = useState<boolean>(() => {
    try { return localStorage.getItem('theia-sesli-v1') !== '0'; } catch { return true; }
  });
  useEffect(() => {
    try { localStorage.setItem('theia-sesli-v1', sesAcik ? '1' : '0'); } catch { /* yok say */ }
  }, [sesAcik]);

  const sonRef = useRef<HTMLDivElement>(null);
  const sesRef = useRef<HTMLAudioElement | null>(null);
  const orbRef = useRef<HTMLIFrameElement>(null);
  const acRef = useRef<AudioContext | null>(null);
  const mrRef = useRef<MediaRecorder | null>(null);
  const parcaRef = useRef<Blob[]>([]);
  const bekliyorRef = useRef(false);
  const girdiRef = useRef<HTMLTextAreaElement>(null);
  const kapRef = useRef<HTMLDivElement>(null);
  const sesCtxRef = useRef<AudioContext | null>(null);
  const seviyeRef = useRef<number>(0);

  const orbGonder = (veri: { state?: string; level?: number | null }) => {
    orbRef.current?.contentWindow?.postMessage(veri, '*');
  };

  /** Ses seviyesini ÇALAN sesten bağımsız ölç (decode tabanlı). */
  const sesIzle = async (ham: ArrayBuffer, a: HTMLAudioElement) => {
    try {
      if (!acRef.current) acRef.current = new AudioContext();
      const ac = acRef.current;
      const ses = await ac.decodeAudioData(ham.slice(0));
      const veri = ses.getChannelData(0);
      const sr = ses.sampleRate;
      const pencere = Math.max(256, Math.floor(sr * 0.05));
      const basla = performance.now();
      const dongu = () => {
        if (a.paused || a.ended) { orbGonder({ state: 'idle', level: null }); return; }
        const t = (performance.now() - basla) / 1000;
        const i0 = Math.floor(t * sr);
        let toplam = 0, adet = 0;
        for (let k = i0; k < Math.min(veri.length, i0 + pencere); k++) { toplam += veri[k] * veri[k]; adet++; }
        const rms = adet ? Math.sqrt(toplam / adet) : 0;
        orbGonder({ state: 'speaking', level: Math.min(1, rms * 4.5) });
        requestAnimationFrame(dongu);
      };
      dongu();
    } catch { /* analiz kurulamazsa ses yine çalar */ }
  };

  const dinlet = async (i: number, metin: string, sessiz = false) => {
    if (konusan === i && i >= 0) { sesRef.current?.pause(); setKonusan(null); orbGonder({ state: 'idle', level: null }); return; }
    sesRef.current?.pause();
    if (!sessiz) setHata(null);
    setKonusan(i);
    try {
      const r = await fetch(`${UCLAR.web}/api/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: metin }),
      });
      if (!r.ok) { const d = await r.json().catch(() => ({} as any)); throw new Error(d?.hata || `HTTP ${r.status}`); }
      const ham = await r.arrayBuffer();
      const url = URL.createObjectURL(new Blob([ham], { type: 'audio/mpeg' }));
      const a = new Audio(url);
      sesRef.current = a;
      a.onended = () => { setKonusan(null); URL.revokeObjectURL(url); orbGonder({ state: 'idle', level: null }); };
      await a.play();
      sesIzle(ham, a);
    } catch (e: any) {
      /* Tarayıcı otomatik oynatmayı engelliyorsa (kullanıcı henüz dokunmadı) hata basma:
         cevap zaten yazıyla duruyor, "seslendir · Emel" düğmesi elle çalıştırır.
         Yalnız ELLE istenen seslendirmede hata göster. */
      const ad = String(e?.name || '');
      if (!sessiz || (ad !== 'NotAllowedError' && !/play\(\) failed/i.test(String(e?.message || '')))) {
        setHata(`Ses üretilemedi: ${e?.message || e}`);
      }
      setKonusan(null);
      orbGonder({ state: 'idle', level: null });
    }
  };

  const arsivYukle = async () => {
    setArsivHata(null);
    try {
      const r = await fetch(`${UCLAR.web}/api/oturumlar?limit=100`);
      const d = await r.json();
      if (!r.ok) throw new Error(d?.hata || `HTTP ${r.status}`);
      setOturumlar(d.oturumlar || []);
    } catch (e: any) { setArsivHata(e?.message || String(e)); }
  };
  useEffect(() => { arsivYukle(); }, []);

  /* her değişimde sakla — sektör değişse de konuşma yaşasın */
  useEffect(() => {
    try {
      localStorage.setItem(SOHBET_ANAHTAR, JSON.stringify({ oturumId, mesajlar: mesajlar.slice(-80) }));
    } catch { /* kota dolu: yok say */ }
  }, [oturumId, mesajlar]);

  const oturumAc = async (id: string) => {
    setOturumId(id); setHata(null); setMesajlar([]); setSekme('sohbet');
    try {
      const r = await fetch(`${UCLAR.web}/api/oturum/${encodeURIComponent(id)}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d?.hata || `HTTP ${r.status}`);
      setMesajlar(d.mesajlar || []);
      setTimeout(() => sonRef.current?.scrollIntoView(), 80);
    } catch (e: any) { setHata(e?.message || String(e)); }
  };

  const yeniSohbet = () => { setOturumId(null); setMesajlar([]); setHata(null); setGirdi(''); setSekme('sohbet'); };

  const sohbetEt = async (metin: string) => {
    if (!metin || bekliyorRef.current) return;
    bekliyorRef.current = true;
    setMesajlar((m) => [...m, { rol: 'user', metin, ts: Date.now() }]);
    setBekliyor(true); setHata(null);
    orbGonder({ state: 'thinking', level: null });
    try {
      const r = await fetch(`${UCLAR.web}/api/sohbet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mesaj: metin, oturumId }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.hata || `HTTP ${r.status}`);
      const cevap = String(d.cevap || '');
      setMesajlar((m) => [...m, { rol: 'assistant', metin: cevap, ts: Date.now() }]);
      if (cevap.trim() && sesAcik) setTimeout(() => dinlet(-1, cevap, true), 120);   /* otomatik: sessiz hata */
      if (d.oturumId && d.oturumId !== oturumId) setOturumId(d.oturumId);
      arsivYukle();
    } catch (e: any) {
      setHata(`Cevap gelmedi: ${e?.message || e}`);
      orbGonder({ state: 'idle', level: null });
    } finally {
      bekliyorRef.current = false;
      setBekliyor(false);
      setTimeout(() => sonRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  };

  const gonder = () => { const m = girdi.trim(); if (!m) return; setGirdi(''); sohbetEt(m); };

  const kopyala = async (i: number, metin: string) => {
    try {
      await navigator.clipboard.writeText(metin);
      setKopyalanan(i); setTimeout(() => setKopyalanan(null), 1400);
    } catch { setHata('Panoya kopyalanamadı.'); }
  };

  const kayitBasla = async () => {
    if (kayit) return;
    setHata(null);
    try {
      const st = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: false, noiseSuppression: false, autoGainControl: false,
          googEchoCancellation: false, googAutoGainControl: false, googAutoGainControl2: false,
          googNoiseSuppression: false, googHighpassFilter: false, googTypingNoiseDetection: false,
          sampleRate: 48000,
        } as any,   /* goog* anahtarları TS tipinde yok; Chromium'da çalışıyor (Patron 19.11 ölçümü) */
      });
      await new Promise((r) => setTimeout(r, 500));

      let an: AnalyserNode | null = null;
      try {
        const ac = new AudioContext();
        sesCtxRef.current = ac;
        an = ac.createAnalyser();
        an.fftSize = 512;
        ac.createMediaStreamSource(st).connect(an);
      } catch { /* analiz kurulamazsa ses yine kaydedilir */ }
      await new Promise((r) => setTimeout(r, 250));

      const mr = new MediaRecorder(st, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 64000 });
      parcaRef.current = [];
      mr.ondataavailable = (e) => { if (e.data.size) parcaRef.current.push(e.data); };
      mr.onstop = async () => {
        if (seviyeRef.current) { cancelAnimationFrame(seviyeRef.current); seviyeRef.current = 0; }
        try { await sesCtxRef.current?.close(); } catch { /* yok say */ }
        sesCtxRef.current = null;
        st.getTracks().forEach((t) => t.stop());
        setKayit(false);
        orbGonder({ state: 'idle', level: null });
        const blob = new Blob(parcaRef.current, { type: 'audio/webm' });
        if (blob.size < 2000) { setHata('Kayıt çok kısa — tekrar dene.'); return; }
        setBekliyor(true);
        try {
          const r = await fetch(`${UCLAR.web}/api/stt`, {
            method: 'POST', headers: { 'Content-Type': 'audio/webm' }, body: blob,
          });
          const d = await r.json();
          if (!r.ok) throw new Error(d?.hata || `HTTP ${r.status}`);
          const metin = String(d.metin || '').trim();
          setBekliyor(false);
          if (!metin) { setHata('Ses anlaşılamadı — tekrar dene.'); return; }
          setGirdi(metin);
          setTimeout(() => girdiRef.current?.focus(), 40);
        } catch (e: any) {
          setHata(`Ses yazıya çevrilemedi: ${e?.message || e}`);
          setBekliyor(false);
        }
      };
      mr.start();
      mrRef.current = mr;
      setKayit(true);

      if (an) {
        const analiz = an;
        const buf = new Uint8Array(analiz.fftSize);
        const dongu = () => {
          if (!mrRef.current || mrRef.current.state === 'inactive') return;
          analiz.getByteTimeDomainData(buf);
          let s2 = 0;
          for (let i = 0; i < buf.length; i++) { const x = (buf[i] - 128) / 128; s2 += x * x; }
          const rms = Math.sqrt(s2 / buf.length);
          orbGonder({ state: 'listening', level: Math.min(1, rms * 6) });
          seviyeRef.current = requestAnimationFrame(dongu);
        };
        dongu();
      } else {
        orbGonder({ state: 'listening', level: 0.30 });
      }
    } catch (e: any) {
      setHata(`Mikrofon açılamadı: ${e?.message || e}`);
      setKayit(false);
    }
  };

  const kayitBitir = () => { if (kayit) { try { mrRef.current?.stop(); } catch { /* yok say */ } } };

  const tamEkranDegistir = async () => {
    try {
      if (!document.fullscreenElement) { await kapRef.current?.requestFullscreen(); }
      else { await document.exitFullscreen(); }
    } catch { /* desteklenmiyorsa sessiz */ }
  };
  useEffect(() => {
    const f = () => setTamEkran(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);

  /* geçmiş: arama + güne göre gruplama */
  const gruplu = useMemo(() => {
    const q = arama.trim().toLocaleLowerCase('tr');
    const suz = q ? oturumlar.filter((o) => (o.baslik || '').toLocaleLowerCase('tr').includes(q)) : oturumlar;
    const map = new Map<string, OturumOzet[]>();
    for (const o of suz) {
      const g = gunEtiketi(o.baslangic);
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(o);
    }
    const zaman = (l: OturumOzet[]) => Math.max(...l.map((o) => (o.baslangic ? new Date(o.baslangic).getTime() : 0)));
    return Array.from(map.entries()).sort((a, b) => zaman(b[1]) - zaman(a[1]));   /* en yeni grup üstte */
  }, [oturumlar, arama]);

  const sekmeDugmesi = (id: Sekme, etiket: string, sag?: string) => (
    <button
      onClick={() => setSekme(id)}
      className={`relative px-4 py-3.5 text-[12px] tracking-[0.1em] transition-colors ${
        sekme === id ? 'text-white' : 'text-white/35 hover:text-white/65'
      }`}
    >
      {etiket}
      {sag && <span className="ml-2 text-[10px] text-white/25">{sag}</span>}
      {sekme === id && <span className="absolute inset-x-3 -bottom-px h-[2px] bg-[#FFD689]" />}
    </button>
  );

  return (
    <div ref={kapRef} className="relative flex h-[calc(100vh-190px)] min-h-[520px] flex-col overflow-hidden rounded-xl border border-white/[0.07] bg-black/50">

      {/* ── sekme şeridi ── */}
      <div className="flex shrink-0 items-center border-b border-white/[0.07] px-3">
        {sekmeDugmesi('sohbet', 'SOHBET')}
        {sekmeDugmesi('gecmis', 'GEÇMİŞ', String(oturumlar.length || ''))}
        {sekmeDugmesi('ses', 'SES')}
        <div className="ml-auto flex items-center gap-2 pr-1">
          <button
            onClick={() => { if (sesAcik) { sesRef.current?.pause(); setKonusan(null); } setSesAcik((v) => !v); }}
            title={sesAcik ? 'Sesli okuma açık — kapat' : 'Sesli okuma kapalı — aç'}
            className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[10px] tracking-[0.12em] transition-colors ${
              sesAcik ? 'border-[#FFD689]/30 text-[#FFD689]/85' : 'border-white/10 text-white/30 hover:text-white/70'
            }`}
          >
            {sesAcik ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
            <span className="hidden sm:inline">EMEL</span>
          </button>
          <button onClick={yeniSohbet} title="Yeni sohbet"
            className="rounded-lg border border-white/10 p-1.5 text-white/35 transition-colors hover:text-white/80">
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button onClick={tamEkranDegistir} title={tamEkran ? 'Tam ekrandan çık' : 'Tam ekran'}
            className="rounded-lg border border-white/10 p-1.5 text-white/35 transition-colors hover:text-white/80">
            {tamEkran ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* ── SOHBET ── */}
      {sekme === 'sohbet' && (
        <>
          <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-8">
            <div className="mx-auto max-w-[68ch]">
              {mesajlar.length === 0 && (
                <div className="py-16 text-center text-[13px] leading-relaxed text-white/25">
                  Boş ekran. Yaz, konuş ya da geçmişten bir oturum aç.
                </div>
              )}

              {mesajlar.map((m, i) => {
                if (!(m.metin || '').trim()) return null;   /* boş balon yok */
                if (m.rol === 'user') {
                  return (
                    <div key={i} className="mb-6 flex justify-end">
                      <div className="max-w-[78%] rounded-2xl rounded-br-sm border border-white/10 bg-white/[0.05] px-4 py-2.5 text-[14.5px] leading-relaxed text-white/85">
                        {temizMetin(m.metin)}
                      </div>
                    </div>
                  );
                }
                const uzun = m.metin.length > KATLA_ESIK;
                const acik = !!acikUzun[i];
                const gosterilen = uzun && !acik ? m.metin.slice(0, KATLA_GOSTER) : m.metin;
                return (
                  <div key={i} className="mb-7">
                    <div className="text-[15.5px] leading-[1.72] text-white/88">
                      <Bicim metin={gosterilen} />
                      {uzun && !acik && <span className="text-white/30">…</span>}
                    </div>

                    {uzun && (
                      <button
                        onClick={() => setAcikUzun((s) => ({ ...s, [i]: !acik }))}
                        className="mt-1 text-[12px] tracking-[0.04em] text-white/40 transition-colors hover:text-[#FFD689]/80"
                      >
                        {acik ? '▾ daralt' : `▸ devamı · ${(m.metin.length - KATLA_GOSTER).toLocaleString('tr')} karakter`}
                      </button>
                    )}

                    <div className="mt-3 flex items-center gap-2 text-[11px] tracking-[0.03em] text-white/25">
                      <button
                        onClick={() => dinlet(i, m.metin)}
                        title={konusan === i ? 'Durdur' : 'Emel sesiyle dinle'}
                        className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1 transition-colors hover:border-[#FFD689]/40 hover:text-[#FFD689]"
                      >
                        {konusan === i ? <><Square className="h-3 w-3" /> durdur</> : <><Volume2 className="h-3 w-3" /> seslendir · Emel</>}
                      </button>
                      <button
                        onClick={() => kopyala(i, m.metin)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1 transition-colors hover:text-white/70"
                      >
                        {kopyalanan === i ? <><Check className="h-3 w-3" /> kopyalandı</> : <><Copy className="h-3 w-3" /> kopyala</>}
                      </button>
                      {m.ts && <span className="ml-1">{saat(m.ts)}</span>}
                    </div>
                  </div>
                );
              })}

              {bekliyor && (
                <div className="mb-4 flex items-center gap-2 text-[12px] text-white/30">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Theia düşünüyor…
                </div>
              )}
              {hata && (
                <div className="mb-4 flex items-start gap-2 text-[12px] text-[#EF9F27]">
                  <AlertTriangle className="mt-[2px] h-3.5 w-3.5 shrink-0" /> {hata}
                </div>
              )}
              <div ref={sonRef} />
            </div>
          </div>

          {/* giriş */}
          <div className="shrink-0 border-t border-white/[0.07] px-5 py-3 sm:px-8">
            <div className="mx-auto flex max-w-[68ch] items-end gap-2">
              <textarea
                ref={girdiRef}
                value={girdi}
                rows={1}
                onChange={(e) => setGirdi(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); gonder(); }
                }}
                placeholder={kayit ? 'dinliyorum…' : 'yaz ya da konuş…  (Shift+Enter yeni satır)'}
                className="max-h-32 grow resize-none rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-[14px] leading-relaxed text-white/85 outline-none placeholder:text-white/20 focus:border-white/20"
              />
              <button
                onClick={kayit ? kayitBitir : kayitBasla}
                title={kayit ? 'Bitir' : 'Konuş'}
                className={`rounded-xl border p-2.5 transition-colors ${
                  kayit ? 'border-[#EF9F27]/40 bg-[#EF9F27]/10 text-[#EF9F27]' : 'border-white/10 text-white/40 hover:text-white/85'
                }`}
              >
                {kayit ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <button
                onClick={gonder}
                disabled={!girdi.trim() || bekliyor}
                className="rounded-xl border border-[#FFD689]/30 px-3.5 py-2.5 text-[12px] tracking-[0.08em] text-[#FFD689] transition-colors hover:bg-[#FFD689]/10 disabled:opacity-30"
              >
                <Send className="inline h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* ── GEÇMİŞ ── */}
      {sekme === 'gecmis' && (
        <>
          <div className="shrink-0 px-5 pt-4 sm:px-8">
            <div className="mx-auto flex max-w-[68ch] items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-white/25" />
              <input
                value={arama}
                onChange={(e) => setArama(e.target.value)}
                placeholder="oturumlarda ara…"
                className="grow bg-transparent text-[13.5px] text-white/85 outline-none placeholder:text-white/20"
              />
              <button onClick={arsivYukle} title="Yenile" className="text-white/30 hover:text-white/70">
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
            {arsivHata && <div className="mx-auto mt-2 max-w-[68ch] text-[11.5px] text-[#EF9F27]">{arsivHata}</div>}
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-3 sm:px-5">
            <div className="mx-auto max-w-[68ch]">
              {gruplu.length === 0 && (
                <div className="py-16 text-center text-[13px] text-white/25">
                  {arama ? 'Eşleşen oturum yok.' : 'Oturum bulunamadı.'}
                </div>
              )}
              {gruplu.map(([gun, liste]) => (
                <div key={gun}>
                  <div className="px-2 pb-1.5 pt-4 text-[10px] tracking-[0.18em] text-white/25">{gun}</div>
                  {liste.map((o) => (
                    <button
                      key={o.id}
                      onClick={() => oturumAc(o.id)}
                      className={`group flex w-full items-start gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-white/[0.05] ${
                        oturumId === o.id ? 'bg-[#FFD689]/[0.08]' : ''
                      }`}
                    >
                      <span className="min-w-[46px] pt-[3px] text-[11px] text-white/30">
                        {(o.baslangic ? new Date(o.baslangic) : null)?.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) || ''}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] text-white/80 group-hover:text-white">{o.baslik || '(başlıksız)'}</span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-white/25">
                          <MessageSquare className="h-2.5 w-2.5" />
                          {o.mesaj} mesaj
                          {o.model && <><span className="text-white/15">·</span>{o.model}</>}
                          {o.kaynak && <><span className="text-white/15">·</span>{o.kaynak}</>}
                        </span>
                      </span>
                      <ChevronRight className="mt-1 h-3.5 w-3.5 shrink-0 text-white/15 group-hover:text-white/45" />
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* ── SES (orb) ── */}
      {sekme === 'ses' && (
        <div className="relative flex-1">
          <iframe
            ref={orbRef}
            src={`${UCLAR.web}/orb/theia-orb-v2.html?embed=1`}
            title="Theia Orb"
            className="absolute inset-0 h-full w-full border-0"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3">
            <div className="mx-auto flex max-w-[520px] items-center gap-2 rounded-2xl border border-white/[0.09] bg-black/40 px-3 py-2 backdrop-blur-md">
              <span className="text-[10px] tracking-[0.16em] text-white/30">EMEL</span>
              {konusan !== null && <span className="text-[10.5px] text-[#FFD689]/70">konuşuyor…</span>}
              <button
                onClick={() => { setSekme('sohbet'); setTimeout(() => girdiRef.current?.focus(), 120); }}
                className="pointer-events-auto ml-auto text-[11px] text-white/35 hover:text-white/80"
              >
                yazarak devam →
              </button>
              <button
                onClick={kayit ? kayitBitir : kayitBasla}
                className={`pointer-events-auto rounded-lg border p-2 ${
                  kayit ? 'border-[#EF9F27]/40 bg-[#EF9F27]/10 text-[#EF9F27]' : 'border-white/10 text-white/40 hover:text-white/85'
                }`}
                title={kayit ? 'Bitir' : 'Konuş'}
              >
                {kayit ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
            </div>
          </div>
          {hata && (
            <div className="absolute inset-x-0 top-2 mx-auto flex max-w-[520px] items-start gap-2 px-3 text-[11.5px] text-[#EF9F27]">
              <AlertTriangle className="mt-[2px] h-3.5 w-3.5 shrink-0" /> {hata}
              <button onClick={() => setHata(null)} className="ml-auto text-white/30 hover:text-white/70"><X className="h-3 w-3" /></button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
