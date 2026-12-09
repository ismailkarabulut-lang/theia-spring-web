import React, { useState, useEffect, useRef } from 'react';
import { CockpitHeader, SectorTab } from './components/CockpitHeader';
import { SectorOverview, PersonaSnapshot } from './components/SectorOverview';
import { SectorOlay } from './components/SectorOlay';
import { UCLAR } from './config';
import { SectorSohbet } from './components/SectorSohbet';
import { SectorCalibration } from './components/SectorCalibration';
import { SectorKasa } from './components/SectorKasa';
import { SectorKullanim } from './components/SectorKullanim';
import { SectorPersona } from './components/SectorPersona';
import { SectorIcSes } from './components/SectorIcSes';
import { EkranKoruyucu } from './components/EkranKoruyucu';
import { NabizKarti } from './components/NabizKarti';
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
  const [activeSector, setActiveSector] = useState<SectorTab>('harita');
  /* Ekran koruyucu: yalnız ⚡ ikonuna basınca açılır, süre/otomatik tetik YOK (Patron 21.11) */
  const [koruyucuAcik, setKoruyucuAcik] = useState<boolean>(false);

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
  const [latencyMs, setLatencyMs] = useState<number>(0);
  const [cpuFreqMhz, setCpuFreqMhz] = useState<number>(0);
  const [cpuTempC, setCpuTempC] = useState<number>(0);

  // Toast feedback
  const [toast, setToast] = useState<{ id: string; title: string; message: string; type: 'ok' | 'warn' } | null>(null);

  // Nodes initial state
  const [nodes, setNodes] = useState<NodeData[]>([]);

  const [selectedNodeId, setSelectedNodeId] = useState<string>('NODE-ALPHA');
  const [olayHata, setOlayHata] = useState<number>(0);
  const [cekirdek, setCekirdek] = useState<number>(0);
  const [mhzDizi, setMhzDizi] = useState<number[]>([]);
  const [yuk, setYuk] = useState<{ bir: number; bes: number; onbes: number } | null>(null);
  const [dbOzet, setDbOzet] = useState<{ mesaj: number; oturum: number } | null>(null);
  const [persona, setPersona] = useState<PersonaSnapshot | null>(null);
  // Nabız düğüm başına yük vermiyor (yalnız durum + gecikme); host yükü ayrı tutulur
  const [hostCpu, setHostCpu] = useState<number>(0);
  const [hostRam, setHostRam] = useState<number>(0);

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
      if (sectorParam && ['harita', 'sahne', 'sistem', 'donanim', 'telemetry', 'security', 'terminal', 'calibration', 'kasa', 'kullanim', 'persona', 'icses'].includes(sectorParam)) {
        setActiveSector(sectorParam);
      }
    }
  }, []);

  // Persona snapshot: ~/bilissel-takip/persona_latest.json (günde bir değişir)
  useEffect(() => {
    let iptal = false;
    const cek = async () => {
      try {
        const r = await fetch(`${UCLAR.web}/api/persona`, { cache: 'no-store' });
        const d = await r.json();
        if (!iptal) setPersona(d);
      } catch (e: any) {
        if (!iptal) setPersona({ hata: e?.message || 'istek başarısız' });
      }
    };
    cek();
    const t = setInterval(cek, 300000);
    return () => { iptal = true; clearInterval(t); };
  }, []);

  // Gerçek telemetri: nabız (:8777/pulse) + sistem (:8791/api/sistem)
  useEffect(() => {
    if (!isLive) return;
    let iptal = false;

    const cek = async () => {
      const basla = performance.now();
      try {
        const [pR, sR] = await Promise.all([
          fetch(`${UCLAR.nabiz}/pulse`, { cache: 'no-store' }),
          fetch(`${UCLAR.web}/api/sistem`, { cache: 'no-store' }),
        ]);
        if (!pR.ok) throw new Error(`nabız HTTP ${pR.status}`);
        const p = await pR.json();
        const s = sR.ok ? await sR.json() : null;
        if (iptal) return;

        setLatencyMs(Math.round(performance.now() - basla));
        if (s) {
          if (typeof s.mhz_ort === 'number') setCpuFreqMhz(s.mhz_ort);
          if (typeof s.sicaklik_c === 'number') setCpuTempC(s.sicaklik_c);
          if (typeof s.cekirdek === 'number') setCekirdek(s.cekirdek);
          if (Array.isArray(s.mhz_dizi)) setMhzDizi(s.mhz_dizi);
          if (s.yuk) setYuk(s.yuk);
        }
        if (p.db) {
          setDbOzet({ mesaj: Number(p.db.mesaj ?? 0), oturum: Number(p.db.oturum ?? 0) });
        }
        setHostCpu(Number(p.pc?.cpu ?? 0));
        setHostRam(Number(p.pc?.ram?.pct ?? 0));

        const girdi: Record<string, any> = (p.nodes && typeof p.nodes === 'object') ? p.nodes : {};
        const gercek: NodeData[] = Object.entries(girdi).map(([id, v]: [string, any]) => ({
          id,
          name: id.toUpperCase(),
          role: 'canlı · nabız',
          status: v?.s === 'ok' ? 'ok' : v?.s === 'warn' ? 'warn' : 'bad',
          cpuUsage: 0,   // düğüm başına CPU ölçülmüyor (host değeri ayrı: hostCpu)
          memUsage: 0,   // düğüm başına RAM ölçülmüyor
          latencyMs: Number(v?.ms ?? 0),
          throughputKb: 0,
          uptimeSec: Number(p.uptime_s ?? 0),
          lastSync: new Date().toLocaleTimeString('tr-TR'),
          errorCount: v?.s === 'ok' ? 0 : 1,
          ip: '127.0.0.1',
          port: 0,
        }));
        if (gercek.length) setNodes(gercek);

        setChartData((prev) => [...prev.slice(1), {
          time: Date.now(),
          val1: Number(p.pc?.cpu ?? 0),
          val2: Number(p.pc?.ram?.pct ?? 0),
        }]);
      } catch {
        /* uç kapalıysa son değer korunur; uydurma sayı üretilmez */
      }
    };

    cek();
    const t = setInterval(cek, Math.max(50, sampleIntervalMs));
    return () => { iptal = true; clearInterval(t); };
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
        alertCount={olayHata}
        onEkranKoruyucu={() => {
          if (soundEnabled) sound.playClick();
          setKoruyucuAcik(true);
        }}
      />

      {/* Main Mission Viewport */}
      <main className="grow max-w-[1440px] w-full mx-auto px-3 sm:px-4 py-4 sm:py-6">
        {activeSector === 'harita' && (
          <div className="w-full rounded-xl overflow-hidden border border-white/10 bg-black/60">
            <iframe
              src="/harita3d.html"
              title="Theia 3D Sistem Şeması"
              allow="fullscreen"
              allowFullScreen
              className="w-full h-[calc(100vh-190px)] min-h-[520px] block"
            />
          </div>
        )}

        {activeSector === 'donanim' && (
          <div className="w-full rounded-xl overflow-hidden border border-white/10 bg-black/60">
            <iframe
              src="/donanim.html"
              title="Theia Teknik Çizim"
              allow="fullscreen"
              allowFullScreen
              className="w-full h-[calc(100vh-190px)] min-h-[520px] block"
            />
          </div>
        )}

        {activeSector === 'sahne' && (
          <div className="w-full rounded-xl overflow-hidden border border-white/10 bg-black/60">
            <iframe
              src="/sahne"
              title="Theia Sahne — canlı bellek evreni"
              allow="fullscreen"
              allowFullScreen
              className="w-full h-[calc(100vh-190px)] min-h-[520px] block"
            />
          </div>
        )}

        {activeSector === 'sistem' && (
          <div className="w-full rounded-xl overflow-hidden border border-white/10 bg-black/60">
            <iframe
              src="/sistem.html"
              title="Theia Sistem HUD — canlı PC yükü"
              allow="fullscreen"
              allowFullScreen
              className="w-full h-[calc(100vh-190px)] min-h-[520px] block"
            />
          </div>
        )}

        {activeSector === 'telemetry' && (
          <div className="space-y-3">
            <NabizKarti />
            <SectorOverview
            nodes={nodes}
            aggregate={aggregate}
            chartData={chartData}
            cpuFreqMhz={cpuFreqMhz}
            cpuTempC={cpuTempC}
            cekirdek={cekirdek}
            mhzDizi={mhzDizi}
            yuk={yuk}
            dbOzet={dbOzet}
            persona={persona}
            hostCpu={hostCpu}
            hostRam={hostRam}
            onExecuteProtocol={handleExecuteProtocol}
            onSelectNode={(nodeId) => {
              setSelectedNodeId(nodeId);
            }}
            onNavigateToSector={(sec) => setActiveSector(sec)}
            />
          </div>
        )}

        {activeSector === 'security' && (
          <SectorOlay onSayac={setOlayHata} />
        )}

        {activeSector === 'terminal' && (
          <SectorSohbet />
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
            latencyMs={latencyMs}
            isLive={isLive}
            onResetCalibration={handleResetCalibration}
          />
        )}

        {activeSector === 'kasa' && (
          <SectorKasa />
        )}

        {activeSector === 'kullanim' && (
          <SectorKullanim />
        )}

        {activeSector === 'icses' && (
          <SectorIcSes />
        )}

        {activeSector === 'persona' && (
          <SectorPersona />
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
          <span>KOKPİT: THEIA WEB</span>
          <span>// SÜRÜM: theia-web · 08.11.2026</span>
          <span className="text-[#2DD4BF]">TEMA: VOID BLACK</span>
        </div>
        <div className="flex items-center gap-3">
          <span>HATA SAYACI: {aggregate.criticalNodes + aggregate.warningNodes}</span>
          <span className="text-[#908DA9]">ÇEKİRDEK: {cekirdek} · DÜĞÜM: {aggregate.totalNodes}</span>
        </div>
      </footer>
      {/* Ekran koruyucu kaplaması — tam ekran, ESC ile kapanır */}
      {koruyucuAcik && <EkranKoruyucu onKapat={() => setKoruyucuAcik(false)} />}
    </div>
  );
}
