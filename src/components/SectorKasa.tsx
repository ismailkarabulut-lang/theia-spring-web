/**
 * SEKTÖR 07 // YOLDAŞ KILAVUZU
 * Kaynak: laptop — theia-nabiz :8777/vault.json
 *   (kurallar.md + skill-haritasi.md + gunluk-not.md, theia-nabiz/server.py:569)
 * Uydurma yok: uç okunamazsa "okunamadı" der ve nedenini yazar; boş metin göstermez.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { UCLAR } from '../config';
import { BookOpen, RefreshCw, AlertTriangle } from 'lucide-react';

interface Bolum {
  id: string;
  ad: string;
  metin: string;
  degisim?: string;
}

interface Kasa {
  uretim: string;
  kaynak: string;
  bolumler: Bolum[];
}

/** **kalın** ve `kod` işaretlerini React düğümüne çevirir. */
function satirIci(metin: string, anahtar: string): React.ReactNode[] {
  const parcalar = metin.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  return parcalar.map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**')) {
      return (
        <strong key={`${anahtar}-b${i}`} className="text-white font-semibold">
          {p.slice(2, -2)}
        </strong>
      );
    }
    if (p.startsWith('`') && p.endsWith('`')) {
      return (
        <code key={`${anahtar}-c${i}`} className="px-1 py-0.5 rounded bg-white/10 text-[#2DD4BF] font-mono text-[11.5px]">
          {p.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={`${anahtar}-t${i}`}>{p}</React.Fragment>;
  });
}

/** Kasanın hafif markdown görüntüleyicisi — başlık, liste, alıntı, kalın, kod. */
function Metin({ metin }: { metin: string }) {
  const satirlar = metin.split('\n');
  return (
    <div className="space-y-1.5">
      {satirlar.map((ham, i) => {
        const s = ham.replace(/\s+$/, '');
        const k = `s${i}`;
        if (!s.trim()) return <div key={k} className="h-2" />;
        if (s.startsWith('### ')) {
          return (
            <div key={k} className="pt-2 font-mono text-[11px] font-bold tracking-[1.4px] text-[#908DA9] uppercase">
              {satirIci(s.slice(4), k)}
            </div>
          );
        }
        if (s.startsWith('## ')) {
          return (
            <div key={k} className="pt-3 font-mono text-[12px] font-extrabold tracking-[1.6px] text-[#7C6EF5] uppercase">
              {satirIci(s.slice(3), k)}
            </div>
          );
        }
        if (s.startsWith('# ')) {
          return (
            <div key={k} className="pb-1 font-mono text-[15px] font-extrabold tracking-[1.2px] text-[#2DD4BF]">
              {satirIci(s.slice(2), k)}
            </div>
          );
        }
        if (/^\s*([-*_])\1{2,}\s*$/.test(s)) {
          return <div key={k} className="my-2 border-t border-white/10" />;
        }
        if (s.startsWith('> ')) {
          return (
            <div key={k} className="border-l-2 border-[#7C6EF5]/60 pl-3 py-0.5 text-[12px] text-[#B9B4CC] italic">
              {satirIci(s.slice(2), k)}
            </div>
          );
        }
        const madde = s.match(/^\s*[-*]\s+(.*)$/);
        if (madde) {
          return (
            <div key={k} className="flex gap-2 text-[12.5px] text-[#e6e0f2] leading-relaxed pl-1">
              <span className="text-[#2DD4BF] shrink-0">·</span>
              <span>{satirIci(madde[1], k)}</span>
            </div>
          );
        }
        const numara = s.match(/^\s*(\d+)\.\s+(.*)$/);
        if (numara) {
          return (
            <div key={k} className="flex gap-2 text-[12.5px] text-[#e6e0f2] leading-relaxed pl-1">
              <span className="text-[#7C6EF5] font-mono shrink-0">{numara[1]}.</span>
              <span>{satirIci(numara[2], k)}</span>
            </div>
          );
        }
        return (
          <div key={k} className="text-[12.5px] text-[#e6e0f2] leading-relaxed">
            {satirIci(s, k)}
          </div>
        );
      })}
    </div>
  );
}

function yasMetni(uretim: string): string {
  const t = new Date(uretim).getTime();
  if (!Number.isFinite(t)) return '—';
  const dk = Math.max(0, Math.floor((Date.now() - t) / 60000));
  if (dk < 1) return 'şimdi';
  if (dk < 60) return `${dk} dk önce`;
  const sa = Math.floor(dk / 60);
  if (sa < 24) return `${sa} saat önce`;
  return `${Math.floor(sa / 24)} gün önce`;
}

/** Bölüm 7 günden eskiyse "ESKİ" işareti — tarih yanıltmasın. */
function eskiMi(degisim?: string): boolean {
  if (!degisim) return false;
  const [g, a, y] = degisim.split(' ')[0].split('.').map(Number);
  if (!g || !a || !y) return false;
  const gun = (Date.now() - new Date(y, a - 1, g).getTime()) / 86400000;
  return gun > 7;
}

export const SectorKasa: React.FC = () => {
  const [kasa, setKasa] = useState<Kasa | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [secili, setSecili] = useState(0);
  const [sonCekim, setSonCekim] = useState<number>(0);

  const cek = useCallback(async () => {
    try {
      const r = await fetch(`${UCLAR.nabiz}/vault.json`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`nabız ucu HTTP ${r.status}`);
      const d = (await r.json()) as Kasa;
      if (!d?.bolumler?.length) throw new Error('kasa boş döndü (bölüm yok)');
      setKasa(d);
      setHata(null);
      setSonCekim(Date.now());
    } catch (e: any) {
      setHata(e?.message || 'kasa okunamadı');
    } finally {
      setYukleniyor(false);
    }
  }, []);

  useEffect(() => {
    cek();
    const t = setInterval(cek, 60000);
    return () => clearInterval(t);
  }, [cek]);

  const bolumler = kasa?.bolumler ?? [];
  const aktif = bolumler[Math.min(secili, Math.max(0, bolumler.length - 1))];
  const toplamKarakter = bolumler.reduce((a, b) => a + (b.metin?.length ?? 0), 0);

  return (
    <div className="w-full grid grid-cols-1 md:grid-cols-[250px_1fr] gap-3">
      {/* SOL: bölüm listesi */}
      <div className="rounded-[12px] border border-white/10 bg-white/[0.02] p-3">
        <div className="flex items-center gap-2 pb-2 border-b border-white/5">
          <BookOpen className="w-3.5 h-3.5 text-[#2DD4BF]" />
          <span className="font-mono text-[9px] font-extrabold tracking-[2px] text-[#7C6EF5] uppercase">
            SEKTÖR 07 // YOLDAŞ KILAVUZU
          </span>
        </div>

        <div className="mt-2 space-y-1.5">
          {bolumler.map((b, i) => {
            const sec = i === secili;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setSecili(i)}
                className={`w-full text-left px-2.5 py-2 rounded-[9px] border transition-all cursor-pointer ${
                  sec
                    ? 'border-[#2DD4BF]/50 bg-[#2DD4BF]/10'
                    : 'border-white/5 bg-white/[0.02] hover:border-white/20'
                }`}
              >
                <div className={`font-mono text-[11px] font-bold tracking-[1.2px] ${sec ? 'text-[#2DD4BF]' : 'text-[#e6e0f2]'}`}>
                  {b.ad}
                </div>
                <div className="font-mono text-[9.5px] text-[#908DA9] mt-0.5 flex items-center gap-1.5">
                  <span>{b.metin?.length ?? 0} krk</span>
                  {b.degisim && <span className="text-[#48465B]">· {b.degisim.split(' ')[0]}</span>}
                  {eskiMi(b.degisim) && (
                    <span className="px-1 py-[1px] rounded bg-[#E85D24]/15 text-[#E85D24] text-[8.5px] font-bold tracking-[1px]">
                      ESKİ
                    </span>
                  )}
                </div>
              </button>
            );
          })}
          {!bolumler.length && (
            <div className="font-mono text-[10px] text-[#908DA9] px-1 py-2">bölüm yok</div>
          )}
        </div>

        <div className="mt-3 pt-2 border-t border-white/5 space-y-1 font-mono text-[9.5px] text-[#48465B]">
          <div className="flex justify-between">
            <span>KAYNAK</span>
            <span className="text-[#2DD4BF]">{kasa?.kaynak ?? '—'}</span>
          </div>
          <div className="flex justify-between">
            <span>ÜRETİM</span>
            <span className="text-[#e6e0f2]">{kasa ? yasMetni(kasa.uretim) : '—'}</span>
          </div>
          <div className="flex justify-between">
            <span>TOPLAM</span>
            <span className="text-[#e6e0f2]">{toplamKarakter} krk</span>
          </div>
        </div>

        <button
          type="button"
          onClick={cek}
          className="mt-3 w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-[9px] border border-white/10 hover:border-[#2DD4BF]/50 hover:text-[#2DD4BF] font-mono text-[10px] text-[#908DA9] cursor-pointer transition-all"
        >
          <RefreshCw className={`w-3 h-3 ${yukleniyor ? 'animate-spin' : ''}`} />
          YENİLE
        </button>
      </div>

      {/* SAĞ: içerik */}
      <div className="rounded-[12px] border border-white/10 bg-black/40 p-4">
        {hata && (
          <div className="flex items-start gap-2 rounded-[9px] border border-[#E85D24]/40 bg-[#E85D24]/10 p-3">
            <AlertTriangle className="w-4 h-4 text-[#E85D24] shrink-0 mt-0.5" />
            <div>
              <div className="font-mono text-[11px] font-bold text-[#E85D24] tracking-[1.2px]">
                KASA OKUNAMADI
              </div>
              <div className="font-sans text-[12px] text-[#e6e0f2] mt-0.5">{hata}</div>
              <div className="font-mono text-[10px] text-[#908DA9] mt-1">
                uç: {UCLAR.nabiz}/vault.json · kaynak dosyalar laptop'ta
              </div>
            </div>
          </div>
        )}

        {!hata && !kasa && (
          <div className="font-mono text-[11px] text-[#908DA9] py-10 text-center">okunuyor…</div>
        )}

        {!hata && kasa && aktif && (
          <div className="max-h-[calc(100vh-260px)] overflow-y-auto pr-2">
            <Metin metin={aktif.metin} />
          </div>
        )}

        <div className="mt-3 pt-2 border-t border-white/5 font-mono text-[9.5px] text-[#48465B] flex flex-wrap justify-between gap-2">
          <span>KAYNAK DOSYALAR: kurallar.md · skill-haritasi.md · gunluk-not.md</span>
          <span>
            {sonCekim ? `son okuma ${new Date(sonCekim).toLocaleTimeString('tr-TR')}` : '—'} · 60 sn'de bir
          </span>
        </div>
      </div>
    </div>
  );
};
