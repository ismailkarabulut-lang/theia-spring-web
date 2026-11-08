import React from 'react';

interface TelemetryPoint {
  time: number;
  val1: number; // primary signal 0-100 (e.g. CPU/Freq)
  val2: number; // secondary signal 0-100 (e.g. I/O)
  val3?: number; // tertiary signal 0-100 (e.g. Memory)
}

interface LiveTelemetryChartProps {
  data: TelemetryPoint[];
  height?: number;
  channel1Name?: string;
  channel2Name?: string;
  channel1Color?: string;
  channel2Color?: string;
  unit?: string;
}

export const LiveTelemetryChart: React.FC<LiveTelemetryChartProps> = ({
  data,
  height = 110,
  channel1Name = 'CH-1 SİNYAL',
  channel2Name = 'CH-2 AKIŞ',
  channel1Color = '#2DD4BF',
  channel2Color = '#7C6EF5',
}) => {
  const width = 500;
  const paddingBottom = 16;
  const paddingTop = 12;
  const chartHeight = height - paddingBottom - paddingTop;

  // Build SVG path
  const points1 = data.map((d, index) => {
    const x = (index / Math.max(1, data.length - 1)) * width;
    const y = paddingTop + chartHeight - (Math.min(100, Math.max(0, d.val1)) / 100) * chartHeight;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const points2 = data.map((d, index) => {
    const x = (index / Math.max(1, data.length - 1)) * width;
    const y = paddingTop + chartHeight - (Math.min(100, Math.max(0, d.val2)) / 100) * chartHeight;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const pathD1 = points1.length > 0 ? `M ${points1.join(' L ')}` : '';
  const pathD2 = points2.length > 0 ? `M ${points2.join(' L ')}` : '';

  // Get current readings
  const latest1 = data.length > 0 ? data[data.length - 1].val1 : 0;
  const latest2 = data.length > 0 ? data[data.length - 1].val2 : 0;

  return (
    <div className="w-full relative flex flex-col font-mono">
      {/* Legend & Channel Header */}
      <div className="flex items-center justify-between text-[10px] mb-1.5 px-0.5">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span
              className="w-2 h-0.5"
              style={{ backgroundColor: channel1Color }}
            />
            <span className="text-[#908DA9] uppercase tracking-wider">{channel1Name}</span>
            <span className="text-white font-bold">{latest1.toFixed(1)}%</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span
              className="w-2 h-0.5"
              style={{ backgroundColor: channel2Color }}
            />
            <span className="text-[#908DA9] uppercase tracking-wider">{channel2Name}</span>
            <span className="text-white font-bold">{latest2.toFixed(1)}%</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-[#48465B] text-[9px]">
          <span>GRID: 25% ARALIK</span>
          <span className="text-[#2DD4BF] animate-pulse">● CANLI</span>
        </div>
      </div>

      {/* SVG Canvas */}
      <div className="w-full bg-white/[0.015] border border-white/10 rounded-[8px] overflow-hidden relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full block"
          style={{ height: `${height}px` }}
          preserveAspectRatio="none"
        >
          {/* Subtle grid lines */}
          <line
            x1="0"
            y1={paddingTop + chartHeight * 0.25}
            x2={width}
            y2={paddingTop + chartHeight * 0.25}
            stroke="rgba(255,255,255,0.06)"
            strokeDasharray="2 4"
            strokeWidth="1"
          />
          <line
            x1="0"
            y1={paddingTop + chartHeight * 0.5}
            x2={width}
            y2={paddingTop + chartHeight * 0.5}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="1"
          />
          <line
            x1="0"
            y1={paddingTop + chartHeight * 0.75}
            x2={width}
            y2={paddingTop + chartHeight * 0.75}
            stroke="rgba(255,255,255,0.06)"
            strokeDasharray="2 4"
            strokeWidth="1"
          />

          {/* Vertical time grid */}
          {[0.2, 0.4, 0.6, 0.8].map((frac) => (
            <line
              key={frac}
              x1={width * frac}
              y1={paddingTop}
              x2={width * frac}
              y2={paddingTop + chartHeight}
              stroke="rgba(255,255,255,0.04)"
              strokeDasharray="2 4"
              strokeWidth="1"
            />
          ))}

          {/* Trace 2 */}
          {pathD2 && (
            <path
              d={pathD2}
              fill="none"
              stroke={channel2Color}
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Trace 1 */}
          {pathD1 && (
            <path
              d={pathD1}
              fill="none"
              stroke={channel1Color}
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Active head marker */}
          {data.length > 0 && (
            <circle
              cx={width}
              cy={
                paddingTop +
                chartHeight -
                (Math.min(100, Math.max(0, latest1)) / 100) * chartHeight
              }
              r="2.5"
              fill={channel1Color}
            />
          )}
        </svg>

        {/* Axis markers */}
        <div className="absolute left-1.5 top-1 text-[8px] text-[#48465B] font-mono select-none">
          100%
        </div>
        <div className="absolute left-1.5 bottom-1 text-[8px] text-[#48465B] font-mono select-none">
          0%
        </div>
        <div className="absolute right-1.5 bottom-1 text-[8px] text-[#48465B] font-mono select-none">
          T-0s
        </div>
        <div className="absolute right-[40%] bottom-1 text-[8px] text-[#48465B] font-mono select-none">
          T-15s
        </div>
      </div>
    </div>
  );
};
