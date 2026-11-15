import React, { useEffect, useRef, useState } from 'react';
import {
  Send, Loader2, AlertTriangle, Mic, Square, Volume2, Archive, X, RefreshCw, Plus, MessageSquare,
} from 'lucide-react';
import { UCLAR } from '../config';

/**
 * SOHBET — "sesli varlık" ekranı
 * Tasarım kuralı (Kaptan): ekran orb'a ait. Yazı/bölüm kalabalığı yok.
 * Tek istisna: altta YARI ŞEFFAF metin şeridi — döküm buraya düşer, düzeltme buradan yapılır.
 * Geçmiş varsayılan KAPALI; sağ üstteki ikonla açılır.
 */
interface Mesaj { rol: 'user' | 'assistant'; metin: string; ts?: number | null; arac?: string[] }
interface OturumOzet { id: string; baslik: string; mesaj: number; baslangic: string | null; kaynak: string | null; model: string | null }

const tarih = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export const SectorSohbet: React.FC = () => {
  const [oturumlar, setOturumlar] = useState<OturumOzet[]>([]);
  const [arsivHata, setArsivHata] = useState<string | null>(null);
  const [arsivAcik, setArsivAcik] = useState(false);
  const [oturumId, setOturumId] = useState<string | null>(null);
  const [mesajlar, setMesajlar] = useState<Mesaj[]>([]);
  const [girdi, setGirdi] = useState('');
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [konusan, setKonusan] = useState<number | null>(null);
  const [kayit, setKayit] = useState(false);

  const sonRef = useRef<HTMLDivElement>(null);
  const sesRef = useRef<HTMLAudioElement | null>(null);
  const orbRef = useRef<HTMLIFrameElement>(null);
  const acRef = useRef<AudioContext | null>(null);
  const mrRef = useRef<MediaRecorder | null>(null);
  const parcaRef = useRef<Blob[]>([]);
  const bekliyorRef = useRef(false);
  const girdiRef = useRef<HTMLInputElement>(null);

  const orbGonder = (veri: { state?: string; level?: number | null }) => {
    orbRef.current?.contentWindow?.postMessage(veri, '*');
  };

  /**
   * Ses seviyesini ÇALAN sesten bağımsız ölç (decode tabanlı).
   * Neden: element'i AudioContext'e bağlamak bazı sistemlerde sesi kesiyor.
   * Burada ses normal <audio> ile çalar, orb seviyesi çözülen dalga formundan gelir.
   */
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
    } catch { /* analiz kurulamazsa ses yine çalar, orb simülasyonda kalır */ }
  };

  const dinlet = async (i: number, metin: string) => {
    if (konusan === i && i >= 0) { sesRef.current?.pause(); setKonusan(null); orbGonder({ state: 'idle', level: null }); return; }
    sesRef.current?.pause();
    setHata(null);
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
      setHata(`Ses üretilemedi: ${e?.message || e}`);
      setKonusan(null);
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

  const oturumAc = async (id: string) => {
    setOturumId(id); setHata(null); setMesajlar([]); setArsivAcik(false);
    try {
      const r = await fetch(`${UCLAR.web}/api/oturum/${encodeURIComponent(id)}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d?.hata || `HTTP ${r.status}`);
      setMesajlar(d.mesajlar || []);
      setTimeout(() => sonRef.current?.scrollIntoView(), 80);
    } catch (e: any) { setHata(e?.message || String(e)); }
  };

  const yeniSohbet = () => { setOturumId(null); setMesajlar([]); setHata(null); setGirdi(''); setArsivAcik(false); };

  const sohbetEt = async (metin: string) => {
    if (!metin || bekliyorRef.current) return;
    bekliyorRef.current = true;
    setMesajlar((m) => [...m, { rol: 'user', metin }]);
    setBekliyor(true); setHata(null);
    try {
      const r = await fetch(`${UCLAR.web}/api/sohbet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mesaj: metin, oturumId }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.hata || `HTTP ${r.status}`);
      const cevap = String(d.cevap || '');
      setMesajlar((m) => [...m, { rol: 'assistant', metin: cevap }]);
      /* otomatik seslendirme: cevap gelince Theia konuşsun (updater dışında, tek çağrı) */
      if (cevap.trim()) setTimeout(() => dinlet(-1, cevap), 120);
      if (d.oturumId && d.oturumId !== oturumId) setOturumId(d.oturumId);
      arsivYukle();
    } catch (e: any) {
      setHata(`Cevap gelmedi: ${e?.message || e}`);
    } finally {
      bekliyorRef.current = false;
      setBekliyor(false);
      setTimeout(() => sonRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  };

  const gonder = () => { const m = girdi.trim(); if (!m) return; setGirdi(''); sohbetEt(m); };

  const kayitBasla = async () => {
    if (kayit) return;
    setHata(null);
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(st, { mimeType: 'audio/webm;codecs=opus' });
      parcaRef.current = [];
      mr.ondataavailable = (e) => { if (e.data.size) parcaRef.current.push(e.data); };
      mr.onstop = async () => {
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
          /* Metin ÖNCE görünsün: Kaptan okuyup düzeltebilir, sonra kendisi gönderir */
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
      orbGonder({ state: 'listening', level: 0.30 });
    } catch (e: any) {
      setHata(`Mikrofon açılamadı: ${e?.message || e}`);
      setKayit(false);
    }
  };

  const kayitBitir = () => { if (kayit) { try { mrRef.current?.stop(); } catch { /* yok say */ } } };

  const sonUc = mesajlar.slice(-3);

  return (
    <div className="relative h-[calc(100vh-230px)] min-h-[430px] rounded-xl overflow-hidden border border-white/[0.07] bg-black/50">
      {/* ORB — ekranın sahibi */}
      <iframe
        ref={orbRef}
        src={`${UCLAR.web}/orb/theia-orb-v2.html?embed=1`}
        title="Theia Orb"
        className="absolute inset-0 w-full h-full border-0"
      />

      {/* geçmiş ikonu — sağ üst, sönük */}
      <button
        onClick={() => setArsivAcik((v) => !v)}
        title="Geçmiş sohbetler"
        className="absolute right-3 top-3 z-20 rounded-lg border border-white/10 bg-black/30 backdrop-blur-md p-2 text-white/35 hover:text-white/80 transition-colors"
      >
        {arsivAcik ? <X className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
      </button>

      {arsivAcik && (
        <div className="absolute right-3 top-12 z-30 w-[290px] max-h-[62%] overflow-y-auto rounded-xl border border-white/12 bg-black/75 backdrop-blur-xl p-2">
          <div className="flex items-center gap-2 px-1.5 pb-2 mb-1 border-b border-white/10">
            <span className="text-[9.5px] tracking-[0.2em] text-white/45">GEÇMİŞ · {oturumlar.length}</span>
            <button onClick={arsivYukle} className="ml-auto text-white/30 hover:text-white/70"><RefreshCw className="w-3 h-3" /></button>
            <button onClick={yeniSohbet} className="text-[#7C6EF5] hover:text-[#9C8FFF]"><Plus className="w-3.5 h-3.5" /></button>
          </div>
          {arsivHata && <div className="p-2 text-[10.5px] text-[#EF9F27]">{arsivHata}</div>}
          {oturumlar.map((o) => (
            <button
              key={o.id}
              onClick={() => oturumAc(o.id)}
              className={`w-full text-left px-2 py-1.5 rounded-lg hover:bg-white/[0.06] ${oturumId === o.id ? 'bg-[#7C6EF5]/15' : ''}`}
            >
              <div className="text-[11px] text-white/75 truncate">{o.baslik}</div>
              <div className="flex items-center gap-1.5 text-[9px] text-white/30 font-mono mt-0.5">
                <span>{tarih(o.baslangic)}</span>
                <MessageSquare className="w-2.5 h-2.5" />
                <span>{o.mesaj}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* YARI ŞEFFAF METİN ŞERİDİ — ekrandaki tek yazı alanı */}
      <div className="absolute inset-x-0 bottom-0 z-10 p-3">
        <div className="mx-auto max-w-[880px] rounded-2xl border border-white/[0.09] bg-black/[0.28] backdrop-blur-md px-4 py-2.5">
          {sonUc.length > 0 && (
            <div className="mb-1.5 space-y-0.5 max-h-[68px] overflow-y-auto">
              {sonUc.map((m, i) => {
                const gercekIdx = mesajlar.length - sonUc.length + i;
                return (
                  <div key={gercekIdx} className="flex items-baseline gap-1.5 text-[11px] leading-snug">
                    <span className="text-[8.5px] tracking-wider text-white/20 shrink-0 w-9">
                      {m.rol === 'user' ? 'SEN' : 'THEIA'}
                    </span>
                    <span className={`${m.rol === 'user' ? 'text-[#A99BFF]/75' : 'text-white/60'} break-words`}>
                      {m.metin.length > 190 ? m.metin.slice(0, 190) + '...' : m.metin}
                    </span>
                    {m.rol === 'assistant' && m.metin.trim().length > 0 && (
                      <button
                        onClick={() => dinlet(gercekIdx, m.metin)}
                        title={konusan === gercekIdx ? 'Durdur' : 'Sesli dinle'}
                        className="shrink-0 text-white/25 hover:text-[#2DD4BF]"
                      >
                        {konusan === gercekIdx ? <Square className="w-2.5 h-2.5" /> : <Volume2 className="w-2.5 h-2.5" />}
                      </button>
                    )}
                  </div>
                );
              })}
              <div ref={sonRef} />
            </div>
          )}

          {(bekliyor || hata) && (
            <div className="mb-1.5 flex items-center gap-1.5 text-[10.5px]">
              {bekliyor && <><Loader2 className="w-3 h-3 animate-spin text-white/35" /><span className="text-white/35">Theia dusunuyor...</span></>}
              {hata && <><AlertTriangle className="w-3 h-3 text-[#EF9F27] shrink-0" /><span className="text-[#EF9F27]">{hata}</span></>}
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <input
              ref={girdiRef}
              value={girdi}
              onChange={(e) => setGirdi(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') gonder(); }}
              placeholder={kayit ? 'dinliyorum...' : 'yaz ya da konus'}
              className="grow bg-transparent border-0 outline-none text-[12.5px] text-white/85 placeholder:text-white/20 py-1"
            />
            <button
              onClick={kayit ? kayitBitir : kayitBasla}
              title={kayit ? 'Bitir ve gonder' : 'Konusmak icin bas'}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[10px] tracking-wider transition-colors ${
                kayit ? 'text-[#EF9F27] bg-[#EF9F27]/[0.12]' : 'text-white/40 hover:text-white/85 hover:bg-white/[0.06]'
              }`}
            >
              {kayit ? <Square className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
              {kayit ? 'BITIR' : 'KONUS'}
            </button>
            <button
              onClick={gonder}
              disabled={!girdi.trim() || bekliyor}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[10px] tracking-wider text-[#7C6EF5] hover:bg-[#7C6EF5]/10 disabled:opacity-30"
            >
              <Send className="w-3 h-3" /> GONDER
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
