import React from 'react';
import { MetricRow } from './MetricRow';
import { StatusPill } from './StatusPill';
import { CockpitButton } from './CockpitButton';
import { LiveTelemetryChart } from './LiveTelemetryChart';
import { NodeData, AggregateMetrics, formatTurkishNumber } from '../utils/telemetry';
import { Cpu, Activity, RefreshCw, Zap, Shield, HardDrive, AlertTriangle, UserRound } from 'lucide-react';

export interface PersonaSnapshot {
  ozet?: string;
  temalar?: string[];
  acik_donguler?: string[];
  takildigim?: string;
  sonraki_adim?: string;
  yazildi?: string;
  yasGun?: number;
  dosya?: string;
  hata?: string;
  _fetched_at?: string;
}

interface SectorOverviewProps {
  nodes: NodeData[];
  aggregate: AggregateMetrics;
  chartData: { time: number; val1: number; val2: number }[];
  cpuFreqMhz: number;
  cpuTempC: number;
  cekirdek: number;
  mhzDizi: number[];
  yuk: { bir: number; bes: number; onbes: number } | null;
  dbOzet: { mesaj: number; oturum: number } | null;
  persona: PersonaSnapshot | null;
  hostCpu: number;
  hostRam: number;
  onExecuteProtocol: (actionName: string, detail: string) => void;
  onSelectNode: (nodeId: string) => void;
  onNavigateToSector: (sector: 'harita' | 'security' | 'terminal' | 'calibration') => void;
}

export const SectorOverview: React.FC<SectorOverviewProps> = ({
  nodes,
  aggregate,
  chartData,
  cpuFreqMhz,
  cpuTempC,
  cekirdek,
  mhzDizi,
  yuk,
  dbOzet,
  persona,
  hostCpu,
  hostRam,
  onExecuteProtocol,
  onSelectNode,
  onNavigateToSector,
}) => {
  return (
    <div className="space-y-4">
      {/* Sector Header Eyebrow + Heading */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="text-left">
          <span className="font-mono text-[10px] font-extrabold tracking-[2.5px] text-[#2DD4BF] uppercase block">
            SEKTÖR 01 // TELEMETRİK GÖZLEM
          </span>
          <h2 className="font-sans text-[20px] sm:text-[26px] font-bold text-white tracking-[-0.7px] leading-tight mt-0.5">
            Ana Görev Kokpiti
          </h2>
        </div>

        {/* Global Cluster Health KPI */}
        <div className="flex items-center justify-between sm:justify-start gap-3 bg-white/[0.03] border border-white/10 px-3 py-1.5 rounded-[12px] self-start sm:self-auto w-full sm:w-auto">
          <div className="flex flex-col text-left">
            <span className="font-mono text-[9px] sm:text-[10px] text-[#908DA9] uppercase tracking-wider">
              KÜME SAĞLIK İNDEKSİ
            </span>
            <span className="font-mono text-[17px] sm:text-[19px] font-bold text-white leading-tight">
              %{formatTurkishNumber(aggregate.healthIndexPercent, undefined, 1)}
            </span>
          </div>
          <StatusPill
            status={
              aggregate.healthIndexPercent >= 85
                ? 'ok'
                : aggregate.healthIndexPercent >= 60
                ? 'warn'
                : 'bad'
            }
            label={
              aggregate.healthIndexPercent >= 85
                ? 'NOMİNAL'
                : aggregate.healthIndexPercent >= 60
                ? 'UYARI'
                : 'KRİTİK'
            }
          />
        </div>
      </div>

      {/* Grid of 4 Instrument Panels */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3 sm:gap-4">
        {/* Panel A: ÇEKİRDEK İŞLEMCİ & FREKANS (Col span 6) */}
        <div className="lg:col-span-6 bg-white/[0.03] border border-white/10 rounded-[13px] p-3.5 sm:p-4 flex flex-col justify-between hover:border-white/20 transition-colors">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#7C6EF5]" />
                <span className="font-mono text-[10px] font-extrabold tracking-[2.5px] text-[#7C6EF5] uppercase">
                  DONANIM // İŞLEMCİ MATRİSİ
                </span>
              </div>
              <span className="font-mono text-[10px] text-[#2DD4BF] flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2DD4BF] signal-glow-teal" />
                {cekirdek} ÇEKİRDEK AKTİF
              </span>
            </div>

            <div className="space-y-1">
              <MetricRow
                label="ÇEKİRDEK SAAT HIZI"
                value={formatTurkishNumber(cpuFreqMhz, 'MHz')}
                accentColor="#7C6EF5"
              />
              <MetricRow
                label="HOST İŞLEMCİ YÜKÜ"
                value={`%${formatTurkishNumber(hostCpu, undefined, 1)}`}
                accentColor="#2DD4BF"
              />
              <MetricRow
                label="SICAKLIK SEVİYESİ"
                value={formatTurkishNumber(cpuTempC, '°C', 1)}
                badge={
                  cpuTempC > 65 ? (
                    <StatusPill status="warn" label="YÜKSEK" />
                  ) : (
                    <StatusPill status="ok" label="NOMİNAL" />
                  )
                }
              />
              <MetricRow
                label="YÜK ORTALAMASI (1 / 5 / 15 dk)"
                value={yuk ? `${formatTurkishNumber(yuk.bir, undefined, 2)} / ${formatTurkishNumber(yuk.bes, undefined, 2)} / ${formatTurkishNumber(yuk.onbes, undefined, 2)}` : '—'}
                showDivider={false}
              />
            </div>
          </div>

          {/* Core Threads Bar Visualizer */}
          <div className="mt-4 pt-3 border-t border-white/5">
            <div className="flex items-center justify-between text-[10px] font-mono text-[#908DA9] mb-1.5">
              <span>ÇEKİRDEK FREKANSLARI [{mhzDizi.length} ÇEKİRDEK]</span>
              <span className="text-white">{mhzDizi.length ? 'CANLI' : 'BEKLENİYOR'}</span>
            </div>
            <div
              className="grid gap-1.5"
              style={{ gridTemplateColumns: `repeat(${Math.max(mhzDizi.length, 1)}, minmax(0, 1fr))` }}
            >
              {(mhzDizi.length ? mhzDizi : [0]).map((mhz, idx) => {
                const tepe = Math.max(...(mhzDizi.length ? mhzDizi : [1]), 1);
                const oran = Math.round((mhz / tepe) * 100);
                return (
                  <div key={idx} className="flex flex-col items-center gap-1">
                    <div className="w-full bg-white/5 h-12 rounded-[3px] p-0.5 flex flex-col justify-end">
                      <div
                        className={`w-full rounded-[2px] transition-all ${
                          oran > 85 ? 'bg-[#E85D24]' : oran > 70 ? 'bg-[#EF9F27]' : 'bg-[#7C6EF5]'
                        }`}
                        style={{ height: `${Math.max(oran, 4)}%` }}
                      />
                    </div>
                    <span className="font-mono text-[8px] text-[#48465B]">Ç{idx}</span>
                    <span className="font-mono text-[8px] text-[#908DA9]">{mhz}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Panel B: TELEMETRİ VERİ AKIŞI & OSİLOSKOP (Col span 6) */}
        <div className="lg:col-span-6 bg-white/[0.03] border border-white/10 rounded-[13px] p-3.5 sm:p-4 flex flex-col justify-between hover:border-white/20 transition-colors">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#2DD4BF]" />
                <span className="font-mono text-[10px] font-extrabold tracking-[2.5px] text-[#2DD4BF] uppercase">
                  AĞ PROTOKOLÜ // CANLI AKIŞ
                </span>
              </div>
              <span className="font-mono text-[10px] text-[#908DA9]">
                TCP/UDP DÜZEYİ
              </span>
            </div>

            {/* Oscilloscope Chart */}
            <div className="mb-3">
              <LiveTelemetryChart
                data={chartData}
                height={96}
                channel1Name="I/O AKIŞI"
                channel2Name="ÇEKİRDEK İŞLEMİ"
                channel1Color="#2DD4BF"
                channel2Color="#7C6EF5"
              />
            </div>

            <div className="space-y-1">
              <MetricRow
                label="DB MESAJ / OTURUM"
                value={dbOzet ? `${formatTurkishNumber(dbOzet.mesaj)} / ${formatTurkishNumber(dbOzet.oturum)}` : '—'}
                accentColor="#2DD4BF"
              />
              <MetricRow
                label="ORTALAMA GECİKME"
                value={formatTurkishNumber(aggregate.avgLatencyMs, 'ms')}
                accentColor="#4FA8D5"
              />
              <MetricRow
                label="PAKET KAYIP ORANI"
                value="%0,00"
                showDivider={false}
              />
            </div>
          </div>
        </div>

        {/* Panel C: DÜĞÜM MATRİS ÖZETİ & BELLEK (Col span 7) */}
        <div className="lg:col-span-7 bg-white/[0.03] border border-white/10 rounded-[13px] p-3.5 sm:p-4 flex flex-col justify-between hover:border-white/20 transition-colors">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#E8B86D]" />
                <span className="font-mono text-[10px] font-extrabold tracking-[2.5px] text-[#E8B86D] uppercase">
                  DÜĞÜM KÜMESİ // DAĞILIM
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigateToSector('harita')}
                className="font-mono text-[10px] text-[#c6bfff] hover:underline cursor-pointer"
              >
                TÜMÜNÜ İNCELE →
              </button>
            </div>

            {/* Quick Node Status Matrix */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-4">
              {nodes.map((node) => (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => onSelectNode(node.id)}
                  className="bg-white/[0.02] border border-white/10 hover:border-[#7C6EF5] p-2 rounded-[9px] text-left transition-all cursor-pointer group"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-[11px] font-bold text-white group-hover:text-[#c6bfff]">
                      {node.id}
                    </span>
                    <StatusPill status={node.status} />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#908DA9]">
                    <span>GECİKME</span>
                    <span className="text-white font-medium">{formatTurkishNumber(node.latencyMs, 'ms')}</span>
                  </div>
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <MetricRow
                label="HOST BELLEK KULLANIMI"
                value={`%${formatTurkishNumber(hostRam, undefined, 1)}`}
                accentColor="#E8B86D"
              />
              <MetricRow
                label="AKTİF / TOPLAM DÜĞÜM"
                value={`${aggregate.activeNodes} / ${aggregate.totalNodes}`}
                showDivider={false}
              />
            </div>
          </div>
        </div>

        {/* Panel D: HIZLI KOMUT PROTOKOLLERİ (Col span 5) */}
        <div className="lg:col-span-5 bg-white/[0.03] border border-white/10 rounded-[13px] p-3.5 sm:p-4 flex flex-col justify-between hover:border-white/20 transition-colors">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-[#EF9F27]" />
                <span className="font-mono text-[10px] font-extrabold tracking-[2.5px] text-[#EF9F27] uppercase">
                  OPERASYON // KOMUT PROTOKOLLERİ
                </span>
              </div>
              <span className="font-mono text-[10px] text-[#908DA9]">
                ANLIK TETİKLEME
              </span>
            </div>

            <p className="font-sans text-[12.5px] text-[#908DA9] mb-3 leading-relaxed">
              Kritik operasyonel protokollere anında erişim sağlayın. Komutlar tek çevrimde sisteme işlenir.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <CockpitButton
                variant="primary"
                onClick={() =>
                  onExecuteProtocol('ÖNBELLEK ARINDIR', '2.418 MB geçici telemetri tamponu serbest bırakıldı.')
                }
                icon={<RefreshCw className="w-3.5 h-3.5" />}
              >
                ARINDIR
              </CockpitButton>

              <CockpitButton
                variant="secondary"
                onClick={() =>
                  onExecuteProtocol('SENKRONİZASYON', 'Tüm düğüm saatleri 0,2 ms hata payıyla kilitlendi.')
                }
                icon={<Zap className="w-3.5 h-3.5 text-[#2DD4BF]" />}
              >
                SENKRONİZE
              </CockpitButton>

              <CockpitButton
                variant="secondary"
                onClick={() =>
                  onExecuteProtocol('GÜVENLİK TARAMASI', 'Güvenlik filtreleri çalıştırıldı; anomali yok.')
                }
                icon={<Shield className="w-3.5 h-3.5 text-[#4FA8D5]" />}
              >
                TEŞHİS YAP
              </CockpitButton>

              <CockpitButton
                variant="danger"
                onClick={() =>
                  onExecuteProtocol('KARANTİNA TESTİ', 'Yüksek yükteki düğüm izolasyon döngüsüne alındı.')
                }
                icon={<AlertTriangle className="w-3.5 h-3.5" />}
              >
                İZOLASYON
              </CockpitButton>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between">
            <span className="font-mono text-[10px] text-[#48465B] uppercase">
              KONSOL GİRİŞİ: AKTİF
            </span>
            <button
              type="button"
              onClick={() => onNavigateToSector('terminal')}
              className="font-mono text-[11px] text-[#7C6EF5] hover:text-[#978BFA] cursor-pointer"
            >
              UÇBİRİMİ AÇ &gt;_
            </button>
          </div>
        </div>

        {/* Panel: PERSONA SNAPSHOT (Col span 12) */}
        <div className="lg:col-span-12 bg-white/[0.03] border border-white/10 rounded-[13px] p-3.5 sm:p-4 hover:border-white/20 transition-colors">
          <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <UserRound className="w-4 h-4 text-[#2DD4BF]" />
              <span className="font-mono text-[10px] font-extrabold tracking-[2.5px] text-[#2DD4BF] uppercase">
                BELLEK // PERSONA SNAPSHOT
              </span>
            </div>
            <div className="flex items-center gap-2">
              {persona?.yazildi && (
                <span className="font-mono text-[10px] text-[#908DA9]">
                  {new Date(persona.yazildi).toLocaleString('tr-TR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
              {typeof persona?.yasGun === 'number' && (
                <span
                  className={`font-mono text-[9px] px-2 py-0.5 rounded-[6px] border ${
                    persona.yasGun > 2
                      ? 'text-[#E8B86D] border-[#E8B86D]/30 bg-[#E8B86D]/10'
                      : 'text-[#2DD4BF] border-[#2DD4BF]/30 bg-[#2DD4BF]/10'
                  }`}
                  title="snapshot dosyasının yaşı"
                >
                  {persona.yasGun === 0 ? 'BUGÜN' : `${persona.yasGun} GÜN ÖNCE`}
                </span>
              )}
            </div>
          </div>

          {persona?.hata ? (
            <p className="font-mono text-[11px] text-[#F87171]">okunamadı: {persona.hata}</p>
          ) : !persona ? (
            <p className="font-mono text-[11px] text-[#48465B]">snapshot yükleniyor…</p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2">
                <p className="text-[12px] sm:text-[13px] leading-relaxed text-[#C9C6DA] line-clamp-4">
                  {persona.ozet || 'özet yok'}
                </p>
                {!!persona.temalar?.length && (
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {persona.temalar.map((t) => (
                      <span
                        key={t}
                        className="font-mono text-[9px] text-[#908DA9] bg-white/[0.04] border border-white/10 rounded-[6px] px-2 py-0.5"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
                {persona.takildigim && (
                  <div className="mt-3 rounded-[10px] border border-[#E8B86D]/25 bg-[#E8B86D]/[0.06] px-3 py-2">
                    <span className="font-mono text-[9px] font-extrabold tracking-[2px] text-[#E8B86D] uppercase block mb-1">
                      SÜRTÜNME NOKTASI &amp; ZORLUK
                    </span>
                    <p className="text-[11.5px] leading-relaxed text-[#E3D9C6]">{persona.takildigim}</p>
                  </div>
                )}
              </div>
              <div className="lg:border-l lg:border-white/10 lg:pl-4">
                <span className="font-mono text-[9px] font-extrabold tracking-[2px] text-[#7C6EF5] uppercase block mb-1.5">
                  AÇIK DÖNGÜLER
                </span>
                {persona.acik_donguler?.length ? (
                  <ul className="space-y-1">
                    {persona.acik_donguler.slice(0, 3).map((d) => (
                      <li key={d} className="text-[11px] text-[#C9C6DA] leading-snug flex gap-1.5">
                        <span className="text-[#7C6EF5]">·</span>
                        <span className="line-clamp-2">{d}</span>
                      </li>
                    ))}
                    {persona.acik_donguler.length > 3 && (
                      <li className="font-mono text-[9px] text-[#48465B]">+{persona.acik_donguler.length - 3} madde daha</li>
                    )}
                  </ul>
                ) : (
                  <p className="font-mono text-[10px] text-[#48465B]">kayıt yok</p>
                )}
                {persona.sonraki_adim && (
                  <p className="text-[10px] text-[#908DA9] mt-2 leading-snug">
                    <span className="font-mono text-[9px] text-[#2DD4BF] uppercase">sıradaki: </span>
                    {persona.sonraki_adim}
                  </p>
                )}
              </div>
            </div>
          )}
          {persona?.dosya && (
            <p className="font-mono text-[9px] text-[#48465B] mt-2.5 truncate" title={persona.dosya}>
              kaynak: {persona.dosya}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
