import React, { useState } from 'react';
import { SecurityEvent } from '../utils/telemetry';
import { StatusPill } from './StatusPill';
import { MetricRow } from './MetricRow';
import { CockpitCheckbox } from './SelectionControls';
import { CockpitButton } from './CockpitButton';
import { ShieldCheck, ShieldAlert, Key, RefreshCw, Lock, AlertOctagon } from 'lucide-react';

interface SectorSecurityProps {
  events: SecurityEvent[];
  onClearEvents: () => void;
  onRotateKeys: () => void;
  onTriggerLockdown: () => void;
}

export const SectorSecurity: React.FC<SectorSecurityProps> = ({
  events,
  onClearEvents,
  onRotateKeys,
  onTriggerLockdown,
}) => {
  // Security protocol rules state (using custom 16x16 checkboxes)
  const [rules, setRules] = useState({
    tls13: true,
    ddosFilter: true,
    mtlsVerification: true,
    autoQuarantine: false,
    aslrProtection: true,
  });

  const toggleRule = (key: keyof typeof rules) => {
    setRules((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const criticalCount = events.filter((e) => e.severity === 'bad').length;
  const warningCount = events.filter((e) => e.severity === 'warn').length;

  return (
    <div className="space-y-4">
      {/* Header Eyebrow + Heading */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="text-left">
          <span className="font-mono text-[10px] font-extrabold tracking-[2.5px] text-[#E85D24] uppercase block">
            SEKTÖR 03 // GÜVENLİK VE SAVUNMA HATTI
          </span>
          <h2 className="font-sans text-[20px] sm:text-[26px] font-bold text-white tracking-[-0.7px] leading-tight mt-0.5">
            Güvenlik Protokolü & Tehdit Matrisi
          </h2>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <CockpitButton
            variant="secondary"
            size="sm"
            onClick={onRotateKeys}
            icon={<Key className="w-3.5 h-3.5 text-[#E8B86D]" />}
          >
            ANAHTARLARI DÖNDÜR
          </CockpitButton>

          <CockpitButton
            variant="danger"
            size="sm"
            onClick={onTriggerLockdown}
            icon={<AlertOctagon className="w-3.5 h-3.5" />}
          >
            ACİL KİLİTLEME
          </CockpitButton>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Column: Security Status & Rules (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          {/* Security Status Box */}
          <div className="bg-white/[0.03] border border-white/10 rounded-[13px] p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#2DD4BF]" />
                <span className="font-mono text-[10px] font-extrabold tracking-[2.5px] text-[#2DD4BF] uppercase">
                  SAVUNMA KALKANI DURUMU
                </span>
              </div>
              <StatusPill
                status={criticalCount > 0 ? 'bad' : warningCount > 0 ? 'warn' : 'ok'}
                label={criticalCount > 0 ? 'TEHDİT VAR' : warningCount > 0 ? 'YÜKSEK İZLEME' : 'KORUMALI'}
              />
            </div>

            <div className="space-y-1">
              <MetricRow
                label="KRİTİK GÜVENLİK ANOMALİSİ"
                value={`${criticalCount} ADET`}
                accentColor="#E85D24"
              />
              <MetricRow
                label="UYARI SEVİYESİNDEKİ OLAYLAR"
                value={`${warningCount} ADET`}
                accentColor="#EF9F27"
              />
              <MetricRow
                label="KRİPTO ŞİFRELEME ALGORİTMASI"
                value="AES-256-GCM"
                accentColor="#7C6EF5"
              />
              <MetricRow
                label="SON ANAHTAR DÖNGÜSÜ"
                value="04:22 DAKİKA ÖNCE"
                showDivider={false}
              />
            </div>
          </div>

          {/* Active Defense Rules Checklist (using custom Checkboxes) */}
          <div className="bg-white/[0.03] border border-white/10 rounded-[13px] p-4">
            <div className="flex items-center justify-between mb-3 border-b border-white/10 pb-2">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#7C6EF5]" />
                <span className="font-mono text-[10px] font-extrabold tracking-[2px] text-[#7C6EF5] uppercase">
                  AKTİF GÜVENLİK POLİTİKALARI
                </span>
              </div>
              <span className="font-mono text-[10px] text-[#908DA9]">
                5 KURAL
              </span>
            </div>

            <div className="space-y-3 pt-1">
              <CockpitCheckbox
                id="rule-tls"
                checked={rules.tls13}
                onChange={() => toggleRule('tls13')}
                label="TLS 1.3 PROTOKOL ZORUNLULUĞU"
                description="Eski TLS 1.0/1.1/1.2 el sıkışmalarını derhal reddeder."
              />

              <CockpitCheckbox
                id="rule-ddos"
                checked={rules.ddosFilter}
                onChange={() => toggleRule('ddosFilter')}
                label="DDOS FİLTRESİ VE HIZ SINIRLAMA"
                description="IP başına 5.000 req/s sınır aşımında trafiği nötrler."
              />

              <CockpitCheckbox
                id="rule-mtls"
                checked={rules.mtlsVerification}
                onChange={() => toggleRule('mtlsVerification')}
                label="KARŞILIKLI SERTİFİKA (mTLS)"
                description="Düğümler arası doğrudan kriptografik kimlik denetimi."
              />

              <CockpitCheckbox
                id="rule-autoQuarantine"
                checked={rules.autoQuarantine}
                onChange={() => toggleRule('autoQuarantine')}
                label="OTOMATİK TEHDİT İZOLASYONU"
                description="3 başarısız doğrulamada düğümü karantinaya taşır."
              />

              <CockpitCheckbox
                id="rule-aslr"
                checked={rules.aslrProtection}
                onChange={() => toggleRule('aslrProtection')}
                label="BELLEK TAŞIRMA KALKANI (ASLR/DEP)"
                description="Rastgele adres uzayı ile tampon istismarlarını engeller."
              />
            </div>
          </div>
        </div>

        {/* Right Column: Security Threat Event Log Table (7 cols) */}
        <div className="lg:col-span-7 bg-white/[0.03] border border-white/10 rounded-[13px] p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3 border-b border-white/10 pb-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#EF9F27]" />
                <span className="font-mono text-[10px] font-extrabold tracking-[2px] text-[#EF9F27] uppercase">
                  GÜVENLİK ANOMALİ GÜNLÜĞÜ
                </span>
              </div>
              <button
                type="button"
                onClick={onClearEvents}
                className="font-mono text-[10px] text-[#908DA9] hover:text-white cursor-pointer uppercase"
              >
                GÜNLÜĞÜ TEMİZLE
              </button>
            </div>

            {/* Event List */}
            <div className="space-y-2 overflow-y-auto max-h-[460px] pr-1">
              {events.length === 0 ? (
                <div className="text-center py-12 text-[#908DA9] font-mono text-[12px]">
                  KAYITLI GÜVENLİK ANOMALİSİ BULUNMUYOR. SİSTEM KORUMALI.
                </div>
              ) : (
                events.map((evt) => (
                  <div
                    key={evt.id}
                    className="p-3 bg-white/[0.02] border border-white/5 rounded-[9px] hover:border-white/15 transition-all text-left font-mono"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-[#908DA9]">{evt.timestamp}</span>
                        <span className="text-[11px] font-bold text-white">{evt.code}</span>
                      </div>
                      <StatusPill status={evt.severity} />
                    </div>

                    <div className="text-[12px] text-[#e6e0f2] font-sans my-1">
                      {evt.description}
                    </div>

                    <div className="flex flex-wrap items-center justify-between text-[10px] text-[#48465B] pt-1 border-t border-white/5">
                      <span>KAYNAK: {evt.source} → HEDEF: {evt.targetNode}</span>
                      <span className="text-[#2DD4BF] font-semibold">{evt.actionTaken}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-white/5 font-mono text-[10px] text-[#48465B] flex justify-between">
            <span>SALDIRI TESPİT SİSTEMİ (IDS): AKTİF</span>
            <span>GÜNCELLEME: ANLIK AKIŞ</span>
          </div>
        </div>
      </div>
    </div>
  );
};
