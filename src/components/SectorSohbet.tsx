import React, { useRef, useState } from 'react';
import { Send, Bot, User, Loader2, AlertTriangle } from 'lucide-react';
import { UCLAR } from '../config';

/**
 * SOHBET — gerçek Theia yanıtı.
 * Köprü: POST :8791/api/sohbet → Hermes gateway /v1/responses (model hermes-agent).
 * Cevap gelmezse "gelmedi" der; uydurma yanıt üretmez.
 */
interface Mesaj {
  kim: 'ben' | 'theia';
  metin: string;
  sureMs?: number;
  hata?: boolean;
}

export const SectorSohbet: React.FC = () => {
  const [mesajlar, setMesajlar] = useState<Mesaj[]>([
    { kim: 'theia', metin: 'Köprü açık. Yazdığın her şey Hermes gateway üzerinden Theia\'ya gider; cevap buraya düşer.' },
  ]);
  const [girdi, setGirdi] = useState('');
  const [bekliyor, setBekliyor] = useState(false);
  const sonRef = useRef<HTMLDivElement>(null);

  const gonder = async () => {
    const metin = girdi.trim();
    if (!metin || bekliyor) return;
    setMesajlar((m) => [...m, { kim: 'ben', metin }]);
    setGirdi('');
    setBekliyor(true);
    try {
      const r = await fetch(`${UCLAR.web}/api/sohbet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mesaj: metin }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.hata || `HTTP ${r.status}`);
      setMesajlar((m) => [...m, { kim: 'theia', metin: d.cevap, sureMs: d.sureMs }]);
    } catch (e: any) {
      setMesajlar((m) => [...m, { kim: 'theia', metin: `Cevap gelmedi: ${e?.message || e}`, hata: true }]);
    } finally {
      setBekliyor(false);
      setTimeout(() => sonRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  };

  return (
    <div className="rounded-xl border border-white/10 bg-black/40 flex flex-col h-[calc(100vh-230px)] min-h-[420px]">
      <div className="px-4 py-3 border-b border-white/10 flex items-center gap-2">
        <Bot className="w-4 h-4 text-[#7C6EF5]" />
        <span className="text-[11px] tracking-[0.22em] text-white/60">SOHBET · HERMES GATEWAY</span>
        <span className="ml-auto text-[10px] text-white/35">{UCLAR.web} → :8642/v1/responses</span>
      </div>

      <div className="grow overflow-y-auto px-4 py-3 space-y-3">
        {mesajlar.map((m, i) => (
          <div key={i} className={`flex gap-2 ${m.kim === 'ben' ? 'justify-end' : ''}`}>
            {m.kim === 'theia' && (m.hata
              ? <AlertTriangle className="w-4 h-4 mt-1 shrink-0 text-[#EF9F27]" />
              : <Bot className="w-4 h-4 mt-1 shrink-0 text-[#2DD4BF]" />)}
            <div className={`max-w-[76%] rounded-xl px-3 py-2 text-[12.5px] leading-relaxed whitespace-pre-wrap ${
              m.kim === 'ben'
                ? 'bg-[#7C6EF5]/20 border border-[#7C6EF5]/30 text-white/90'
                : m.hata
                  ? 'bg-[#EF9F27]/10 border border-[#EF9F27]/35 text-[#EF9F27]'
                  : 'bg-white/5 border border-white/10 text-white/85'
            }`}>
              {m.metin}
              {typeof m.sureMs === 'number' && (
                <div className="text-[10px] text-white/35 mt-1">{(m.sureMs / 1000).toFixed(1)} sn</div>
              )}
            </div>
            {m.kim === 'ben' && <User className="w-4 h-4 mt-1 shrink-0 text-white/40" />}
          </div>
        ))}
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
  );
};
