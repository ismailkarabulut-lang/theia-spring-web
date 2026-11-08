import React from 'react';

interface StatusPillProps {
  status: 'ok' | 'warn' | 'bad' | 'nominal' | 'uyari' | 'kritik' | 'beklemede';
  label?: string;
  className?: string;
}

export const StatusPill: React.FC<StatusPillProps> = ({ status, label, className = '' }) => {
  // Normalize status key
  const normalized = status.toLowerCase();
  
  let bg = 'bg-[#2DD4BF]/12';
  let text = 'text-[#2DD4BF]';
  let defaultLabel = 'NOMİNAL';

  if (normalized === 'bad' || normalized === 'kritik') {
    bg = 'bg-[#E85D24]/12';
    text = 'text-[#E85D24]';
    defaultLabel = 'KRİTİK';
  } else if (normalized === 'warn' || normalized === 'uyari') {
    bg = 'bg-[#EF9F27]/12';
    text = 'text-[#EF9F27]';
    defaultLabel = 'UYARI';
  } else if (normalized === 'beklemede') {
    bg = 'bg-[#4FA8D5]/12';
    text = 'text-[#4FA8D5]';
    defaultLabel = 'BEKLEMEDE';
  }

  const displayLabel = label || defaultLabel;

  return (
    <span
      className={`inline-flex items-center justify-center rounded-[999px] px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase select-none border border-current/15 ${bg} ${text} ${className}`}
    >
      {displayLabel}
    </span>
  );
};
