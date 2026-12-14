/**
 * SEKTÖR 08 // KULLANIM
 * Kaynak: laptop — theia-nabiz :8777/usage.json (state.db/session_model_usage)
 * Rakamlar ölçümdür; uç okunamazsa "okunamadı" der, tahmin yazmaz.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { UCLAR } from '../config';
import { BarChart3, RefreshCw, AlertTriangle } from 'lucide-react';

interface Pencere {
  oturum: number;
  cagri: number;
  giris: number;
  cikis: number;
  cache: number;
  usd: number;
}

interface Gunluk {
  gun: string;
  usd: number;
  cagri: number;
}

interface Model {
  model: string;
  token: number;
  usd: number;
}

interface Kullanim {
  pencereler: { bugun: Pencere; yediGun: Pencere; otuzGun: Pencere };
  gunluk: Gunluk[];
  modeller: Model[];
  saat: string;
  kaynak: string;
}

const dolar = (n: number) =>
  '$' + (n ?? 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const sayi = (n: number) => (n ?? 0).toLocaleString('tr-TR');

const baytKisa = (n: number) => {
  const v = n ?? 0;
  if (v >= 1_000_000_000) return (v / 1_000_000_000).toFixed(2) + ' G';
  if (v >= 1_000_000) return (v / 1_000_000).toFixed(1) + ' M';
  if (v >= 1_000) return (v / 1_000).toFixed(0) + ' B';
  return String(v);
};

const gunEtiket = (gun: string) => {
  const p = gun.split('-');
  return p.length === 3 ? `${p[2]}.${p[1]}` : gun;
};

interface KullanimProps {
  sampleIntervalMs: number;
  onSetSampleInterval: (ms: number) => void;
}

export const SectorKullanim: React.FC<KullanimProps> = ({ sampleIntervalMs, onSetSampleInterval }) => {
  const [veri, setVeri] = useState<Kullanim | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [sonCekim, setSonCekim] = useState<number>(0);

  const cek = useCallback(async () => {
    try {
      const r = await fetch(`${UCLAR.nabiz}/usage.json`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`nabız ucu HTTP ${r.status}`);
      const d = (await r.json()) as Kullanim;
      if (!d?.pencereler?.bugun) throw new Error('usage.json beklenen biçimde değil');
      setVeri(d);
      setHata(null);
      setSonCekim(Date.now());
    } catch (e: any) {
      setHata(e?.message || 'kullanım okunamadı');
    } finally {
      setYukleniyor(false);
    }
  }, []);

  useEffect(() => {
    cek();
    const t = setInterval(cek, 60000);
    return () => clearInterval(t);
  }, [cek]);

  const pen = veri?.pencereler;
  const gunluk = veri?.gunluk ?? [];
  const modeller = veri?.modeller ?? [];
  const enBuyuk = Math.max(0.0001, ...gunluk.map((g) => g.usd));
  const modelToplam = modeller.reduce((a, m) => a + (m.usd ?? 0), 0) || 1;

  const PencereKarti = ({ ad, p, vurgu }: { ad: string; p: Pencere; vurgu?: boolean }) => (
    <div
      className={`rounded-[12px] border p-3 ${
        vurgu ? 'border-[#2DD4BF]/40 bg-[#2DD4BF]/[0.06]' : 'border-white/10 bg-white/[0.02]'
      }`}
    >
      <div className="font-mono text-[9px] font-extrabold tracking-[2px] text-[#7C6EF5] uppercase">{ad}</div>
      <div className={`mt-1 font-mono text-[22px] font-extrabold ${vurgu ? 'text-[#2DD4BF]' : 'text-white'}`}>
        {dolar(p.usd)}
      </div>
      <div className="mt-1.5 space-y-0.5 font-mono text-[10px] text-[#908DA9]">
        <div className="flex justify-between">
          <span>ÇAĞRI</span>
          <span className="text-[#e6e0f2]">{sayi(p.cagri)}</span>
        </div>
        <div className="flex justify-between">
          <span>OTURUM</span>
          <span className="text-[#e6e0f2]">{sayi(p.oturum)}</span>
        </div>
        <div className="flex justify-between">
          <span>GİRİŞ / ÇIKIŞ</span>
          <span className="text-[#e6e0f2]">
            {baytKisa(p.giris)} / {baytKisa(p.cikis)}
          </span>
        </div>
        <div className="flex justify-between">
          <span>CACHE</span>
          <span className="text-[#e6e0f2]">{baytKisa(p.cache)}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="w-full space-y-3">
      {/* Başlık */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-white/10 bg-white/[0.02] px-3 py-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-3.5 h-3.5 text-[#2DD4BF]" />
          <span className="font-mono text-[9px] font-extrabold tracking-[2px] text-[#7C6EF5] uppercase">
            SEKTÖR 08 // KULLANIM · BÜTÇE
          </span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[9.5px] text-[#48465B]">
          <span>
            KAYNAK <span className="text-[#2DD4BF]">{veri?.kaynak ?? '—'}</span>
          </span>
          <span>
            ÖLÇÜM <span className="text-[#e6e0f2]">{veri?.saat ?? '—'}</span>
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

      {hata && (
        <div className="flex items-start gap-2 rounded-[9px] border border-[#E85D24]/40 bg-[#E85D24]/10 p-3">
          <AlertTriangle className="w-4 h-4 text-[#E85D24] shrink-0 mt-0.5" />
          <div>
            <div className="font-mono text-[11px] font-bold text-[#E85D24] tracking-[1.2px]">KULLANIM OKUNAMADI</div>
            <div className="font-sans text-[12px] text-[#e6e0f2] mt-0.5">{hata}</div>
            <div className="font-mono text-[10px] text-[#908DA9] mt-1">uç: {UCLAR.nabiz}/usage.json</div>
          </div>
        </div>
      )}

      {!veri && !hata && (
        <div className="font-mono text-[11px] text-[#908DA9] py-10 text-center">okunuyor…</div>
      )}

      {pen && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <PencereKarti ad="BUGÜN" p={pen.bugun} vurgu />
            <PencereKarti ad="7 GÜN" p={pen.yediGun} />
            <PencereKarti ad="30 GÜN" p={pen.otuzGun} />
          </div>

          {/* Günlük harcama */}
          <div className="rounded-[12px] border border-white/10 bg-black/40 p-3">
            <div className="flex items-center justify-between pb-2">
              <span className="font-mono text-[9px] font-extrabold tracking-[2px] text-[#7C6EF5] uppercase">
                GÜNLÜK HARCAMA
              </span>
              <span className="font-mono text-[9.5px] text-[#48465B]">son {gunluk.length} gün · $</span>
            </div>
            <div className="flex items-end gap-2 h-[120px]">
              {gunluk.map((g) => {
                const h = Math.max(3, Math.round((g.usd / enBuyuk) * 100));
                return (
                  <div key={g.gun} className="flex-1 flex flex-col items-center justify-end gap-1 h-full">
                    <span className="font-mono text-[9px] text-[#e6e0f2]">{g.usd.toFixed(2)}</span>
                    <div
                      className="w-full rounded-t-[4px] bg-gradient-to-t from-[#7C6EF5]/40 to-[#2DD4BF] transition-all"
                      style={{ height: `${h}%` }}
                      title={`${g.gun} · ${dolar(g.usd)} · ${sayi(g.cagri)} çağrı`}
                    />
                    <span className="font-mono text-[9px] text-[#48465B]">{gunEtiket(g.gun)}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Modeller */}
          <div className="rounded-[12px] border border-white/10 bg-black/40 p-3">
            <div className="flex items-center justify-between pb-2">
              <span className="font-mono text-[9px] font-extrabold tracking-[2px] text-[#7C6EF5] uppercase">
                MODEL DAĞILIMI · 30 GÜN
              </span>
              <span className="font-mono text-[9.5px] text-[#48465B]">
                {dolar(modelToplam)} · {modeller.length} model
              </span>
            </div>
            <div className="space-y-1.5">
              {modeller.map((m) => {
                const pay = Math.round(((m.usd ?? 0) / modelToplam) * 100);
                return (
                  <div key={m.model} className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-[#e6e0f2] w-[46%] truncate" title={m.model}>
                      {m.model}
                    </span>
                    <div className="flex-1 h-[6px] rounded-full bg-white/5 overflow-hidden">
                      <div className="h-full rounded-full bg-[#2DD4BF]" style={{ width: `${Math.max(1, pay)}%` }} />
                    </div>
                    <span className="font-mono text-[10px] text-[#908DA9] w-[16%] text-right">{baytKisa(m.token)}</span>
                    <span className="font-mono text-[10px] text-[#e6e0f2] w-[14%] text-right">{dolar(m.usd)}</span>
                    <span className="font-mono text-[10px] text-[#48465B] w-[8%] text-right">{pay}%</span>
                  </div>
                );
              })}
              {!modeller.length && <div className="font-mono text-[10px] text-[#908DA9]">model kaydı yok</div>}
            </div>
            <div className="mt-2 pt-2 border-t border-white/5 font-mono text-[9.5px] text-[#48465B] flex flex-wrap justify-between gap-2">
              <span>KAYNAK: state.db/session_model_usage · rakam tahmini (provider kataloğu)</span>
              <span>{sonCekim ? `son okuma ${new Date(sonCekim).toLocaleTimeString('tr-TR')}` : '—'} · 60 sn'de bir</span>
            </div>
          </div>
        </>
      )}

      {/* Örnekleme periyodu (Kalibrasyon sektöründen taşındı) */}
      <div className="rounded-[12px] border border-white/10 bg-white/[0.02] p-3">
        <div className="flex items-center justify-between mb-2 border-b border-white/10 pb-2">
          <span className="font-mono text-[10px] font-extrabold tracking-[2px] text-[#2DD4BF] uppercase">ÖRNEKLEME PERİYODU</span>
          <span className="font-mono text-[10px] text-white font-bold">{sampleIntervalMs} MS</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {[100, 250, 500, 1000, 2500].map((ms) => (
            <button
              key={ms}
              type="button"
              onClick={() => onSetSampleInterval(ms)}
              className={`px-3 py-1.5 rounded-[7px] font-mono text-[10px] border transition-colors cursor-pointer ${
                sampleIntervalMs === ms
                  ? 'bg-[#2DD4BF]/15 border-[#2DD4BF]/50 text-[#2DD4BF]'
                  : 'border-white/10 text-[#908DA9] hover:border-white/25'
              }`}
            >
              {ms} MS
            </button>
          ))}
        </div>
        <div className="mt-2 font-mono text-[9.5px] text-[#48465B]">Canlı veri yoklama sıklığı — kokpitin nabzı bu aralıkla çekilir.</div>
      </div>
    </div>
  );
};
