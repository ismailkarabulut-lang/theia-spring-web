import React, { useEffect, useState, useCallback } from 'react';
import { ShieldAlert, RefreshCw, Server, AlertTriangle, CheckCircle2 } from 'lucide-react';

/**
 * Olay Günlüğü — gerçek kaynak: ~/.hermes/logs + systemctl --user (uç: :8791/api/olaylar)
 * Uydurma olay üretmez. Uç kapalıysa bunu açıkça söyler.
 */
interface OlayGrubu {
  imza: string;
  seviye: 'bad' | 'warn';
  kaynak: string;
  adet: number;
  son: string;
  ornek: string;
}
interface ServisDurum { ad: string; durum: string; }
interface OlayYaniti {
  generatedAt: string;
  kaynak: string;
  okumaMs: number;
  ozet: { hata: number; uyari: number; servisSayisi: number };
  servisler: ServisDurum[];
  gruplar: OlayGrubu[];
  hata: string | null;
}

const UC = (import.meta as any).env?.VITE_OLAY_UC || 'http://127.0.0.1:8791';

interface SectorOlayProps {
  onSayac?: (hata: number) => void;
}

export const SectorOlay: React.FC<SectorOlayProps> = ({ onSayac }) => {
  const [veri, setVeri] = useState<OlayYaniti | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [yukleniyor, setYukleniyor] = useState<boolean>(true);

  const getir = useCallback(async () => {
    setYukleniyor(true);
    try {
      const r = await fetch(`${UC}/api/olaylar`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d: OlayYaniti = await r.json();
      setVeri(d);
      setHata(d.hata || null);
      onSayac?.(d.ozet?.hata ?? 0);
    } catch (e: any) {
      setHata(`Uç okunamadı: ${e?.message || e}. Sunucu kapalıysa: node server.js (port 8791)`);
      onSayac?.(0);
    } finally {
      setYukleniyor(false);
    }
  }, [onSayac]);

  useEffect(() => {
    getir();
    const t = setInterval(getir, 30000);
    return () => clearInterval(t);
  }, [getir]);

  const seviyeRenk = (s: string) =>
    s === 'bad' ? 'text-[#EF9F27] border-[#EF9F27]/40 bg-[#EF9F27]/10'
                : 'text-[#7C6EF5] border-[#7C6EF5]/40 bg-[#7C6EF5]/10';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-black/40 px-4 py-3">
        <ShieldAlert className="w-4 h-4 text-[#EF9F27]" />
        <span className="text-[11px] tracking-[0.22em] text-white/70">OLAY GÜNLÜĞÜ · SON 24 SAAT</span>
        {veri && (
          <>
            <span className="text-[11px] px-2 py-0.5 rounded border border-[#EF9F27]/40 text-[#EF9F27]">
              {veri.ozet.hata} HATA
            </span>
            <span className="text-[11px] px-2 py-0.5 rounded border border-[#7C6EF5]/40 text-[#7C6EF5]">
              {veri.ozet.uyari} UYARI
            </span>
          </>
        )}
        <button
          onClick={getir}
          className="ml-auto flex items-center gap-2 text-[11px] px-3 py-1.5 rounded-lg border border-white/15 hover:border-white/30"
        >
          <RefreshCw className={`w-3 h-3 ${yukleniyor ? 'animate-spin' : ''}`} /> YENİLE
        </button>
      </div>

      {hata && (
        <div className="rounded-xl border border-[#EF9F27]/40 bg-[#EF9F27]/10 px-4 py-3 text-[12px] text-[#EF9F27] flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{hata}</span>
        </div>
      )}

      {veri && (
        <div className="grid gap-3 md:grid-cols-4">
          {veri.servisler?.map((s) => (
            <div key={s.ad} className="rounded-xl border border-white/10 bg-black/40 px-4 py-3 flex items-center gap-2">
              {s.durum === 'active'
                ? <CheckCircle2 className="w-4 h-4 text-[#2DD4BF]" />
                : <AlertTriangle className="w-4 h-4 text-[#EF9F27]" />}
              <div>
                <div className="text-[11px] tracking-wider text-white/80">{s.ad}</div>
                <div className={`text-[10px] ${s.durum === 'active' ? 'text-[#2DD4BF]' : 'text-[#EF9F27]'}`}>
                  {s.durum}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-white/10 bg-black/40 overflow-hidden">
        <div className="px-4 py-3 border-b border-white/10 flex items-center gap-2">
          <Server className="w-4 h-4 text-white/50" />
          <span className="text-[11px] tracking-[0.22em] text-white/60">TEKRAR EDEN OLAYLAR</span>
        </div>
        <div className="divide-y divide-white/5">
          {!veri && !hata && <div className="px-4 py-6 text-[12px] text-white/40">okunuyor…</div>}
          {veri?.gruplar?.length === 0 && (
            <div className="px-4 py-6 text-[12px] text-white/40">Son 24 saatte hata/uyarı kaydı yok.</div>
          )}
          {veri?.gruplar?.map((g, i) => (
            <div key={i} className="px-4 py-2.5 flex items-start gap-3">
              <span className={`shrink-0 text-[10px] px-2 py-0.5 rounded border ${seviyeRenk(g.seviye)}`}>
                {g.adet}×
              </span>
              <div className="min-w-0">
                <div className="text-[12px] text-white/85 truncate">{g.imza}</div>
                <div className="text-[10px] text-white/40 mt-0.5">
                  {g.kaynak} · son: {new Date(g.son).toLocaleString('tr-TR')}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="text-[10px] text-white/35 px-1">
        Kaynak: {veri?.kaynak || '~/.hermes/logs/*.log + systemctl --user'} · okuma {veri?.okumaMs ?? '—'} ms · uç {UC}
      </div>
    </div>
  );
};
