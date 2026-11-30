import React, { useEffect, useRef, useState } from 'react';
import { Send, Loader2, Brain, Sparkles, AlertTriangle, ChevronDown, ChevronUp, Radio, Volume2, Copy, Check } from 'lucide-react';
import { Bicim } from './Bicim';

/**
 * İÇ SES — Kaptan 2.0
 * Tasarım kuralı (Patron 29.11): üstte doğal akış, altta bilgi alanı.
 * Düşünce akışı DeepSeek'in reasoning_content'i; canlı akar, katlanabilir.
 * Ses yok — yazılı. Backend: danisan-servisi.py (:8792, SSE).
 */

const UC = 'http://127.0.0.1:8792';

interface Asama { adim: number; ne: string; detay: string }
interface Kayit { soru: string; cevap: string; dusunce: string; token: number; usd: number; parca: number; aday: number; sure: number }

export const SectorIcSes: React.FC = () => {
  const [soru, setSoru] = useState('');
  const [calisiyor, setCalisiyor] = useState(false);
  const [asama, setAsama] = useState<Asama | null>(null);
  const [dusunce, setDusunce] = useState('');
  const [taslak, setTaslak] = useState('');
  const [sonuc, setSonuc] = useState<Kayit | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [dusunceAcik, setDusunceAcik] = useState(true);
  const [denetim, setDenetim] = useState(false);
  const [gecmis, setGecmis] = useState<Kayit[]>([]);
  const [konusan, setKonusan] = useState(false);
  const [kopyalandi, setKopyalandi] = useState(false);
  const sesRef = useRef<HTMLAudioElement | null>(null);

  const dusunceRef = useRef<HTMLDivElement>(null);
  const cevapRef = useRef<HTMLDivElement>(null);
  const birikim = useRef({ d: '', c: '' });
  const zaman = useRef<number | null>(null);

  /* Akışı 120 ms'de bir ekrana bas: 9.000+ SSE parçası tek tek render edilirse donar. */
  const bosalt = () => {
    if (birikim.current.d) {
      const eklenecek = birikim.current.d;
      birikim.current.d = '';
      setDusunce((o) => (o + eklenecek).slice(-12000));
    }
    if (birikim.current.c) {
      const eklenecek = birikim.current.c;
      birikim.current.c = '';
      setTaslak((o) => o + eklenecek);
    }
    zaman.current = null;
  };

  const planla = () => {
    if (zaman.current === null) zaman.current = window.setTimeout(bosalt, 120);
  };

  useEffect(() => {
    dusunceRef.current?.scrollTo({ top: dusunceRef.current.scrollHeight });
  }, [dusunce]);

  // Açılışta geçmişi ayna.db'den çek (servis /gecmis). Konuşmalar kalıcı.
  useEffect(() => {
    (async () => {
      try {
        const r = await fetch(`${UC}/gecmis`, { method: 'POST' });
        const d = await r.json();
        const k: Kayit[] = (d.kayitlar || []).map((x: any) => ({
          soru: x.soru, cevap: x.cevap, dusunce: '', token: x.token || 0,
          usd: x.usd || 0, parca: x.parca || 0, aday: 0, sure: 0,
        }));
        /* Aynı soru birden çok kez kayıtlı (tekrar koşular) → çipler tekrarlanıyordu.
           Soruya göre tekilleştir, en yeni ilk sırada kalsın. */
        const tekil = Array.from(new Map(k.map((x) => [x.soru, x])).values());
        if (tekil.length) setGecmis(tekil.slice(0, 12));
      } catch { /* servis kapalıysa sessiz geç */ }
    })();
  }, []);

  useEffect(() => {
    cevapRef.current?.scrollTo({ top: cevapRef.current.scrollHeight });
  }, [taslak]);

  // Cevap akmaya başlayınca düşünce panelini katla; kullanıcı isterse geri açar.
  useEffect(() => {
    if (taslak.length > 0 && !denetim) setDusunceAcik(false);
  }, [taslak.length > 0, denetim]);

  const sor = async (metinVer?: string) => {
    const s = (metinVer ?? soru).trim();
    if (!s || calisiyor) return;
    setCalisiyor(true);
    setHata(null);
    setAsama(null);
    setDusunce('');
    setTaslak('');
    setSonuc(null);
    setDenetim(false);
    setDusunceAcik(true);
    birikim.current = { d: '', c: '' };

    try {
      const yanit = await fetch(`${UC}/sor`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ soru: s }),
      });
      if (!yanit.ok || !yanit.body) throw new Error(`HTTP ${yanit.status}`);

      const okuyucu = yanit.body.getReader();
      const cozucu = new TextDecoder();
      let tampon = '';
      let ilkCevap = '';
      let dusunceTum = '';

      for (;;) {
        const { value, done } = await okuyucu.read();
        if (done) break;
        tampon += cozucu.decode(value, { stream: true });
        const bloklar = tampon.split('\n\n');
        tampon = bloklar.pop() || '';
        for (const blok of bloklar) {
          const adSatiri = blok.split('\n').find((x) => x.startsWith('event: '));
          const veriSatiri = blok.split('\n').find((x) => x.startsWith('data: '));
          if (!adSatiri || !veriSatiri) continue;
          const ad = adSatiri.slice(7).trim();
          let veri: any = {};
          try { veri = JSON.parse(veriSatiri.slice(6)); } catch { continue; }

          if (ad === 'adim') setAsama({ adim: veri.adim, ne: veri.ne, detay: veri.detay });
          else if (ad === 'dusunce') { birikim.current.d += veri.parca || ''; dusunceTum += veri.parca || ''; planla(); }
          else if (ad === 'cevap') {
            if (veri.temizle || veri.son) {
              if (zaman.current !== null) { clearTimeout(zaman.current); zaman.current = null; }
              birikim.current.c = '';
            }
            if (veri.temizle) { ilkCevap = ''; setTaslak(''); setDenetim(true); setDusunceAcik(true); }
            if (veri.son) setTaslak(veri.parca || '');
            else { birikim.current.c += veri.parca || ''; ilkCevap += veri.parca || ''; planla(); }
          } else if (ad === 'hata') setHata(veri.mesaj || 'bilinmeyen hata');
          else if (ad === 'bitti') {
            bosalt();
            const yeni: Kayit = {
              soru: s, cevap: '', dusunce: dusunceTum, token: veri.token || 0,
              usd: veri.usd || 0, parca: veri.parca || 0, aday: veri.aday || 0, sure: veri.sure || 0,
            };
            setAsama(null);
            setSonuc(yeni);
            setGecmis((g) => [{ ...yeni }, ...g.filter((x) => x.soru !== yeni.soru)].slice(0, 12));
          }
        }
      }
    } catch (e: any) {
      setHata(e?.message || String(e));
    } finally {
      setCalisiyor(false);
      setSoru('');
    }
  };

  const dinlet = async (metin: string) => {
    if (!metin.trim()) return;
    if (konusan) { sesRef.current?.pause(); setKonusan(false); return; }
    try {
      const r = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: metin }) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const ham = await r.arrayBuffer();
      const a = new Audio(URL.createObjectURL(new Blob([ham], { type: 'audio/mpeg' })));
      sesRef.current = a;
      a.onended = () => setKonusan(false);
      await a.play();
      setKonusan(true);
    } catch (e: any) { setHata(`Ses üretilemedi: ${e?.message || e}`); setKonusan(false); }
  };

  const kopyala = async (metin: string) => {
    try { await navigator.clipboard.writeText(metin); setKopyalandi(true); setTimeout(() => setKopyalandi(false), 1400); }
    catch { setHata('Panoya kopyalanamadı.'); }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-190px)] min-h-[520px] rounded-xl border border-white/[0.07] bg-black/40 overflow-hidden">
      {/* başlık + aşama şeridi */}
      <div className="shrink-0 border-b border-white/[0.07] px-4 py-2.5 flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Radio className={`w-3.5 h-3.5 ${calisiyor ? 'text-[#7C6EF5] animate-pulse' : 'text-white/25'}`} />
          <span className="font-mono text-[10px] font-extrabold tracking-[2.5px] text-white/55">İÇ SES</span>
          <span className="font-mono text-[9px] text-white/20">KAPTAN 2.0</span>
        </div>
        {asama && (
          <div className="flex items-center gap-2 ml-2">
            <span className="font-mono text-[9px] px-1.5 py-0.5 rounded border border-[#7C6EF5]/40 text-[#A99BFF]">
              {asama.adim}/4
            </span>
            <span className="font-mono text-[10px] text-white/60">{asama.ne}</span>
            <span className="font-mono text-[9px] text-white/30 truncate max-w-[420px]">{asama.detay}</span>
          </div>
        )}
        {sonuc && (
          <span className="ml-auto font-mono text-[9px] text-white/25">
            {sonuc.parca}{sonuc.aday ? `/${sonuc.aday}` : ''} parça
            {sonuc.sure ? ` · ${sonuc.sure}s` : ''} · {sonuc.token} token · ${sonuc.usd.toFixed(5)}
          </span>
        )}
      </div>

      {/* içerik */}
      <div ref={cevapRef} className="grow overflow-y-auto px-4 py-3 space-y-3">
        {!taslak && !dusunce && !hata && (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-center">
            <Sparkles className="w-5 h-5 text-white/15" />
            <p className="text-[13px] text-white/35 max-w-[460px] leading-relaxed">
              Arşivine bakar, geçmişi ve bugünü tartar, sonra ne olacağını senaryolarla söyler.
              Kesinlik iddiası yok — yorum üretir.
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-2 max-w-[620px]">
              {['Bu hafta ne yaptım?', 'Açık işlerin gerçek durumu ne?', 'Nerede aynı hatayı tekrar ediyorum?', 'Önümüzdeki ay beni ne bekliyor?'].map((o) => (
                <button key={o} type="button" onClick={() => { setSoru(o); sor(o); }}
                  className="rounded-full border border-white/10 px-3 py-1.5 text-[12px] text-white/40 hover:text-white/80 hover:border-white/25 transition-colors">
                  {o}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* düşünce akışı */}
        {(dusunce || calisiyor) && (
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.015]">
            <button
              type="button"
              onClick={() => setDusunceAcik((v) => !v)}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left"
            >
              <Brain className={`w-3 h-3 ${calisiyor ? 'text-[#7C6EF5]' : 'text-white/25'}`} />
              <span className="font-mono text-[9px] tracking-[1.5px] text-white/35">DÜŞÜNÜYOR</span>
              {dusunce && <span className="font-mono text-[9px] text-white/20">{dusunce.length} kr</span>}
              {dusunceAcik ? <ChevronUp className="w-3 h-3 text-white/25 ml-auto" /> : <ChevronDown className="w-3 h-3 text-white/25 ml-auto" />}
            </button>
            {dusunceAcik && (
              <div ref={dusunceRef} className="max-h-[34vh] overflow-y-auto px-2.5 pb-2 font-mono text-[10.5px] leading-relaxed text-white/35 whitespace-pre-wrap">
                {dusunce || '…'}
              </div>
            )}
          </div>
        )}

        {/* cevap */}
        {taslak && (
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className={`font-mono text-[9px] tracking-[1.5px] px-1.5 py-0.5 rounded border ${
                sonuc ? 'text-[#2DD4BF] border-[#2DD4BF]/30'
                      : asama?.adim === 4 ? 'text-[#E8B86D] border-[#E8B86D]/30'
                      : 'text-white/30 border-white/10'
              }`}>
                {sonuc ? 'DENETLENMİŞ ✓' : asama?.adim === 4 ? 'DENETLENMİŞ · YAZIYOR' : 'TASLAK · DENETİM SÜRÜYOR'}
              </span>
            </div>
            <div className="max-w-[68ch] text-[15.5px] leading-[1.72] text-white/[0.88] break-words">
              <Bicim metin={taslak} />
            </div>
            <div className="mt-3 flex items-center gap-2 text-[11px] text-white/25">
              <button type="button" onClick={() => dinlet(taslak)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1 hover:text-[#FFD689] hover:border-[#FFD689]/40 transition-colors">
                <Volume2 className="w-3 h-3" /> {konusan ? 'durdur' : 'seslendir · Emel'}
              </button>
              <button type="button" onClick={() => kopyala(taslak)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1 hover:text-white/70 transition-colors">
                {kopyalandi ? <><Check className="w-3 h-3" /> kopyalandı</> : <><Copy className="w-3 h-3" /> kopyala</>}
              </button>
            </div>
          </div>
        )}

        {hata && (
          <div className="flex items-start gap-2 rounded-lg border border-[#EF9F27]/40 bg-[#EF9F27]/10 px-3 py-2">
            <AlertTriangle className="w-3.5 h-3.5 text-[#EF9F27] mt-0.5 shrink-0" />
            <span className="text-[11.5px] text-[#EF9F27]">{hata}</span>
          </div>
        )}
      </div>

      {/* geçmiş şeridi */}
      {gecmis.length > 0 && (
        <div className="shrink-0 border-t border-white/[0.05] px-3 py-1.5 flex gap-1.5 overflow-x-auto">
          {gecmis.map((g, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                // Geçmiş kaydı AÇ: cevabı göster, yeni bir koşu başlatma.
                setSonuc(g);
                setTaslak(g.cevap || '');
                setDusunce(g.dusunce || '');
                setAsama(null);
                setHata(null);
                setDenetim(true);
                setSoru('');
              }}
              className="shrink-0 font-mono text-[9px] text-white/30 hover:text-white/70 border border-white/10 rounded px-1.5 py-0.5 max-w-[220px] truncate"
            >
              {g.soru}
            </button>
          ))}
        </div>
      )}

      {/* giriş */}
      <div className="shrink-0 border-t border-white/[0.07] px-3 py-2 flex items-center gap-2">
        <input
          value={soru}
          onChange={(e) => setSoru(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') sor(); }}
          placeholder={calisiyor ? 'düşünüyor…' : 'bir şey sor'}
          className="grow bg-transparent border-0 outline-none text-[12.5px] text-white/85 placeholder:text-white/20 py-1"
        />
        <button
          type="button"
          onClick={() => sor()}
          disabled={!soru.trim() || calisiyor}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[10px] tracking-wider text-[#7C6EF5] hover:bg-[#7C6EF5]/10 disabled:opacity-30"
        >
          {calisiyor ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
          SOR
        </button>
      </div>
    </div>
  );
};
