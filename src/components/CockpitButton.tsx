import React from 'react';

interface CockpitButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  children: React.ReactNode;
  icon?: React.ReactNode;
  size?: 'normal' | 'sm';
}

export const CockpitButton: React.FC<CockpitButtonProps> = ({
  variant = 'secondary',
  children,
  icon,
  size = 'normal',
  className = '',
  disabled,
  ...props
}) => {
  const isSm = size === 'sm';
  const heightClass = isSm ? 'h-[30px] px-2.5 text-[11px]' : 'h-[38px] px-3.5 text-[13px]';

  let variantStyles = '';

  if (variant === 'primary') {
    variantStyles =
      'bg-[#7C6EF5] text-[#03020A] font-bold hover:bg-[#8e81fa] active:bg-[#978BFA] border-transparent shadow-none';
  } else if (variant === 'danger') {
    variantStyles =
      'bg-[#E85D24]/15 border border-[#E85D24]/40 text-[#E85D24] font-semibold hover:bg-[#E85D24]/25 hover:border-[#E85D24] active:bg-[#E85D24]/30';
  } else if (variant === 'ghost') {
    variantStyles =
      'bg-transparent border border-transparent text-[#908DA9] hover:text-white hover:bg-white/[0.04] active:bg-white/[0.07]';
  } else {
    // Secondary / Ghost Instrument Button
    variantStyles =
      'bg-white/[0.03] border border-white/10 text-white font-medium hover:bg-white/[0.06] hover:border-white/20 active:border-[#7C6EF5] focus:border-[#7C6EF5] focus:outline-none';
  }

  return (
    <button
      {...props}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-[11px] font-mono tracking-wide uppercase transition-all select-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${heightClass} ${variantStyles} ${className}`}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
    </button>
  );
};
