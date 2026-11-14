/**
 * NABIZ KARTI — mobil (NebulaDashboard.NabizCizgisi) estetiğinin kokpit sürümü.
 * Desen SABİT durur, üzerinde soldan sağa ilerleyen parlak "kalem" atış hissini verir.
 * Kaynak: :8777/pulse (gerçek düğüm durumları). Nabız 9 sn susarsa çizgi durur ve
 * "NABIZ YOK" yazar — uydurma dalga üretilmez.
 */
import React, { useEffect, useRef, useState } from 'react';
import { UCLAR } from '../config';

interface Nabiz {
  t: number;
  uptime_s: number;
  node_sayisi: number;
  nodes: Record<string, { s: string; ms: number }>;
}

// Mobil ile birebir aynı EKG deseni (faz → genlik)
const DESEN: [number, number][] = [
  [0.0, 0.0],
  [0.18, 0.0],
  [0.24, -0.1],
  [0.28, 0.06],
  [0.315, -0.62],
  [0.35, 0.26],
  [0.4, 0.0],
  [0.48, -0.16],
  [0.56, 0.0],
  [1.0, 0.0],
];
const DONGU = 2.5;

function genlik(t: number): number {
  for (let i = 0; i < DESEN.length - 1; i++) {
    const [t0, a0] = DESEN[i];
    const [t1, a1] = DESEN[i + 1];
    if (t >= t0 && t <= t1) {
      const k = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
      return a0 + (a1 - a0) * k;
    }
  }
  return 0;
}

function egriY(px: number, w: number, h: number): number {
  const t = ((px / w) * DONGU) % 1;
  return h * 0.62 + h * genlik(t);
}

function kalanMetni(s: number): string {
  if (!s || s <= 0) return 'şimdi';
  const g = Math.floor(s / 86400);
  const sa = Math.floor((s % 86400) / 3600);
  const dk = Math.floor((s % 3600) / 60);
  if (g > 0) return `${g}g ${sa}s`;
  if (sa > 0) return `${sa}s ${dk}dk`;
  return `${dk}dk`;
}

export const NabizKarti: React.FC = () => {
  const [nabiz, setNabiz] = useState<Nabiz | null>(null);
  const [canli, setCanli] = useState(false);
  const [faz, setFaz] = useState(0);
  const sonRef = useRef<number>(0);
  const canliRef = useRef<boolean>(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [boyut, setBoyut] = useState<{ w: number; h: number }>({ w: 600, h: 64 });

  canliRef.current = canli;

  // Veri: 3 saniyede bir
  useEffect(() => {
    let iptal = false;
    const cek = async () => {
      try {
        const r = await fetch(`${UCLAR.nabiz}/pulse`, { cache: 'no-store' });
        if (!r.ok) throw new Error(String(r.status));
        const d = (await r.json()) as Nabiz;
        if (iptal) return;
        setNabiz(d);
        sonRef.current = Date.now();
        setCanli(true);
      } catch {
        if (!iptal) setCanli(false);
      }
    };
    cek();
    const t = setInterval(cek, 3000);
    // Nabız bekçisi: 9 sn veri gelmezse çizgi ölür
    const bekci = setInterval(() => {
      if (sonRef.current && Date.now() - sonRef.current > 9000) setCanli(false);
    }, 1000);
    return () => {
      iptal = true;
      clearInterval(t);
      clearInterval(bekci);
    };
  }, []);

  // Kalem: faz 0→1, canlı 1600 ms, ölü 4200 ms
  useEffect(() => {
    let raf = 0;
    let bas = performance.now();
    const adim = (simdi: number) => {
      const sure = canliRef.current ? 1600 : 4200;
      const p = ((simdi - bas) % sure) / sure;
      setFaz(p);
      raf = requestAnimationFrame(adim);
    };
    raf = requestAnimationFrame(adim);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Genişlik ölçümü
  useEffect(() => {
    const olc = () => {
      const el = svgRef.current?.parentElement;
      if (el) setBoyut({ w: Math.max(120, el.clientWidth), h: el.clientHeight || 64 });
    };
    olc();
    window.addEventListener('resize', olc);
    return () => window.removeEventListener('resize', olc);
  }, []);

  const dugumler = Object.values(nabiz?.nodes ?? {});
  const toplam = nabiz?.node_sayisi ?? dugumler.length;
  const ok = dugumler.filter((d) => d.s === 'ok').length;
  const uyari = dugumler.filter((d) => d.s === 'warn').length;
  const ariza = dugumler.filter((d) => d.s === 'err').length;
  const saglikYuzde = toplam > 0 ? Math.round((ok * 100) / toplam) : 0;

  const renk = !canli ? '#EF9F27' : ariza > 0 ? '#E85D24' : uyari > 0 ? '#EF9F27' : '#2DD4BF';

  // Tam iz (soluk) ve kalem izi (parlak)
  const adim = 0.8;
  const noktalar: string[] = [];
  for (let x = 0; x <= boyut.w; x += adim) {
    noktalar.push(`${x.toFixed(1)},${egriY(x, boyut.w, boyut.h).toFixed(2)}`);
  }
  const tamYol = `M ${noktalar.join(' L ')}`;

  const kalemX = boyut.w * faz;
  const izBoy = boyut.w * 0.22;
  const parlakNokta: string[] = [];
  for (let x = Math.max(0, kalemX - izBoy); x <= kalemX; x += adim) {
    parlakNokta.push(`${x.toFixed(1)},${egriY(x, boyut.w, boyut.h).toFixed(2)}`);
  }
  const parlakYol = parlakNokta.length ? `M ${parlakNokta.join(' L ')}` : '';

  return (
    <div className="rounded-[12px] border border-white/10 bg-white/[0.02] p-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        {/* Sol: sayılar */}
        <div className="shrink-0 sm:w-[220px]">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[9px] font-extrabold tracking-[2.4px] text-[#2DD4BF] uppercase">
              NABIZ
            </span>
            {!canli && (
              <span className="font-mono text-[8.5px] font-bold tracking-[1.4px] text-[#EF9F27]">
                NABIZ YOK
              </span>
            )}
          </div>

          <div className="mt-0.5 flex items-baseline gap-1.5">
            <span className="font-mono text-[26px] font-extrabold leading-none" style={{ color: renk }}>
              {canli ? ok : '—'}
            </span>
            <span className="font-mono text-[13px] text-[#908DA9]">/ {canli ? toplam : '—'} düğüm</span>
          </div>

          <div className="mt-1.5 flex items-center gap-3">
            <span className="flex items-center gap-1">
              <span className="w-[5px] h-[5px] rounded-full bg-[#EF9F27]" />
              <span className="font-mono text-[9px] font-bold text-[#EF9F27]">{uyari} uyarı</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="w-[5px] h-[5px] rounded-full bg-[#E85D24]" />
              <span className="font-mono text-[9px] font-bold text-[#E85D24]">{ariza} arıza</span>
            </span>
            <span className="font-mono text-[9px] text-[#48465B]">{saglikYuzde}%</span>
          </div>

          <div className="mt-1 font-mono text-[9px] text-[#48465B]">
            {canli ? `${kalanMetni(nabiz?.uptime_s ?? 0)} çalışma` : 'veri gelmedi'}
          </div>
        </div>

        {/* Sağ: sabit desen + hareketli kalem */}
        <div className="relative flex-1 h-[64px] overflow-hidden">
          <svg
            ref={svgRef}
            width="100%"
            height={boyut.h}
            viewBox={`0 0 ${boyut.w} ${boyut.h}`}
            preserveAspectRatio="none"
            className="block"
            aria-label="nabız çizgisi"
          >
            <path d={tamYol} fill="none" stroke={renk} strokeOpacity={canli ? 0.22 : 0.1} strokeWidth={2} />
            {canli && parlakYol && (
              <path d={parlakYol} fill="none" stroke={renk} strokeOpacity={0.68} strokeWidth={2.4} />
            )}
            {canli && (
              <circle cx={kalemX} cy={egriY(kalemX, boyut.w, boyut.h)} r={2.6} fill={renk} fillOpacity={0.95} />
            )}
          </svg>
        </div>
      </div>

      <div className="mt-2 pt-2 border-t border-white/5 font-mono text-[9px] text-[#48465B] flex flex-wrap justify-between gap-2">
        <span>KAYNAK: /pulse · 3 sn'de bir · 9 sn sessizlikte çizgi durur</span>
        <span>{canli && nabiz ? `son tik ${new Date(nabiz.t * 1000).toLocaleTimeString('tr-TR')}` : 'tik yok'}</span>
      </div>
    </div>
  );
};
