import React, { useState, useEffect, useRef } from 'react';
import { CockpitHeader, SectorTab } from './components/CockpitHeader';
import { SectorOverview } from './components/SectorOverview';
import { SectorNodes } from './components/SectorNodes';
import { SectorSecurity } from './components/SectorSecurity';
import { SectorTerminal } from './components/SectorTerminal';
import { SectorCalibration } from './components/SectorCalibration';
import {
  NodeData,
  SecurityEvent,
  calculateAggregateTelemetry,
  evaluateNodeHealth,
  formatTurkishNumber,
} from './utils/telemetry';
import { sound } from './utils/audio';
import { CheckCircle2, AlertTriangle, X } from 'lucide-react';

export default function App() {
  // Navigation sector
  const [activeSector, setActiveSector] = useState<SectorTab>('telemetry');

  // Real-time live pulse toggle
  const [isLive, setIsLive] = useState<boolean>(true);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);

  // Calibration settings
  const [sampleIntervalMs, setSampleIntervalMs] = useState<number>(500);
  const [cpuThreshold, setCpuThreshold] = useState<number>(85);
  const [memThreshold, setMemThreshold] = useState<number>(90);
  const [autoFailover, setAutoFailover] = useState<boolean>(false);
  const [recordTelemetry, setRecordTelemetry] = useState<boolean>(true);

  // System latency & core frequency
  const [latencyMs, setLatencyMs] = useState<number>(11.8);
  const [cpuFreqMhz, setCpuFreqMhz] = useState<number>(4820.4);
  const [cpuTempC, setCpuTempC] = useState<number>(42.1);

  // Toast feedback
  const [toast, setToast] = useState<{ id: string; title: string; message: string; type: 'ok' | 'warn' } | null>(null);

  // Nodes initial state
  const [nodes, setNodes] = useState<NodeData[]>([
    {
      id: 'NODE-ALPHA',
      name: 'Alpha Primary',
      role: 'Aviyonik Çekirdek',
      status: 'ok',
      cpuUsage: 48,
      memUsage: 54,
      latencyMs: 8.4,
      throughputKb: 1420.5,
      uptimeSec: 86400,
      lastSync: '23:30:12',
      errorCount: 0,
      ip: '10.0.1.11',
      port: 8080,
    },
    {
      id: 'NODE-BETA',
      name: 'Beta Compute',
      role: 'Algoritma Dağıtıcı',
      status: 'ok',
      cpuUsage: 64,
      memUsage: 68,
      latencyMs: 12.2,
      throughputKb: 2180.0,
      uptimeSec: 72000,
      lastSync: '23:30:14',
      errorCount: 1,
      ip: '10.0.1.12',
      port: 8081,
    },
    {
      id: 'NODE-GAMMA',
      name: 'Gamma Gateway',
      role: 'Ağ Geçidi ve I/O',
      status: 'warn',
      cpuUsage: 79,
      memUsage: 82,
      latencyMs: 18.6,
      throughputKb: 4192.5,
      uptimeSec: 43200,
      lastSync: '23:30:10',
      errorCount: 3,
      ip: '10.0.1.13',
      port: 8082,
    },
    {
      id: 'NODE-DELTA',
      name: 'Delta Ingestion',
      role: 'Sensör Telemetrisi',
      status: 'ok',
      cpuUsage: 52,
      memUsage: 60,
      latencyMs: 9.8,
      throughputKb: 1850.2,
      uptimeSec: 94000,
      lastSync: '23:30:15',
      errorCount: 0,
      ip: '10.0.1.14',
      port: 8083,
    },
    {
      id: 'NODE-EPSILON',
      name: 'Epsilon Micro',
      role: 'Yedek Kontrolcü',
      status: 'ok',
      cpuUsage: 32,
      memUsage: 41,
      latencyMs: 7.2,
      throughputKb: 620.0,
      uptimeSec: 120000,
      lastSync: '23:30:15',
      errorCount: 0,
      ip: '10.0.1.15',
      port: 8084,
    },
    {
      id: 'ARCHIVE-01',
      name: 'Archival Vault',
      role: 'Kalıcı Veri Deposu',
      status: 'ok',
      cpuUsage: 28,
      memUsage: 74,
      latencyMs: 14.5,
      throughputKb: 940.8,
      uptimeSec: 250000,
      lastSync: '23:30:08',
      errorCount: 0,
      ip: '10.0.2.20',
      port: 9000,
    },
  ]);

  const [selectedNodeId, setSelectedNodeId] = useState<string>('NODE-ALPHA');

  // Security Events
  const [securityEvents, setSecurityEvents] = useState<SecurityEvent[]>([
    {
      id: 'sec-001',
      timestamp: '23:28:14',
      severity: 'warn',
      code: 'SEC-TLS-FALLBACK-ATTEMPT',
      source: '192.168.4.12',
      targetNode: 'NODE-GAMMA',
      description: 'Eski TLS 1.1 sürümüyle yetkisiz el sıkışma denemesi algılandı.',
      actionTaken: 'BAĞLANTI BLOKLANDI',
    },
    {
      id: 'sec-002',
      timestamp: '23:25:40',
      severity: 'ok',
      code: 'SEC-MTLS-VALIDATION',
      source: 'NODE-ALPHA',
      targetNode: 'NODE-BETA',
      description: 'Karşılıklı x509 sertifika kimlik doğrulaması başarıyla tamamlandı.',
      actionTaken: 'ONAYLANDI',
    },
    {
      id: 'sec-003',
      timestamp: '23:19:02',
      severity: 'bad',
      code: 'SEC-RATE-LIMIT-BREACH',
      source: '172.16.88.204',
      targetNode: 'NODE-GAMMA',
      description: 'Saniyede 8.400 istek ile DDoS hız aşımı tespit edildi.',
      actionTaken: 'IP KARANTİNAYA ALINDI',
    },
  ]);

  // Live Oscilloscope Chart Points (25 items)
  const [chartData, setChartData] = useState<{ time: number; val1: number; val2: number }[]>(() => {
    const initial = [];
    const now = Date.now();
    for (let i = 24; i >= 0; i--) {
      initial.push({
        time: now - i * 1000,
        val1: 45 + Math.sin(i * 0.5) * 15,
        val2: 55 + Math.cos(i * 0.4) * 20,
      });
    }
    return initial;
  });

  // Check URL parameters for autostart or direct sector jump
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const sectorParam = params.get('sector') as SectorTab | null;
      if (sectorParam && ['telemetry', 'nodes', 'security', 'terminal', 'calibration'].includes(sectorParam)) {
        setActiveSector(sectorParam);
      }
    }
  }, []);

  // Main Live Telemetry Simulation Loop
  useEffect(() => {
    if (!isLive) return;

    const interval = setInterval(() => {
      // 1. Oscillate live frequency & latency
      setLatencyMs((prev) => {
        const delta = (Math.random() - 0.48) * 0.8;
        return Math.max(5.2, Math.min(35.0, Number((prev + delta).toFixed(2))));
      });

      setCpuFreqMhz((prev) => {
        const delta = (Math.random() - 0.5) * 12;
        return Math.max(4750, Math.min(4890, Number((prev + delta).toFixed(1))));
      });

      setCpuTempC((prev) => {
        const delta = (Math.random() - 0.5) * 0.4;
        return Math.max(38.0, Math.min(62.0, Number((prev + delta).toFixed(1))));
      });

      // 2. Micro fluctuations on nodes
      setNodes((prevNodes) =>
        prevNodes.map((node) => {
          // If in bad state due to quarantine, keep it
          if (node.status === 'bad' && node.errorCount >= 10) return node;

          const cpuDelta = (Math.random() - 0.49) * 4;
          const newCpu = Math.max(15, Math.min(96, Math.round(node.cpuUsage + cpuDelta)));

          const memDelta = (Math.random() - 0.5) * 1.5;
          const newMem = Math.max(20, Math.min(94, Math.round(node.memUsage + memDelta)));

          const latencyDelta = (Math.random() - 0.5) * 1.2;
          const newLatency = Math.max(4.0, Math.min(45.0, Number((node.latencyMs + latencyDelta).toFixed(1))));

          const throughputDelta = (Math.random() - 0.5) * 80;
          const newThroughput = Math.max(200, Math.round(node.throughputKb + throughputDelta));

          const calculatedStatus = evaluateNodeHealth(newCpu, newMem, node.errorCount);

          return {
            ...node,
            cpuUsage: newCpu,
            memUsage: newMem,
            latencyMs: newLatency,
            throughputKb: newThroughput,
            status: calculatedStatus,
          };
        })
      );

      // 3. Update Chart waveform
      setChartData((prev) => {
        const last = prev[prev.length - 1];
        const nextVal1 = Math.max(15, Math.min(92, last.val1 + (Math.random() - 0.5) * 14));
        const nextVal2 = Math.max(10, Math.min(95, last.val2 + (Math.random() - 0.5) * 16));
        const updated = [...prev.slice(1), { time: Date.now(), val1: nextVal1, val2: nextVal2 }];
        return updated;
      });
    }, sampleIntervalMs);

    return () => clearInterval(interval);
  }, [isLive, sampleIntervalMs]);

  // Aggregate metrics
  const aggregate = calculateAggregateTelemetry(nodes);

  // Overall status
  const overallStatus =
    aggregate.criticalNodes > 0 ? 'bad' : aggregate.warningNodes > 0 ? 'warn' : 'ok';

  // Trigger Toast Notification
  const showToast = (title: string, message: string, type: 'ok' | 'warn' = 'ok') => {
    if (soundEnabled) {
      if (type === 'warn') sound.playAlert();
      else sound.playConfirm();
    }
    const id = `${Date.now()}`;
    setToast({ id, title, message, type });
    setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 4500);
  };

  // Node Actions
  const handleRebootNode = (nodeId: string) => {
    if (soundEnabled) sound.playClick();
    setNodes((prev) =>
      prev.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              cpuUsage: 12,
              memUsage: 35,
              latencyMs: 6.0,
              status: 'ok',
              errorCount: 0,
              lastSync: new Date().toLocaleTimeString('tr-TR'),
            }
          : n
      )
    );
    showToast(
      'YENİDEN BAŞLATILDI',
      `${nodeId} çekirdek servisi başarıyla yeniden başlatıldı ve sıfırlandı.`
    );
  };

  const handleToggleIsolateNode = (nodeId: string) => {
    if (soundEnabled) sound.playAlert();
    setNodes((prev) =>
      prev.map((n) => {
        if (n.id === nodeId) {
          const isQuarantined = n.status === 'bad';
          return {
            ...n,
            status: isQuarantined ? 'ok' : 'bad',
            errorCount: isQuarantined ? 0 : 12,
            throughputKb: isQuarantined ? 1200 : 0,
          };
        }
        return n;
      })
    );
    const target = nodes.find((n) => n.id === nodeId);
    if (target?.status === 'bad') {
      showToast('KARANTİNADAN ÇIKARILDI', `${nodeId} tekrar ağ trafiğine dahil edildi.`);
    } else {
      showToast('GÜVENLİK İZOLASYONU', `${nodeId} ağdan tamamen yalıtıldı.`, 'warn');
    }
  };

  const handlePingNode = (nodeId: string) => {
    if (soundEnabled) sound.playClick();
    setNodes((prev) =>
      prev.map((n) => (n.id === nodeId ? { ...n, latencyMs: Math.max(4, n.latencyMs * 0.95) } : n))
    );
  };

  const handleExecuteProtocol = (protocolName: string, detail: string) => {
    if (soundEnabled) sound.playConfirm();
    if (protocolName === 'ÖNBELLEK ARINDIR') {
      setNodes((prev) =>
        prev.map((n) => ({
          ...n,
          memUsage: Math.max(25, n.memUsage - 18),
        }))
      );
    } else if (protocolName === 'SENKRONİZASYON') {
      const nowStr = new Date().toLocaleTimeString('tr-TR');
      setNodes((prev) =>
        prev.map((n) => ({
          ...n,
          lastSync: nowStr,
          latencyMs: 8.5,
        }))
      );
    }
    showToast(protocolName, detail);
  };

  const handleRotateKeys = () => {
    if (soundEnabled) sound.playConfirm();
    showToast('ANAHTARLAR DÖNDÜRÜLDÜ', 'Kriptografik AES-256 oturum anahtarları tüm düğümlerde yenilendi.');
  };

  const handleTriggerLockdown = () => {
    if (soundEnabled) sound.playAlert();
    showToast('ACİL KİLİTLEME DEVREDE', 'Tüm dış gelen portlar kapatıldı. Salt-okunur telemetri aktif.', 'warn');
  };

  const handleClearEvents = () => {
    if (soundEnabled) sound.playClick();
    setSecurityEvents([]);
    showToast('GÜNLÜK TEMİZLENDİ', 'Güvenlik anomali kayıtları arşivlendi.');
  };

  const handleResetCalibration = () => {
    if (soundEnabled) sound.playClick();
    setSampleIntervalMs(500);
    setCpuThreshold(85);
    setMemThreshold(90);
    setAutoFailover(false);
    setRecordTelemetry(true);
    showToast('KALİBRASYON SIFIRLANDI', 'Varsayılan aviyonik parametreler yüklendi.');
  };

  return (
    <div className="min-h-screen bg-[#03020A] text-[#e6e0f2] flex flex-col selection:bg-[#7C6EF5]/30 selection:text-white">
      {/* Avionics Top Header */}
      <CockpitHeader
        activeSector={activeSector}
        onSelectSector={(s) => {
          if (soundEnabled) sound.playClick();
          setActiveSector(s);
        }}
        latencyMs={latencyMs}
        overallStatus={overallStatus}
        isLive={isLive}
        onToggleLive={() => {
          if (soundEnabled) sound.playClick();
          setIsLive(!isLive);
        }}
        soundEnabled={soundEnabled}
        onToggleSound={() => {
          const next = !soundEnabled;
          setSoundEnabled(next);
          if (next) sound.playConfirm();
        }}
        alertCount={securityEvents.filter((e) => e.severity === 'bad').length}
      />

      {/* Main Mission Viewport */}
      <main className="grow max-w-[1440px] w-full mx-auto px-3 sm:px-4 py-4 sm:py-6">
        {activeSector === 'telemetry' && (
          <SectorOverview
            nodes={nodes}
            aggregate={aggregate}
            chartData={chartData}
            cpuFreqMhz={cpuFreqMhz}
            cpuTempC={cpuTempC}
            onExecuteProtocol={handleExecuteProtocol}
            onSelectNode={(nodeId) => {
              setSelectedNodeId(nodeId);
              setActiveSector('nodes');
            }}
            onNavigateToSector={(sec) => setActiveSector(sec)}
          />
        )}

        {activeSector === 'nodes' && (
          <SectorNodes
            nodes={nodes}
            selectedNodeId={selectedNodeId}
            onSelectNode={(id) => {
              if (soundEnabled) sound.playClick();
              setSelectedNodeId(id);
            }}
            onRebootNode={handleRebootNode}
            onToggleIsolateNode={handleToggleIsolateNode}
            onPingNode={handlePingNode}
          />
        )}

        {activeSector === 'security' && (
          <SectorSecurity
            events={securityEvents}
            onClearEvents={handleClearEvents}
            onRotateKeys={handleRotateKeys}
            onTriggerLockdown={handleTriggerLockdown}
          />
        )}

        {activeSector === 'terminal' && (
          <SectorTerminal
            nodes={nodes}
            onNodeAction={(action, nodeId) => {
              if (action === 'reboot') handleRebootNode(nodeId);
              if (action === 'isolate') handleToggleIsolateNode(nodeId);
            }}
          />
        )}

        {activeSector === 'calibration' && (
          <SectorCalibration
            sampleIntervalMs={sampleIntervalMs}
            onSetSampleInterval={(val) => {
              if (soundEnabled) sound.playClick();
              setSampleIntervalMs(val);
            }}
            cpuThreshold={cpuThreshold}
            onSetCpuThreshold={setCpuThreshold}
            memThreshold={memThreshold}
            onSetMemThreshold={setMemThreshold}
            autoFailover={autoFailover}
            onToggleAutoFailover={(val) => {
              if (soundEnabled) sound.playClick();
              setAutoFailover(val);
            }}
            recordTelemetry={recordTelemetry}
            onToggleRecordTelemetry={(val) => {
              if (soundEnabled) sound.playClick();
              setRecordTelemetry(val);
            }}
            soundEnabled={soundEnabled}
            onToggleSound={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) sound.playConfirm();
            }}
            nodes={nodes}
            aggregate={aggregate}
            onResetCalibration={handleResetCalibration}
          />
        )}
      </main>

      {/* Floating Tactical Avionics Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 max-w-sm w-full bg-[#03020A] border border-white/20 p-3.5 rounded-[12px] shadow-2xl flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2 duration-200"
        >
          {toast.type === 'warn' ? (
            <AlertTriangle className="w-5 h-5 text-[#EF9F27] shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-[#2DD4BF] shrink-0 mt-0.5" />
          )}

          <div className="grow text-left">
            <span className="font-mono text-[10px] font-extrabold tracking-[2px] uppercase text-[#7C6EF5] block">
              {toast.title}
            </span>
            <p className="font-sans text-[12px] text-white mt-0.5 leading-snug">
              {toast.message}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-[#908DA9] hover:text-white cursor-pointer"
            aria-label="Bildirimi kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Footer Status Strip */}
      <footer className="border-t border-white/10 bg-[#03020A] py-2 px-4 text-center font-mono text-[10px] text-[#48465B] flex flex-wrap items-center justify-between max-w-[1440px] w-full mx-auto">
        <div className="flex items-center gap-3">
          <span>KOKPİT ÇEKİRDEK: v2.4.9</span>
          <span>// PROTOKOL: AV-SPEC-71</span>
          <span className="text-[#2DD4BF]">OLED VOID BLACK AKTİF</span>
        </div>
        <div className="flex items-center gap-3">
          <span>HATA SAYACI: {aggregate.criticalNodes + aggregate.warningNodes}</span>
          <span className="text-[#908DA9]">TOPLAM ÇEKİRDEK: 16 BLADE</span>
        </div>
      </footer>
    </div>
  );
}
