import React from 'react';

interface MetricRowProps {
  label: string;
  value: string | React.ReactNode;
  unit?: string;
  badge?: React.ReactNode;
  accentColor?: string;
  showDivider?: boolean;
}

export const MetricRow: React.FC<MetricRowProps> = ({
  label,
  value,
  unit,
  badge,
  accentColor,
  showDivider = true,
}) => {
  return (
    <div
      className={`group flex items-baseline justify-between py-2 text-left ${
        showDivider ? 'border-b border-white/5 last:border-b-0' : ''
      }`}
    >
      <div className="flex items-center gap-2 max-w-[55%] truncate">
        {accentColor && (
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ backgroundColor: accentColor }}
          />
        )}
        <span className="font-mono text-[11px] font-medium tracking-wide text-[#908DA9] truncate uppercase">
          {label}
        </span>
      </div>

      {/* Dotted leader */}
      <div className="mx-2 grow border-b border-dotted border-white/10 hidden sm:block h-0 self-center" />

      <div className="flex items-baseline gap-1.5 shrink-0">
        <span className="font-mono text-[18px] sm:text-[19px] font-bold tracking-tight text-white">
          {value}
        </span>
        {unit && (
          <span className="font-mono text-[11px] font-medium text-[#908DA9] uppercase">
            {unit}
          </span>
        )}
        {badge && <div className="ml-1 self-center">{badge}</div>}
      </div>
    </div>
  );
};
