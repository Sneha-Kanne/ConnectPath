import React from 'react';
import { Wifi, Activity } from 'lucide-react';
import { RouteOption } from '../types';

interface ConnectivityTimelineProps {
  route: RouteOption;
}

/**
 * Returns the fraction (0..1) along the route polyline closest to `coord`.
 */
function fractionAlongRoute(route: RouteOption, coord: [number, number]): number {
  const coords = route.coordinates || [];
  if (coords.length < 2) return 0.5;

  let bestIndex = 0;
  let bestDist = Infinity;
  for (let i = 0; i < coords.length; i++) {
    const dLat = coords[i][0] - coord[0];
    const dLng = coords[i][1] - coord[1];
    const d = dLat * dLat + dLng * dLng;
    if (d < bestDist) {
      bestDist = d;
      bestIndex = i;
    }
  }
  return bestIndex / (coords.length - 1);
}

export const ConnectivityTimeline: React.FC<ConnectivityTimelineProps> = ({ route }) => {
  const width = 360;
  const height = 48;

  // We only know the route's average signal, not a measured per-segment profile.
  // Render an honest flat baseline at the average and mark real detected dead zones.
  const avgSignal = Math.max(0, Math.min(100, route.signalStrength || 0));
  const pointsCount = 10;
  const signalPoints = Array.from({ length: pointsCount }, () => avgSignal);

  const svgPath = signalPoints.map((val, i) => {
    const x = (i / (pointsCount - 1)) * width;
    const y = height - (val / 100) * height + 4;
    return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
  }).join(' ');

  const fillPath = `${svgPath} L ${width} ${height} L 0 ${height} Z`;
  const lineColor = route.id === 'fastest' ? 'var(--red)' : 'var(--accent)';

  const deadZones = route.deadZones ?? [];

  return (
    <div
      className="rounded-xl p-3 flex flex-col gap-1.5 w-full"
      style={{
        background: 'var(--bg-elevated)',
        border: '1px solid var(--border)',
        boxShadow: 'var(--shadow-md)',
      }}
    >
      <div
        className="flex items-center justify-between text-[10px] font-semibold"
        style={{ fontFamily: 'var(--font-sans)' }}
      >
        <span className="flex items-center gap-1.5" style={{ color: 'var(--accent)' }}>
          <Wifi size={12} />
          Signal along route
        </span>
        <span className="flex items-center gap-1 font-mono" style={{ color: 'var(--text-secondary)' }}>
          <Activity size={10} style={{ color: 'var(--accent)' }} />
          Avg {route.signalStrength}%
        </span>
      </div>

      <div
        className="relative w-full h-14 rounded-lg overflow-hidden py-1 px-1"
        style={{ background: 'var(--bg-input)', border: '1px solid var(--border)' }}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full overflow-visible"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="signal-gradient" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={lineColor} stopOpacity="0.25" />
              <stop offset="50%" stopColor={lineColor} stopOpacity="0.15" />
              <stop offset="100%" stopColor={lineColor} stopOpacity="0.25" />
            </linearGradient>
          </defs>
          <path d={fillPath} fill="url(#signal-gradient)" />
          <path
            d={svgPath}
            fill="none"
            stroke={lineColor}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        {/* Timeline markers */}
        <div
          className="absolute inset-x-3 bottom-0.5 flex justify-between text-[8px] font-sans select-none"
          style={{ color: 'var(--text-muted)' }}
        >
          <span>Start</span>
          <span>{Math.round(route.duration / 2)} min</span>
          <span>{route.duration} min</span>
        </div>

        {/* Real detected dead zones */}
        {deadZones.map((zone, i) => (
          <div
            key={i}
            className="absolute top-2 flex flex-col items-center pointer-events-none"
            style={{ left: `${Math.min(98, Math.max(2, fractionAlongRoute(route, zone.coordinates) * 100))}%`, transform: 'translateX(-50%)' }}
          >
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--red)' }} />
            <span className="text-[7px] font-semibold mt-0.5" style={{ color: 'var(--red)' }}>
              dead zone
            </span>
          </div>
        ))}
      </div>

      {/* Honest note: baseline is the route average, not a measured per-segment scan */}
      <span className="text-[8px]" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-sans)' }}>
        Baseline shows route average; only detected dead zones are marked.
      </span>
    </div>
  );
};
