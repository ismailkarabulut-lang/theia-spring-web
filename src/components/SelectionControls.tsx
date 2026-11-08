import React from 'react';

interface CheckboxProps {
  id?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
}

export const CockpitCheckbox: React.FC<CheckboxProps> = ({
  id,
  checked,
  onChange,
  label,
  description,
  disabled = false,
}) => {
  return (
    <label
      htmlFor={id}
      className={`inline-flex items-start gap-2.5 cursor-pointer select-none group ${
        disabled ? 'opacity-40 cursor-not-allowed' : ''
      }`}
    >
      <button
        id={id}
        role="checkbox"
        type="button"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={`w-4 h-4 rounded-[4px] shrink-0 mt-0.5 flex items-center justify-center transition-colors border ${
          checked
            ? 'bg-[#7C6EF5] border-[#7C6EF5]'
            : 'bg-transparent border-white/20 group-hover:border-white/40'
        } focus:outline-none focus:ring-1 focus:ring-[#7C6EF5]`}
      >
        {checked && (
          <svg
            className="w-2.5 h-2.5 text-white stroke-white stroke-[1.75]"
            viewBox="0 0 12 12"
            fill="none"
          >
            <path
              d="M2.5 6.5L4.8 9L9.5 3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </button>
      {label && (
        <div className="flex flex-col text-left">
          <span className="font-mono text-[12px] font-medium text-white group-hover:text-[#c6bfff] transition-colors leading-tight">
            {label}
          </span>
          {description && (
            <span className="font-sans text-[11px] text-[#908DA9] leading-normal mt-0.5">
              {description}
            </span>
          )}
        </div>
      )}
    </label>
  );
};

interface RadioProps {
  id?: string;
  name?: string;
  value: string;
  selectedValue: string;
  onChange: (value: string) => void;
  label?: string;
  disabled?: boolean;
}

export const CockpitRadio: React.FC<RadioProps> = ({
  id,
  value,
  selectedValue,
  onChange,
  label,
  disabled = false,
}) => {
  const isSelected = selectedValue === value;

  return (
    <label
      htmlFor={id}
      className={`inline-flex items-center gap-2 cursor-pointer select-none group ${
        disabled ? 'opacity-40 cursor-not-allowed' : ''
      }`}
    >
      <button
        id={id}
        role="radio"
        type="button"
        aria-checked={isSelected}
        disabled={disabled}
        onClick={() => !disabled && onChange(value)}
        className={`w-4 h-4 rounded-full shrink-0 flex items-center justify-center transition-colors border ${
          isSelected
            ? 'border-[#2DD4BF] bg-transparent'
            : 'border-white/20 bg-transparent group-hover:border-white/40'
        } focus:outline-none focus:ring-1 focus:ring-[#2DD4BF]`}
      >
        {isSelected && (
          <span className="w-1.5 h-1.5 rounded-full bg-[#2DD4BF] signal-glow-teal" />
        )}
      </button>
      {label && (
        <span
          className={`font-mono text-[11.5px] transition-colors ${
            isSelected ? 'text-[#2DD4BF] font-semibold' : 'text-[#908DA9] group-hover:text-white'
          }`}
        >
          {label}
        </span>
      )}
    </label>
  );
};
