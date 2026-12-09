import React, { useEffect, useState } from 'react';
import { StatusPill } from './StatusPill';
import { formatTurkishNumber } from '../utils/telemetry';
import { Activity, ShieldAlert, Cpu, Terminal, Sliders, Volume2, VolumeX, Pause, Play, Orbit, Globe, BookOpen, BarChart3, UserRound, Zap, Brain, HardDrive } from 'lucide-react';

export type SectorTab = 'harita' | 'sahne' | 'sistem' | 'donanim' | 'telemetry' | 'security' | 'terminal' | 'calibration' | 'kasa' | 'kullanim' | 'persona' | 'icses';

interface CockpitHeaderProps {
  activeSector: SectorTab;
  onSelectSector: (sector: SectorTab) => void;
  latencyMs: number;
  overallStatus: 'ok' | 'warn' | 'bad';
  isLive: boolean;
  onToggleLive: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  alertCount: number;
  /** Ekran koruyucuyu tam ekran açar (Patron 21.11) */
  onEkranKoruyucu: () => void;
}

export const CockpitHeader: React.FC<CockpitHeaderProps> = ({
  activeSector,
  onSelectSector,
  latencyMs,
  overallStatus,
  isLive,
  onToggleLive,
  soundEnabled,
  onToggleSound,
  alertCount,
  onEkranKoruyucu,
}) => {
  const [timeStr, setTimeStr] = useState<string>('');
  const [gorev, setGorev] = useState<{ acik: number; son: string; hata: boolean } | null>(null);

  /* Görev aynası (:8777/gorev.json) — haritadaki kart kaldırıldı, özet burada tek satır.
     Hata durumunda uydurma liste yazılmaz; açık "ulaşılamadı" durumu görünür. */
  useEffect(() => {
    let dur = false;
    const cek = async () => {
      try {
        const r = await fetch('http://127.0.0.1:8777/gorev.json', { cache: 'no-store' });
        const g = await r.json();
        const t: any[] = Array.isArray(g?.gorevler) ? g.gorevler : [];
        const acik = t.filter((x) => !x.done);
        const son = (acik[0] || t[0])?.title || '';
        if (!dur) setGorev({ acik: acik.length, son, hata: false });
      } catch {
        if (!dur) setGorev({ acik: 0, son: 'görev aynasına ulaşılamadı (:8777)', hata: true });
      }
    };
    cek();
    const iv = setInterval(cek, 20000);
    return () => { dur = true; clearInterval(iv); };
  }, []);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const hours = String(now.getHours()).padStart(2, '0');
      const minutes = String(now.getMinutes()).padStart(2, '0');
      const seconds = String(now.getSeconds()).padStart(2, '0');
      const ms = String(Math.floor(now.getMilliseconds() / 10)).padStart(2, '0');
      setTimeStr(`${hours}:${minutes}:${seconds}.${ms}`);
    };
    updateTime();
    const interval = setInterval(updateTime, 50);
    return () => clearInterval(interval);
  }, []);

  const sectors: { id: SectorTab; label: string; sectorCode: string; icon: React.ReactNode }[] = [
    {
      id: 'harita',
      label: 'HARİTA 3D',
      sectorCode: 'SEKTÖR 01',
      icon: <Globe className="w-3.5 h-3.5" />,
    },
    {
      id: 'sistem',
      label: 'SİSTEM HUD',
      sectorCode: 'SEKTÖR 02',
      icon: <Cpu className="w-3.5 h-3.5" />,
    },
    {
      id: 'donanim',
      label: 'DONANIM',
      sectorCode: 'SEKTÖR 03',
      icon: <HardDrive className="w-3.5 h-3.5" />,
    },
    {
      id: 'sahne',
      label: 'SAHNE',
      sectorCode: 'SEKTÖR 04',
      icon: <Orbit className="w-3.5 h-3.5" />,
    },
    {
      id: 'telemetry',
      label: 'GENEL BAKIŞ',
      sectorCode: 'SEKTÖR 05',
      icon: <Activity className="w-3.5 h-3.5" />,
    },
    {
      id: 'security',
      label: 'OLAY GÜNLÜĞÜ',
      sectorCode: 'SEKTÖR 06',
      icon: <ShieldAlert className="w-3.5 h-3.5" />,
    },
    {
      id: 'terminal',
      label: 'SOHBET',
      sectorCode: 'SEKTÖR 07',
      icon: <Terminal className="w-3.5 h-3.5" />,
    },
    {
      id: 'icses',
      label: 'İÇ SES',
      sectorCode: 'SEKTÖR 08',
      icon: <Brain className="w-3.5 h-3.5" />,
    },
    {
      id: 'calibration',
      label: 'KALİBRASYON',
      sectorCode: 'SEKTÖR 09',
      icon: <Sliders className="w-3.5 h-3.5" />,
    },
    {
      id: 'kasa',
      label: 'YOLDAŞ KILAVUZU',
      sectorCode: 'SEKTÖR 10',
      icon: <BookOpen className="w-3.5 h-3.5" />,
    },
    {
      id: 'kullanim',
      label: 'KULLANIM',
      sectorCode: 'SEKTÖR 11',
      icon: <BarChart3 className="w-3.5 h-3.5" />,
    },
    {
      id: 'persona',
      label: 'PERSONA',
      sectorCode: 'SEKTÖR 12',
      icon: <UserRound className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <header className="w-full border-b border-white/10 bg-[#03020A]/95 backdrop-blur-md sticky top-0 z-50 select-none">
      {/* Top Telemetric Status Bar */}
      <div className="max-w-[1440px] mx-auto px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-y-2 border-b border-white/5">
        {/* Left: Brand Identity & Telemetry Node */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            {/* Live Indicator Dot per design spec: 6px solid circle with 9px glow */}
            <span
              className={`w-1.5 h-1.5 rounded-full transition-all ${
                isLive
                  ? overallStatus === 'bad'
                    ? 'bg-[#E85D24] signal-glow-red animate-pulse'
                    : overallStatus === 'warn'
                    ? 'bg-[#EF9F27] signal-glow-orange animate-pulse'
                    : 'bg-[#2DD4BF] signal-glow-teal'
                  : 'bg-[#48465B]'
              }`}
            />
            <div className="flex flex-col">
              <span className="font-mono text-[9px] font-extrabold tracking-[2px] text-[#7C6EF5] uppercase">
                AVİYONİK KONSOL
              </span>
              <h1 className="font-sans text-[15px] sm:text-[16px] font-bold text-white tracking-tight leading-none">
                COGNITIVE COCKPIT
              </h1>
            </div>
          </div>

          <div className="h-4 w-px bg-white/10 hidden sm:block" />

          {/* Connection Pulse */}
          <div className="hidden sm:flex items-center gap-2">
            <span className="font-mono text-[10px] text-[#908DA9] uppercase">
              BAĞLANTI:
            </span>
            <span className="font-mono text-[11px] font-semibold text-[#2DD4BF]">
              {isLive ? 'AKTİF' : 'DURDURULDU'}
            </span>
          </div>

          <StatusPill
            status={overallStatus}
            label={overallStatus === 'ok' ? 'NOMİNAL' : overallStatus === 'warn' ? 'UYARI' : 'KRİTİK'}
          />
        </div>

        {/* Orta: GÖREV özeti — tek satır (haritadaki kart buraya taşındı) */}
        <div className="hidden md:flex items-center gap-2 flex-1 min-w-0 mx-2 sm:mx-3 pl-3 border-l border-white/10 font-mono text-[10px] leading-none">
          <span className="text-[#7C6EF5] font-extrabold tracking-[0.18em] uppercase shrink-0">GÖREV</span>
          {gorev ? (
            <>
              <span
                className={`shrink-0 font-bold ${
                  gorev.hata ? 'text-[#E85D24]' : gorev.acik > 0 ? 'text-white' : 'text-[#908DA9]'
                }`}
              >
                {gorev.acik} açık
              </span>
              {gorev.son && (
                <>
                  <span className="text-[#48465B] shrink-0">·</span>
                  <span
                    className={`truncate ${gorev.hata ? 'text-[#E85D24]' : 'text-[#908DA9]'}`}
                    title={gorev.son}
                  >
                    {gorev.son}
                  </span>
                </>
              )}
            </>
          ) : (
            <span className="text-[#48465B]">yükleniyor…</span>
          )}
        </div>

        {/* Right: Telemetric Gauges & Actions */}
        <div className="flex items-center gap-3 sm:gap-4">
          {/* Latency */}
          <div className="flex items-center gap-1.5 font-mono text-[11px]">
            <span className="text-[#908DA9] uppercase">GECİKME:</span>
            <span className="text-white font-bold">
              {formatTurkishNumber(latencyMs, 'ms')}
            </span>
          </div>

          <div className="h-4 w-px bg-white/10" />

          {/* Live Clock */}
          <div className="flex items-center gap-1.5 font-mono text-[11px]">
            <span className="text-[#908DA9] hidden md:inline">ZAMAN:</span>
            <span className="text-[#2DD4BF] font-semibold">{timeStr}</span>
          </div>

          <div className="h-4 w-px bg-white/10" />

          {/* Ekran koruyucu — yalnız elle: süre yok, tam ekran, ESC çıkar (Patron 21.11) */}
          <button
            type="button"
            onClick={onEkranKoruyucu}
            aria-label="Ekran koruyucuyu aç"
            title="Ekran koruyucu · tam ekran · ESC ile çık"
            data-testid="ekran-koruyucu-dugme"
            className="w-7 h-7 rounded-[8px] flex items-center justify-center border border-white/10 bg-white/[0.02] text-[#2DD4BF] hover:text-white hover:border-[#2DD4BF]/50 transition-colors"
          >
            <Zap className="w-3.5 h-3.5" />
          </button>

          {/* Sound Synthesizer Toggle */}
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Aviyonik sesi kapat' : 'Aviyonik sesi aç'}
            title={soundEnabled ? 'Aviyonik sinyal tonları aktif' : 'Sinyal tonları kapalı'}
            className={`w-7 h-7 rounded-[8px] flex items-center justify-center border transition-colors ${
              soundEnabled
                ? 'border-[#7C6EF5]/50 bg-[#7C6EF5]/15 text-[#c6bfff]'
                : 'border-white/10 bg-white/[0.02] text-[#908DA9] hover:text-white'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>

          {/* Pause / Resume Live Stream */}
          <button
            type="button"
            onClick={onToggleLive}
            aria-label={isLive ? 'Telemetriyi duraklat' : 'Telemetriyi devam ettir'}
            title={isLive ? 'Telemetri akışını dondur' : 'Telemetri akışını başlat'}
            className={`w-7 h-7 rounded-[8px] flex items-center justify-center border transition-colors ${
              isLive
                ? 'border-white/10 bg-white/[0.02] text-[#2DD4BF] hover:bg-white/[0.05]'
                : 'border-[#EF9F27]/50 bg-[#EF9F27]/15 text-[#EF9F27]'
            }`}
          >
            {isLive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Primary Sector Navigation Bar */}
      <nav
        aria-label="Sektör Gezintisi"
        className="max-w-[1440px] mx-auto px-2 sm:px-4 flex items-center gap-1 sm:gap-2 overflow-x-auto scrollbar-none py-1.5"
      >
        {sectors.map((sector) => {
          const isActive = activeSector === sector.id;
          return (
            <button
              key={sector.id}
              type="button"
              onClick={() => onSelectSector(sector.id)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-[9px] border transition-all shrink-0 font-mono text-[11px] uppercase cursor-pointer ${
                isActive
                  ? 'border-[#7C6EF5] bg-white/[0.05] text-white font-bold'
                  : 'border-transparent text-[#908DA9] hover:text-white hover:bg-white/[0.02]'
              }`}
            >
              <span className={isActive ? 'text-[#7C6EF5]' : 'text-[#48465B]'}>
                {sector.icon}
              </span>
              <span className="text-[9px] text-[#48465B] hidden md:inline">
                {sector.sectorCode}
              </span>
              <span>{sector.label}</span>
              {sector.id === 'security' && alertCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-[#E85D24] text-[9px] font-bold text-white flex items-center justify-center">
                  {alertCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
