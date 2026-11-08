import React, { useState } from 'react';
import { NodeData, formatTurkishNumber } from '../utils/telemetry';
import { StatusPill } from './StatusPill';
import { MetricRow } from './MetricRow';
import { CockpitButton } from './CockpitButton';
import { Server, Activity, RotateCcw, ShieldOff, ShieldCheck, Send, CheckCircle2 } from 'lucide-react';

interface SectorNodesProps {
  nodes: NodeData[];
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
  onRebootNode: (nodeId: string) => void;
  onToggleIsolateNode: (nodeId: string) => void;
  onPingNode: (nodeId: string) => void;
}

export const SectorNodes: React.FC<SectorNodesProps> = ({
  nodes,
  selectedNodeId,
  onSelectNode,
  onRebootNode,
  onToggleIsolateNode,
  onPingNode,
}) => {
  const [filter, setFilter] = useState<'all' | 'ok' | 'warn' | 'bad'>('all');
  const [pingSuccessMsg, setPingSuccessMsg] = useState<string | null>(null);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || nodes[0];

  const filteredNodes = nodes.filter((n) => {
    if (filter === 'all') return true;
    return n.status === filter;
  });

  const handlePing = (id: string) => {
    onPingNode(id);
    setPingSuccessMsg(`${id} -> 32 bayt paket başarıyla iletildi (Gecikme: ${formatTurkishNumber(selectedNode.latencyMs, 'ms')})`);
    setTimeout(() => {
      setPingSuccessMsg(null);
    }, 4000);
  };

  return (
    <div className="space-y-4">
      {/* Header Eyebrow + Heading */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="text-left">
          <span className="font-mono text-[10px] font-extrabold tracking-[2.5px] text-[#7C6EF5] uppercase block">
            SEKTÖR 02 // DÜĞÜM VE MATRİS TOPOLOJİSİ
          </span>
          <h2 className="font-sans text-[20px] sm:text-[26px] font-bold text-white tracking-[-0.7px] leading-tight mt-0.5">
            Küme Düğümleri & Teşhis
          </h2>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-1.5 font-mono text-[11px] overflow-x-auto pb-0.5 scrollbar-none">
          <span className="text-[#908DA9] mr-1 text-[10px] uppercase">FİLTRE:</span>
          {(['all', 'ok', 'warn', 'bad'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-2.5 py-1 rounded-[7px] border transition-colors cursor-pointer uppercase text-[10px] ${
                filter === f
                  ? 'border-[#7C6EF5] bg-[#7C6EF5]/15 text-white font-bold'
                  : 'border-white/10 bg-white/[0.02] text-[#908DA9] hover:text-white'
              }`}
            >
              {f === 'all' ? 'TÜMÜ' : f === 'ok' ? 'NOMİNAL' : f === 'warn' ? 'UYARI' : 'KRİTİK'}
            </button>
          ))}
        </div>
      </div>

      {/* Main Grid: Node Cards (Left) and Deep Inspector (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Node Cards Column (7 cols) */}
        <div className="lg:col-span-7 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {filteredNodes.map((node) => {
              const isSelected = node.id === selectedNode.id;
              return (
                <div
                  key={node.id}
                  onClick={() => onSelectNode(node.id)}
                  className={`p-3.5 rounded-[13px] border transition-all cursor-pointer text-left select-none relative ${
                    isSelected
                      ? 'border-[#7C6EF5] bg-white/[0.06] ring-1 ring-[#7C6EF5]/50'
                      : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <Server className={`w-4 h-4 ${isSelected ? 'text-[#7C6EF5]' : 'text-[#908DA9]'}`} />
                      <div>
                        <div className="font-mono text-[13px] font-bold text-white leading-tight">
                          {node.id}
                        </div>
                        <div className="font-sans text-[11px] text-[#908DA9]">
                          {node.role}
                        </div>
                      </div>
                    </div>
                    <StatusPill status={node.status} />
                  </div>

                  {/* Quick specs */}
                  <div className="space-y-1.5 font-mono text-[11px] mt-2 pt-2 border-t border-white/5">
                    <div className="flex justify-between items-center text-[#908DA9]">
                      <span>İŞLEMCİ</span>
                      <span className="text-white font-semibold">%{node.cpuUsage}</span>
                    </div>
                    <div className="w-full bg-white/5 h-1.5 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          node.cpuUsage > 85 ? 'bg-[#E85D24]' : node.cpuUsage > 70 ? 'bg-[#EF9F27]' : 'bg-[#7C6EF5]'
                        }`}
                        style={{ width: `${node.cpuUsage}%` }}
                      />
                    </div>

                    <div className="flex justify-between items-center text-[#908DA9] pt-1">
                      <span>BELLEK</span>
                      <span className="text-white font-semibold">%{node.memUsage}</span>
                    </div>
                    <div className="w-full bg-white/5 h-1.5 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#2DD4BF] rounded-full"
                        style={{ width: `${node.memUsage}%` }}
                      />
                    </div>

                    <div className="flex justify-between items-center text-[10px] text-[#48465B] pt-1">
                      <span>{node.ip}:{node.port}</span>
                      <span className="text-[#2DD4BF] font-mono">{formatTurkishNumber(node.latencyMs, 'ms')}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Selected Node Inspector (5 cols) */}
        <div className="lg:col-span-5 bg-white/[0.03] border border-white/10 rounded-[13px] p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between border-b border-white/10 pb-3 mb-3">
              <div>
                <span className="font-mono text-[10px] font-extrabold tracking-[2.5px] text-[#7C6EF5] uppercase block">
                  DÜĞÜM AYRINTILARI
                </span>
                <h3 className="font-mono text-[18px] font-bold text-white leading-tight">
                  {selectedNode.id}
                </h3>
                <span className="font-mono text-[11px] text-[#908DA9]">
                  {selectedNode.ip}:{selectedNode.port} // {selectedNode.role}
                </span>
              </div>
              <StatusPill status={selectedNode.status} />
            </div>

            {/* Notification if ping executed */}
            {pingSuccessMsg && (
              <div className="mb-3 p-2 bg-[#2DD4BF]/10 border border-[#2DD4BF]/30 rounded-[8px] flex items-center gap-2 font-mono text-[11px] text-[#2DD4BF]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{pingSuccessMsg}</span>
              </div>
            )}

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-2 mb-4">
              <CockpitButton
                variant="primary"
                size="sm"
                onClick={() => handlePing(selectedNode.id)}
                icon={<Send className="w-3.5 h-3.5" />}
              >
                PAKET PING
              </CockpitButton>

              <CockpitButton
                variant="secondary"
                size="sm"
                onClick={() => onRebootNode(selectedNode.id)}
                icon={<RotateCcw className="w-3.5 h-3.5" />}
              >
                BAŞLAT
              </CockpitButton>

              <CockpitButton
                variant={selectedNode.status === 'bad' ? 'primary' : 'danger'}
                size="sm"
                className="col-span-2"
                onClick={() => onToggleIsolateNode(selectedNode.id)}
                icon={
                  selectedNode.status === 'bad' ? (
                    <ShieldCheck className="w-3.5 h-3.5" />
                  ) : (
                    <ShieldOff className="w-3.5 h-3.5" />
                  )
                }
              >
                {selectedNode.status === 'bad' ? 'KARANTİNADAN ÇIKAR' : 'GÜVENLİK İZOLASYONUNA AL'}
              </CockpitButton>
            </div>

            {/* Detailed KPIs using MetricRow */}
            <div className="space-y-1">
              <MetricRow
                label="İŞLEMCİ KULLANIMI"
                value={`%${selectedNode.cpuUsage}`}
                accentColor="#7C6EF5"
              />
              <MetricRow
                label="BELLEK YERLEŞİMİ"
                value={`%${selectedNode.memUsage}`}
                accentColor="#2DD4BF"
              />
              <MetricRow
                label="AĞ GECİKMESİ"
                value={formatTurkishNumber(selectedNode.latencyMs, 'ms')}
                accentColor="#4FA8D5"
              />
              <MetricRow
                label="ANLIK VERİ AKIŞI"
                value={formatTurkishNumber(selectedNode.throughputKb, 'KB/s')}
                accentColor="#EF9F27"
              />
              <MetricRow
                label="KÜMÜLATİF HATA"
                value={`${selectedNode.errorCount} ADET`}
                badge={
                  selectedNode.errorCount > 0 ? (
                    <StatusPill status={selectedNode.errorCount > 5 ? 'bad' : 'warn'} label={`${selectedNode.errorCount} HATA`} />
                  ) : (
                    <StatusPill status="ok" label="SIFIR" />
                  )
                }
              />
              <MetricRow
                label="SON SENKRON"
                value={selectedNode.lastSync}
                showDivider={false}
              />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-white/5 font-mono text-[10px] text-[#48465B] flex justify-between">
            <span>DONANIM: AV-X900 BLADE</span>
            <span>DONANIM YAZILIMI: v4.2.1-PROD</span>
          </div>
        </div>
      </div>
    </div>
  );
};
