import React, { useEffect, useRef, useState } from 'react';
import { Send, Bot, User, Loader2, AlertTriangle, Plus, Archive, MessageSquare, RefreshCw, Volume2, Square } from 'lucide-react';
import { UCLAR } from '../config';

/**
 * SOHBET + ARŞİV
 * - Sohbetler sunucuda (state.db) durur; tarayıcı geçmişi/verisi silinse de kaybolmaz.
 * - Oturum kimliği sabittir: her mesaj yeni oturum açmaz, bağlam taşınır.
 * - Köprü: :8791/api/oturumlar · /api/oturum/{id} · /api/sohbet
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
  const [oturumId, setOturumId] = useState<string | null>(null);
  const [mesajlar, setMesajlar] = useState<Mesaj[]>([]);
  const [girdi, setGirdi] = useState('');
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [konusan, setKonusan] = useState<number | null>(null);
  const [sesHata, setSesHata] = useState<string | null>(null);
  const sonRef = useRef<HTMLDivElement>(null);
  const sesRef = useRef<HTMLAudioElement | null>(null);

  /**
   * DİNLE — köprü: :8791/api/tts → ~/.hermes/scripts/ses-yonlendir.py
   * Kural sunucuda: 200-1000 karakter senin sesin (ElevenLabs), dışı Emel (ücretsiz).
   */
  const dinlet = async (i: number, metin: string) => {
    if (konusan === i) { sesRef.current?.pause(); setKonusan(null); return; }
    sesRef.current?.pause();
    setSesHata(null);
    setKonusan(i);
    try {
      const r = await fetch(`${UCLAR.web}/api/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: metin }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({} as any));
        throw new Error(d?.hata || `HTTP ${r.status}`);
      }
      const url = URL.createObjectURL(await r.blob());
      const a = new Audio(url);
      sesRef.current = a;
      a.onended = () => { setKonusan(null); URL.revokeObjectURL(url); };
      await a.play();
    } catch (e: any) {
      setSesHata(`Ses üretilemedi: ${e?.message || e}`);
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
    } catch (e: any) {
      setArsivHata(e?.message || String(e));
    }
  };

  useEffect(() => { arsivYukle(); }, []);

  const oturumAc = async (id: string) => {
    setOturumId(id); setHata(null); setMesajlar([]);
    try {
      const r = await fetch(`${UCLAR.web}/api/oturum/${encodeURIComponent(id)}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d?.hata || `HTTP ${r.status}`);
      setMesajlar(d.mesajlar || []);
      setTimeout(() => sonRef.current?.scrollIntoView(), 80);
    } catch (e: any) {
      setHata(e?.message || String(e));
    }
  };

  const yeniSohbet = () => { setOturumId(null); setMesajlar([]); setHata(null); setGirdi(''); };

  const gonder = async () => {
    const metin = girdi.trim();
    if (!metin || bekliyor) return;
    setMesajlar((m) => [...m, { rol: 'user', metin }]);
    setGirdi(''); setBekliyor(true); setHata(null);
    try {
      const r = await fetch(`${UCLAR.web}/api/sohbet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mesaj: metin, oturumId }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.hata || `HTTP ${r.status}`);
      setMesajlar((m) => [...m, { rol: 'assistant', metin: d.cevap }]);
      if (d.oturumId && d.oturumId !== oturumId) setOturumId(d.oturumId);
      arsivYukle();
    } catch (e: any) {
      setHata(`Cevap gelmedi: ${e?.message || e}`);
    } finally {
      setBekliyor(false);
      setTimeout(() => sonRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  };

  return (
    <div className="flex gap-3 h-[calc(100vh-230px)] min-h-[430px]">
      {/* ARŞİV */}
      <div className="w-[300px] shrink-0 rounded-xl border border-white/10 bg-black/40 flex flex-col">
        <div className="px-3 py-2.5 border-b border-white/10 flex items-center gap-2">
          <Archive className="w-3.5 h-3.5 text-[#7C6EF5]" />
          <span className="text-[10px] tracking-[0.2em] text-white/60">ARŞİV · {oturumlar.length}</span>
          <button onClick={arsivYukle} title="Yenile" className="ml-auto text-white/35 hover:text-white/80">
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={yeniSohbet}
            className="flex items-center gap-1 rounded border border-[#7C6EF5]/40 px-1.5 py-0.5 text-[10px] text-[#7C6EF5] hover:bg-[#7C6EF5]/10"
          >
            <Plus className="w-3 h-3" /> YENİ
          </button>
        </div>

        <div className="grow overflow-y-auto">
          {arsivHata && (
            <div className="p-3 text-[11px] text-[#EF9F27] flex gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {arsivHata}
            </div>
          )}
          {!arsivHata && oturumlar.length === 0 && (
            <div className="p-3 text-[11px] text-white/35">arşiv boş</div>
          )}
          {oturumlar.map((o) => (
            <button
              key={o.id}
              onClick={() => oturumAc(o.id)}
              className={`w-full text-left px-3 py-2 border-b border-white/5 hover:bg-white/5 ${
                oturumId === o.id ? 'bg-[#7C6EF5]/15 border-l-2 border-l-[#7C6EF5]' : ''
              }`}
            >
              <div className="text-[11.5px] text-white/85 truncate">{o.baslik}</div>
              <div className="flex items-center gap-2 mt-0.5 text-[9.5px] text-white/35 font-mono">
                <span>{tarih(o.baslangic)}</span>
                <span className="flex items-center gap-0.5"><MessageSquare className="w-2.5 h-2.5" />{o.mesaj}</span>
                {o.kaynak && <span className="truncate">{o.kaynak}</span>}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* SOHBET */}
      <div className="grow rounded-xl border border-white/10 bg-black/40 flex flex-col">
        <div className="px-4 py-2.5 border-b border-white/10 flex items-center gap-2">
          <Bot className="w-4 h-4 text-[#7C6EF5]" />
          <span className="text-[10px] tracking-[0.2em] text-white/60">
            {oturumId ? `OTURUM · ${oturumId.slice(0, 22)}` : 'YENİ SOHBET · SUNUCUDA SAKLANIR'}
          </span>
          <span className="ml-auto text-[9.5px] text-white/30">:8642 oturum API · tam geçmiş</span>
        </div>

        <div className="grow overflow-y-auto px-4 py-3 space-y-3">
          {mesajlar.length === 0 && !hata && (
            <div className="text-[11.5px] text-white/35">
              Soldan bir oturum seç (tam geçmiş yüklenir) ya da yazmaya başla — yeni oturum açılır.
            </div>
          )}
          {mesajlar.map((m, i) => (
            <div key={i} className={`flex gap-2 ${m.rol === 'user' ? 'justify-end' : ''}`}>
              {m.rol === 'assistant' && <Bot className="w-4 h-4 mt-1 shrink-0 text-[#2DD4BF]" />}
              <div className={`max-w-[78%] rounded-xl px-3 py-2 text-[12.5px] leading-relaxed whitespace-pre-wrap break-words ${
                m.rol === 'user'
                  ? 'bg-[#7C6EF5]/20 border border-[#7C6EF5]/30 text-white/90'
                  : 'bg-white/5 border border-white/10 text-white/85'
              }`}>
                {m.metin}
                {!!m.arac?.length && (
                  <div className="text-[9.5px] text-white/30 mt-1 font-mono">🔧 {m.arac.join(' · ')}</div>
                )}
                {m.rol === 'assistant' && m.metin.trim().length > 0 && (
                  <button
                    onClick={() => dinlet(i, m.metin)}
                    title="Sesli dinle (200-1000 karakter: senin sesin)"
                    className="mt-1.5 flex items-center gap-1 text-[9.5px] tracking-wider text-white/35 hover:text-[#2DD4BF]"
                  >
                    {konusan === i ? <Square className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                    {konusan === i ? 'DURDUR' : 'DİNLE'}
                  </button>
                )}
              </div>
              {m.rol === 'user' && <User className="w-4 h-4 mt-1 shrink-0 text-white/40" />}
            </div>
          ))}
          {sesHata && (
            <div className="flex items-start gap-2 text-[11.5px] text-[#EF9F27]">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {sesHata}
            </div>
          )}
          {hata && (
            <div className="flex items-start gap-2 text-[12px] text-[#EF9F27]">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {hata}
            </div>
          )}
          {bekliyor && (
            <div className="flex items-center gap-2 text-[12px] text-white/40">
              <Loader2 className="w-4 h-4 animate-spin" /> Theia yazıyor…
            </div>
          )}
          <div ref={sonRef} />
        </div>

        <div className="p-3 border-t border-white/10 flex items-center gap-2">
          <input
            value={girdi}
            onChange={(e) => setGirdi(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') gonder(); }}
            placeholder="Theia'ya yaz…"
            className="grow bg-black/50 border border-white/12 rounded-lg px-3 py-2 text-[12.5px] text-white/90 outline-none focus:border-[#7C6EF5]/50"
          />
          <button
            onClick={gonder}
            disabled={bekliyor || !girdi.trim()}
            className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[#7C6EF5]/40 text-[#7C6EF5] text-[11px] tracking-wider disabled:opacity-40 hover:bg-[#7C6EF5]/10"
          >
            <Send className="w-3.5 h-3.5" /> GÖNDER
          </button>
        </div>
      </div>
    </div>
  );
};
