/**
 * SEKTÖR 08 // PERSONA
 * İki gerçek kaynak:
 *   1) :8791/api/persona  → ~/bilissel-takip/persona_latest.json (modelin görüşü: özet, takıldığım, açık döngüler)
 *   2) :8777/persona.json → state.db ölçümü (mesaj, oturum, pik saat, saatlik dağılım, n-gram)
 * Uydurma yok: uç okunamazsa hangi uç olduğunu yazar.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { UCLAR } from '../config';
import { UserRound, RefreshCw, AlertTriangle, Sparkles } from 'lucide-react';

interface Profil {
  ozet: string;
  temalar: string[];
  acik_donguler: string[];
  takildigim: string;
  sonraki_adim: string;
  yazildi: string;
  dosya: string;
  yasGun: number;
}

interface Olcum {
  uretim: string;
  kaynak: string;
  mesaj: number;
  kullanici_mesaj: number;
  oturum: number;
  pik_saat: string;
  aktif_saat: number;
  saatlik: number[];
  saatlik_sayi: number[];
  ngram: [string, number][];
  hafiza: number;
}

const sayi = (n: number) => (n ?? 0).toLocaleString('tr-TR');

export const SectorPersona: React.FC = () => {
  const [profil, setProfil] = useState<Profil | null>(null);
  const [olcum, setOlcum] = useState<Olcum | null>(null);
  const [hata, setHata] = useState<string[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [sonCekim, setSonCekim] = useState<number>(0);

  const cek = useCallback(async () => {
    const hatalar: string[] = [];
    try {
      const r = await fetch(`${UCLAR.web}/api/persona`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setProfil((await r.json()) as Profil);
    } catch (e: any) {
      hatalar.push(`/api/persona okunamadı: ${e?.message || e}`);
    }
    try {
      const r2 = await fetch(`${UCLAR.nabiz}/persona.json`, { cache: 'no-store' });
      if (!r2.ok) throw new Error(`HTTP ${r2.status}`);
      setOlcum((await r2.json()) as Olcum);
    } catch (e: any) {
      hatalar.push(`/persona.json okunamadı: ${e?.message || e}`);
    }
    setHata(hatalar);
    setSonCekim(Date.now());
    setYukleniyor(false);
  }, []);

  useEffect(() => {
    cek();
    const t = setInterval(cek, 120000);
    return () => clearInterval(t);
  }, [cek]);

  const saatlik = olcum?.saatlik ?? [];
  const saatlikSayi = olcum?.saatlik_sayi ?? [];

  return (
    <div className="w-full space-y-3">
      {/* Başlık */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-white/10 bg-white/[0.02] px-3 py-2">
        <div className="flex items-center gap-2">
          <UserRound className="w-3.5 h-3.5 text-[#2DD4BF]" />
          <span className="font-mono text-[9px] font-extrabold tracking-[2px] text-[#7C6EF5] uppercase">
            SEKTÖR 08 // PERSONA · KAPTAN PROFİLİ
          </span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[9.5px] text-[#48465B]">
          <span>
            SNAPSHOT <span className="text-[#e6e0f2]">{profil ? `${profil.yasGun} gün önce` : '—'}</span>
          </span>
          <span>
            ÖLÇÜM <span className="text-[#2DD4BF]">{olcum?.kaynak ?? '—'}</span>
          </span>
          <button
            type="button"
            onClick={cek}
            className="flex items-center gap-1 px-2 py-1 rounded-[7px] border border-white/10 hover:border-[#2DD4BF]/50 hover:text-[#2DD4BF] cursor-pointer transition-all"
          >
            <RefreshCw className={`w-3 h-3 ${yukleniyor ? 'animate-spin' : ''}`} />
            YENİLE
          </button>
        </div>
      </div>

      {hata.length > 0 && (
        <div className="rounded-[9px] border border-[#E85D24]/40 bg-[#E85D24]/10 p-3 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-[#E85D24] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-mono text-[11px] font-bold text-[#E85D24] tracking-[1.2px]">KISMİ VERİ</div>
            {hata.map((h) => (
              <div key={h} className="font-sans text-[12px] text-[#e6e0f2]">
                {h}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODELİN GÖRÜŞÜ — sayfanın ana bloğu */}
      <div className="rounded-[14px] border border-[#2DD4BF]/30 bg-gradient-to-br from-[#2DD4BF]/[0.08] to-transparent p-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#2DD4BF]" />
          <span className="font-mono text-[10px] font-extrabold tracking-[2.4px] text-[#2DD4BF] uppercase">
            MODELİN GÖRÜŞÜ
          </span>
          <span className="font-mono text-[9px] text-[#48465B]">persona_latest.json</span>
        </div>

        {profil?.ozet ? (
          <p className="mt-2 font-sans text-[14px] leading-relaxed text-[#f2eeff]">{profil.ozet}</p>
        ) : (
          <p className="mt-2 font-mono text-[11px] text-[#908DA9]">özet yok</p>
        )}

        {profil?.takildigim && (
          <div className="mt-3 border-l-2 border-[#EF9F27]/60 pl-3">
            <div className="font-mono text-[9px] font-extrabold tracking-[2px] text-[#EF9F27] uppercase">
              NEREDE TAKILIYOR
            </div>
            <p className="mt-1 font-sans text-[12.5px] leading-relaxed text-[#e6e0f2]">{profil.takildigim}</p>
          </div>
        )}

        {profil?.sonraki_adim && (
          <div className="mt-3 rounded-[9px] border border-white/10 bg-black/30 px-3 py-2">
            <div className="font-mono text-[9px] font-extrabold tracking-[2px] text-[#7C6EF5] uppercase">
              SONRAKİ ADIM
            </div>
            <div className="mt-0.5 font-mono text-[12px] text-[#2DD4BF]">{profil.sonraki_adim}</div>
          </div>
        )}
      </div>

      {/* Temalar + açık döngüler */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-[12px] border border-white/10 bg-white/[0.02] p-3">
          <div className="font-mono text-[9px] font-extrabold tracking-[2px] text-[#7C6EF5] uppercase">TEMALAR</div>
          <div className="mt-2 space-y-1">
            {(profil?.temalar ?? []).map((t) => (
              <div key={t} className="flex gap-2 text-[12.5px] text-[#e6e0f2]">
                <span className="text-[#2DD4BF] shrink-0">·</span>
                <span>{t}</span>
              </div>
            ))}
            {!profil?.temalar?.length && <div className="font-mono text-[10px] text-[#908DA9]">tema yok</div>}
          </div>
        </div>

        <div className="rounded-[12px] border border-white/10 bg-white/[0.02] p-3">
          <div className="font-mono text-[9px] font-extrabold tracking-[2px] text-[#EF9F27] uppercase">
            AÇIK DÖNGÜLER
          </div>
          <div className="mt-2 space-y-1">
            {(profil?.acik_donguler ?? []).map((d) => (
              <div key={d} className="flex gap-2 text-[12.5px] text-[#e6e0f2]">
                <span className="text-[#EF9F27] shrink-0">·</span>
                <span>{d}</span>
              </div>
            ))}
            {!profil?.acik_donguler?.length && <div className="font-mono text-[10px] text-[#908DA9]">açık döngü yok</div>}
          </div>
        </div>
      </div>

      {/* state.db ölçümü */}
      {olcum && (
        <div className="rounded-[12px] border border-white/10 bg-black/40 p-3">
          <div className="flex items-center justify-between pb-2">
            <span className="font-mono text-[9px] font-extrabold tracking-[2px] text-[#7C6EF5] uppercase">
              ÖLÇÜM · state.db
            </span>
            <span className="font-mono text-[9.5px] text-[#48465B]">{olcum.uretim?.replace('T', ' ')}</span>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {[
              ['MESAJ', sayi(olcum.mesaj)],
              ['KULLANICI', sayi(olcum.kullanici_mesaj)],
              ['OTURUM', sayi(olcum.oturum)],
              ['HAFIZA', sayi(olcum.hafiza)],
              ['PİK SAAT', olcum.pik_saat ?? '—'],
              ['AKTİF SAAT', sayi(olcum.aktif_saat)],
            ].map(([ad, deger]) => (
              <div key={ad} className="rounded-[9px] border border-white/5 bg-white/[0.02] px-2 py-1.5">
                <div className="font-mono text-[8.5px] tracking-[1.4px] text-[#908DA9]">{ad}</div>
                <div className="font-mono text-[14px] font-bold text-white">{deger}</div>
              </div>
            ))}
          </div>

          {/* 24 saatlik ritim */}
          <div className="mt-3">
            <div className="font-mono text-[9px] tracking-[1.8px] text-[#48465B]">24 SAATLİK RİTİM</div>
            <div className="mt-1 flex items-end gap-[2px] h-[46px]">
              {saatlik.map((v, i) => (
                <div
                  key={i}
                  className="flex-1 rounded-t-[2px] bg-[#2DD4BF]/70 hover:bg-[#2DD4BF] transition-colors"
                  style={{ height: `${Math.max(4, Math.round(v * 100))}%` }}
                  title={`${String(i).padStart(2, '0')}:00 · ${saatlikSayi[i] ?? 0} mesaj`}
                />
              ))}
            </div>
            <div className="mt-1 flex justify-between font-mono text-[8.5px] text-[#48465B]">
              <span>00</span>
              <span>06</span>
              <span>12</span>
              <span>18</span>
              <span>23</span>
            </div>
          </div>

          {/* n-gram */}
          <div className="mt-3">
            <div className="font-mono text-[9px] tracking-[1.8px] text-[#48465B]">SIK GEÇEN İKİLİLER</div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {(olcum.ngram ?? []).slice(0, 10).map(([kelime, skor]) => (
                <span
                  key={kelime}
                  className="px-1.5 py-0.5 rounded-[6px] border border-white/10 bg-white/[0.02] font-mono text-[10px] text-[#e6e0f2]"
                  title={`skor ${skor}`}
                >
                  {kelime} <span className="text-[#2DD4BF]">{Math.round(skor * 100)}</span>
                </span>
              ))}
            </div>
          </div>

          <div className="mt-2 pt-2 border-t border-white/5 font-mono text-[9.5px] text-[#48465B] flex flex-wrap justify-between gap-2">
            <span>KAYNAK DOSYA: {profil?.dosya ?? '—'}</span>
            <span>{sonCekim ? `son okuma ${new Date(sonCekim).toLocaleTimeString('tr-TR')}` : '—'} · 120 sn'de bir</span>
          </div>
        </div>
      )}
    </div>
  );
};
