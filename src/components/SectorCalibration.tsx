import React from 'react';
import { CockpitRadio, CockpitCheckbox } from './SelectionControls';
import { CockpitButton } from './CockpitButton';
import { MetricRow } from './MetricRow';
import { formatTurkishNumber, NodeData, AggregateMetrics } from '../utils/telemetry';
import { Sliders, Download, RotateCcw, Volume2, Shield, Clock } from 'lucide-react';

interface SectorCalibrationProps {
  sampleIntervalMs: number;
  onSetSampleInterval: (interval: number) => void;
  cpuThreshold: number;
  onSetCpuThreshold: (val: number) => void;
  memThreshold: number;
  onSetMemThreshold: (val: number) => void;
  autoFailover: boolean;
  onToggleAutoFailover: (val: boolean) => void;
  recordTelemetry: boolean;
  onToggleRecordTelemetry: (val: boolean) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  nodes: NodeData[];
  aggregate: AggregateMetrics;
  latencyMs: number;
  isLive: boolean;
  onResetCalibration: () => void;
}

export const SectorCalibration: React.FC<SectorCalibrationProps> = ({
  sampleIntervalMs,
  onSetSampleInterval,
  cpuThreshold,
  onSetCpuThreshold,
  memThreshold,
  onSetMemThreshold,
  autoFailover,
  onToggleAutoFailover,
  recordTelemetry,
  onToggleRecordTelemetry,
  soundEnabled,
  onToggleSound,
  nodes,
  aggregate,
  latencyMs,
  isLive,
  onResetCalibration,
}) => {
  const intervals = [
    { label: '100 MS (ULTRA YÜKSEK)', value: '100' },
    { label: '250 MS (YÜKSEK HIZ)', value: '250' },
    { label: '500 MS (NOMİNAL ORAN)', value: '500' },
    { label: '1.000 MS (STANDART)', value: '1000' },
    { label: '2.500 MS (TASARRUF)', value: '2500' },
  ];

  const handleExportJson = () => {
    const data = {
      exportTimestamp: new Date().toISOString(),
      cockpitVersion: '2.4.9-PROD',
      aggregate,
      nodes,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cognitive_cockpit_telemetri_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const headers = ['Düğüm ID', 'Rol', 'Durum', 'CPU (%)', 'RAM (%)', 'Gecikme (ms)', 'Verim (KB/s)', 'IP Adresi'];
    const rows = nodes.map((n) => [
      n.id,
      n.role,
      n.status,
      n.cpuUsage,
      n.memUsage,
      n.latencyMs,
      n.throughputKb,
      `${n.ip}:${n.port}`,
    ]);
    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const a = document.createElement('a');
    a.href = encodedUri;
    a.download = `cognitive_cockpit_rapor_${Date.now()}.csv`;
    a.click();
  };

  return (
    <div className="space-y-4">
      {/* Header Eyebrow + Heading */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="text-left">
          <span className="font-mono text-[10px] font-extrabold tracking-[2.5px] text-[#E8B86D] uppercase block">
            SEKTÖR 05 // SİSTEM AYARLARI VE KALİBRASYON
          </span>
          <h2 className="font-sans text-[20px] sm:text-[26px] font-bold text-white tracking-[-0.7px] leading-tight mt-0.5">
            Kalibrasyon & Parametreler
          </h2>
        </div>

        <CockpitButton
          variant="secondary"
          size="sm"
          onClick={onResetCalibration}
          icon={<RotateCcw className="w-3.5 h-3.5 text-[#908DA9]" />}
        >
          VARSAYILANLARA DÖN
        </CockpitButton>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Column: Radio Group for Sampling Rate (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          {/* Telemetry Sampling Frequency (using custom Radio Button specs) */}
          <div className="bg-white/[0.03] border border-white/10 rounded-[13px] p-4">
            <div className="flex items-center justify-between mb-3 border-b border-white/10 pb-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#2DD4BF]" />
                <span className="font-mono text-[10px] font-extrabold tracking-[2px] text-[#2DD4BF] uppercase">
                  ÖRNEKLEME PERİYODU
                </span>
              </div>
              <span className="font-mono text-[10px] text-white font-bold">
                {sampleIntervalMs} MS
              </span>
            </div>

            <p className="font-sans text-[12px] text-[#908DA9] mb-3">
              Sensör yoklama sıklığını belirler. Yüksek frekans anlık dalgalanmaları hassas yakalar.
            </p>

            <div className="space-y-2.5 pt-1">
              {intervals.map((item) => (
                <div key={item.value} className="p-2 rounded-[8px] bg-white/[0.015] hover:bg-white/[0.03] transition-colors">
                  <CockpitRadio
                    id={`interval-${item.value}`}
                    name="telemetry-interval"
                    value={item.value}
                    selectedValue={String(sampleIntervalMs)}
                    onChange={(val) => onSetSampleInterval(Number(val))}
                    label={item.label}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Operational Checkboxes */}
          <div className="bg-white/[0.03] border border-white/10 rounded-[13px] p-4">
            <div className="flex items-center justify-between mb-3 border-b border-white/10 pb-2">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#7C6EF5]" />
                <span className="font-mono text-[10px] font-extrabold tracking-[2px] text-[#7C6EF5] uppercase">
                  OTOMASYON VE GÜVENLİK
                </span>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <CockpitCheckbox
                id="check-failover"
                checked={autoFailover}
                onChange={onToggleAutoFailover}
                label="OTOMATİK YÜK DEVRETME (FAILOVER)"
                description="Kritik düğüm yanıt vermediğinde trafiği yedek düğümlere anında aktarır."
              />

              <CockpitCheckbox
                id="check-record"
                checked={recordTelemetry}
                onChange={onToggleRecordTelemetry}
                label="TELEMETRİ KAYIT TAMPONU"
                description="Uçbirim ve grafikler için son 1.000 veri noktasını bellekte depolar."
              />

              <CockpitCheckbox
                id="check-sound"
                checked={soundEnabled}
                onChange={onToggleSound}
                label="AVİYONİK SESLİ UYARI SİNYALLERİ"
                description="Kritik eşik aşımlarında düşük frekanslı akustik ikaz çalar."
              />
            </div>
          </div>
        </div>

        {/* Right Column: Threshold Sliders & Data Export (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          {/* Threshold Tuning */}
          <div className="bg-white/[0.03] border border-white/10 rounded-[13px] p-4">
            <div className="flex items-center justify-between mb-3 border-b border-white/10 pb-2">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#EF9F27]" />
                <span className="font-mono text-[10px] font-extrabold tracking-[2px] text-[#EF9F27] uppercase">
                  EŞİK KALİBRASYONU
                </span>
              </div>
              <span className="font-mono text-[10px] text-[#908DA9]">
                ANOMALİ LİMİTLERİ
              </span>
            </div>

            <div className="space-y-4 pt-2">
              {/* CPU threshold slider */}
              <div>
                <div className="flex justify-between items-center font-mono text-[11px] mb-1.5">
                  <span className="text-[#908DA9]">İŞLEMCİ KRİTİK EŞİĞİ</span>
                  <span className="text-white font-bold">%{cpuThreshold}</span>
                </div>
                <input
                  type="range"
                  min="60"
                  max="98"
                  value={cpuThreshold}
                  onChange={(e) => onSetCpuThreshold(Number(e.target.value))}
                  aria-label="İşlemci kritik eşik ayarı"
                  className="w-full accent-[#7C6EF5] bg-white/10 h-1.5 rounded-lg cursor-pointer"
                />
                <span className="font-sans text-[11px] text-[#48465B] mt-0.5 block">
                  Bu eşiğin üzerindeki çekirdek yükleri UYARI durumuna geçirilir.
                </span>
              </div>

              {/* Memory threshold slider */}
              <div>
                <div className="flex justify-between items-center font-mono text-[11px] mb-1.5">
                  <span className="text-[#908DA9]">BELLEK KRİTİK EŞİĞİ</span>
                  <span className="text-white font-bold">%{memThreshold}</span>
                </div>
                <input
                  type="range"
                  min="65"
                  max="99"
                  value={memThreshold}
                  onChange={(e) => onSetMemThreshold(Number(e.target.value))}
                  aria-label="Bellek kritik eşik ayarı"
                  className="w-full accent-[#2DD4BF] bg-white/10 h-1.5 rounded-lg cursor-pointer"
                />
                <span className="font-sans text-[11px] text-[#48465B] mt-0.5 block">
                  Aşıldığında önbellek arındırma protokolü önerilir.
                </span>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-white/5 space-y-1">
              <MetricRow
                label="SON ÖLÇÜM GECİKMESİ"
                value={`${formatTurkishNumber(latencyMs, 'ms', 0)} · hedef ${formatTurkishNumber(sampleIntervalMs, 'ms', 0)}`}
                accentColor="#4FA8D5"
              />
              <MetricRow
                label="KALİBRASYON DURUMU"
                value={isLive ? `CANLI · ${sampleIntervalMs} MS` : 'DURDURULDU'}
              />
              <MetricRow
                label="KALICILIK"
                value="OTURUMLUK · YENİLEMEDE SIFIRLANIR"
                showDivider={false}
              />
            </div>
          </div>

          {/* Export & Diagnostics Panel */}
          <div className="bg-white/[0.03] border border-white/10 rounded-[13px] p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3 border-b border-white/10 pb-2">
                <div className="flex items-center gap-2">
                  <Download className="w-4 h-4 text-[#2DD4BF]" />
                  <span className="font-mono text-[10px] font-extrabold tracking-[2px] text-[#2DD4BF] uppercase">
                    RAPOR & VERİ AKTARIMI
                  </span>
                </div>
                <span className="font-mono text-[10px] text-[#908DA9]">
                  DIŞA AKTARIM
                </span>
              </div>

              <p className="font-sans text-[12.5px] text-[#908DA9] mb-4 leading-relaxed">
                Uçbirim günlüklerini ve anlık telemetrik sensör verilerini arşivlemek üzere JSON veya tablo formatında indirin.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <CockpitButton
                  variant="primary"
                  onClick={handleExportJson}
                  icon={<Download className="w-3.5 h-3.5" />}
                >
                  JSON TELEMETRİ İNDİR
                </CockpitButton>

                <CockpitButton
                  variant="secondary"
                  onClick={handleExportCsv}
                  icon={<Download className="w-3.5 h-3.5 text-[#2DD4BF]" />}
                >
                  CSV TABLOSU İNDİR
                </CockpitButton>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-white/5 font-mono text-[10px] text-[#48465B] flex justify-between">
              <span>İMZA: YOK · DÜZ JSON/CSV</span>
              <span>UYUMLULUK: AVIONICS IEEE-1451</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
