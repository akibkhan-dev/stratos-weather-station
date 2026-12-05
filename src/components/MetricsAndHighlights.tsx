import {
  Cloud,
  CloudRain,
  Droplets,
  Eye,
  Gauge,
  Sun,
  Sunrise,
  Wind,
} from 'lucide-react';
import {
  classifyHumidity,
  classifyPressure,
  classifyUvIndex,
  computeDaylightProgress,
  degreesToCompass,
  formatIsoClockTime,
  formatWindSpeed,
} from '../lib/weatherEngine';
import type { TemperatureUnit, WeatherBundle } from '../types/weather';

interface MetricsAndHighlightsProps {
  weather: WeatherBundle;
  unit: TemperatureUnit;
  nowMs: number;
}

export function MetricsAndHighlights({ weather, unit, nowMs }: MetricsAndHighlightsProps) {
  const cur = weather.current;
  const uvInfo = classifyUvIndex(cur.uvIndex);
  const compass = degreesToCompass(cur.windDirection);
  const visibilityKm =
    typeof cur.visibility === 'number' ? Number((cur.visibility / 1000).toFixed(1)) : null;
  const daylight = computeDaylightProgress(
    weather.utcOffsetSeconds,
    cur.sunrise,
    cur.sunset,
    nowMs
  );

  const angleRad = Math.PI * (1 - daylight.progress);
  const sunX = 80 + 58 * Math.cos(angleRad);
  const sunY = 66 - 58 * Math.sin(angleRad);

  const uvMarkerPct =
    typeof cur.uvIndex === 'number' ? Math.min(100, Math.max(0, (cur.uvIndex / 11) * 100)) : 0;
  const pressurePct =
    typeof cur.surfacePressure === 'number'
      ? Math.min(100, Math.max(0, ((cur.surfacePressure - 970) / 80) * 100))
      : 50;
  const visibilityPct =
    visibilityKm !== null ? Math.min(100, Math.max(8, (visibilityKm / 20) * 100)) : 0;
  const todayDaily = weather.daily[0];

  return (
    <section aria-label="Weather Conditions and Metrics" className="space-y-4">
      <div className="hero-sky-text flex items-baseline justify-between gap-4 px-1">
        <h2 className="text-base font-semibold tracking-tight sm:text-lg">
          Atmospheric Conditions
        </h2>
        <span className="font-mono-tabular text-xs opacity-85">
          Live Open-Meteo surface sensors
        </span>
      </div>

      {/* Uniform 8-card grid: 2 columns on mobile, 4 columns on desktop (zero orphan gaps) */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {/* 1. Humidity */}
        <article className="weather-card flex min-h-[168px] flex-col justify-between rounded-3xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
              Humidity
            </span>
            <Droplets className="h-4 w-4 text-sky-500 shrink-0" aria-hidden="true" />
          </div>

          <div className="my-2">
            <p className="font-mono-tabular text-3xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {cur.humidity !== null ? Math.round(cur.humidity) : '--'}
              <span className="ml-0.5 text-sm font-normal" style={{ color: 'var(--text-muted)' }}>
                %
              </span>
            </p>
            <div
              className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: 'var(--border-card-inner)' }}
            >
              <div
                className="h-full rounded-full bg-sky-500 transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(0, cur.humidity ?? 0))}%` }}
              />
            </div>
          </div>

          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {classifyHumidity(cur.humidity)}
          </p>
        </article>

        {/* 2. Wind Speed & Direction */}
        <article className="weather-card flex min-h-[168px] flex-col justify-between rounded-3xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
              Wind
            </span>
            <Wind className="h-4 w-4 text-teal-500 shrink-0" aria-hidden="true" />
          </div>

          <div className="my-1.5 flex items-center justify-between gap-2">
            <div>
              <p className="font-mono-tabular text-2xl font-semibold tracking-tight sm:text-3xl" style={{ color: 'var(--text-primary)' }}>
                {cur.windSpeed !== null
                  ? unit === 'F'
                    ? Math.round(cur.windSpeed * 0.621371)
                    : Math.round(cur.windSpeed)
                  : '--'}
                <span className="ml-1 text-xs font-normal" style={{ color: 'var(--text-muted)' }}>
                  {unit === 'F' ? 'mph' : 'km/h'}
                </span>
              </p>
              <p className="mt-0.5 font-mono-tabular text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                {compass} · {cur.windDirection !== null ? `${Math.round(cur.windDirection)}°` : '--'}
              </p>
            </div>

            {/* Compact Compass Dial */}
            <div
              className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border"
              style={{ borderColor: 'var(--border-card-inner)' }}
              aria-hidden="true"
            >
              <span className="absolute top-0.5 text-[8px] font-bold" style={{ color: 'var(--text-muted)' }}>
                N
              </span>
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5 transition-transform duration-500"
                style={{
                  transform: `rotate(${cur.windDirection ?? 0}deg)`,
                  color: 'var(--accent-primary)',
                }}
              >
                <path fill="currentColor" d="M12 3L16 17L12 14.2L8 17L12 3Z" />
              </svg>
            </div>
          </div>

          <p className="font-mono-tabular text-xs" style={{ color: 'var(--text-secondary)' }}>
            Gusts {formatWindSpeed(cur.windGusts, unit)}
          </p>
        </article>

        {/* 3. Atmospheric Pressure */}
        <article className="weather-card flex min-h-[168px] flex-col justify-between rounded-3xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
              Pressure
            </span>
            <Gauge className="h-4 w-4 text-indigo-500 shrink-0" aria-hidden="true" />
          </div>

          <div className="my-2">
            <p className="font-mono-tabular text-3xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {cur.surfacePressure !== null ? Math.round(cur.surfacePressure) : '--'}
              <span className="ml-1 text-xs font-normal" style={{ color: 'var(--text-muted)' }}>
                hPa
              </span>
            </p>
            <div
              className="relative mt-2.5 h-1.5 w-full rounded-full"
              style={{ backgroundColor: 'var(--border-card-inner)' }}
            >
              <span
                className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
                style={{
                  left: `${pressurePct}%`,
                  backgroundColor: 'var(--accent-primary)',
                }}
              />
            </div>
          </div>

          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {classifyPressure(cur.surfacePressure)}
          </p>
        </article>

        {/* 4. Visibility */}
        <article className="weather-card flex min-h-[168px] flex-col justify-between rounded-3xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
              Visibility
            </span>
            <Eye className="h-4 w-4 text-cyan-500 shrink-0" aria-hidden="true" />
          </div>

          <div className="my-2">
            <p className="font-mono-tabular text-3xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {visibilityKm !== null ? visibilityKm : '--'}
              <span className="ml-1 text-xs font-normal" style={{ color: 'var(--text-muted)' }}>
                km
              </span>
            </p>
            <div
              className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: 'var(--border-card-inner)' }}
            >
              <div
                className="h-full rounded-full bg-cyan-500 transition-all duration-500"
                style={{ width: `${visibilityPct}%` }}
              />
            </div>
          </div>

          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {visibilityKm !== null
              ? visibilityKm >= 10
                ? 'Clear horizontal view'
                : visibilityKm >= 4
                  ? 'Light atmospheric haze'
                  : 'Reduced visibility'
              : 'Unavailable'}
          </p>
        </article>

        {/* 5. UV Index */}
        <article className="weather-card flex min-h-[168px] flex-col justify-between rounded-3xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
              UV Index
            </span>
            <Sun className="h-4 w-4 text-amber-500 shrink-0" aria-hidden="true" />
          </div>

          <div className="my-2">
            <p className="font-mono-tabular text-3xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {cur.uvIndex !== null ? cur.uvIndex.toFixed(1) : '--'}
              <span className="ml-1.5 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                {uvInfo.level}
              </span>
            </p>
            <div
              className="relative mt-2.5 h-1.5 w-full rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, #22c55e 0%, #eab308 35%, #f97316 65%, #ef4444 85%, #9333ea 100%)',
              }}
            >
              {cur.uvIndex !== null && (
                <span
                  className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-slate-900 shadow"
                  style={{ left: `${uvMarkerPct}%` }}
                />
              )}
            </div>
          </div>

          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {uvInfo.advice}
          </p>
        </article>

        {/* 6. Cloud Cover */}
        <article className="weather-card flex min-h-[168px] flex-col justify-between rounded-3xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
              Cloud Cover
            </span>
            <Cloud className="h-4 w-4 text-slate-500 dark:text-slate-300 shrink-0" aria-hidden="true" />
          </div>

          <div className="my-2">
            <p className="font-mono-tabular text-3xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {cur.cloudCover !== null ? Math.round(cur.cloudCover) : '--'}
              <span className="ml-0.5 text-sm font-normal" style={{ color: 'var(--text-muted)' }}>
                %
              </span>
            </p>
            <div
              className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: 'var(--border-card-inner)' }}
            >
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${Math.min(100, Math.max(0, cur.cloudCover ?? 0))}%`,
                  backgroundColor: 'var(--accent-primary)',
                }}
              />
            </div>
          </div>

          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {cur.cloudCover !== null
              ? cur.cloudCover < 20
                ? 'Mostly open sky'
                : cur.cloudCover < 65
                  ? 'Scattered cloud layers'
                  : 'Dense sky coverage'
              : 'Unavailable'}
          </p>
        </article>

        {/* 7. Precipitation */}
        <article className="weather-card flex min-h-[168px] flex-col justify-between rounded-3xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
              Precipitation
            </span>
            <CloudRain className="h-4 w-4 text-blue-500 shrink-0" aria-hidden="true" />
          </div>

          <div className="my-2">
            <p className="font-mono-tabular text-3xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {cur.precipitationProbability !== null ? Math.round(cur.precipitationProbability) : '--'}
              <span className="ml-0.5 text-sm font-normal" style={{ color: 'var(--text-muted)' }}>
                %
              </span>
            </p>
            <p className="mt-1 font-mono-tabular text-xs" style={{ color: 'var(--text-muted)' }}>
              Now: {cur.precipitation !== null ? `${cur.precipitation.toFixed(1)} mm` : '0.0 mm'}
            </p>
          </div>

          <p className="font-mono-tabular text-xs" style={{ color: 'var(--text-secondary)' }}>
            24h total:{' '}
            {todayDaily?.precipitationSum !== null && todayDaily?.precipitationSum !== undefined
              ? `${todayDaily.precipitationSum.toFixed(1)} mm`
              : '--'}
          </p>
        </article>

        {/* 8. Daylight & Solar Arc */}
        <article className="weather-card flex min-h-[168px] flex-col justify-between rounded-3xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
              Daylight Arc
            </span>
            <Sunrise className="h-4 w-4 text-amber-500 shrink-0" aria-hidden="true" />
          </div>

          <div className="my-1 flex justify-center">
            <svg viewBox="0 0 160 80" className="h-16 w-full max-w-[160px]" role="img" aria-label="Solar progress from sunrise to sunset">
              <line
                x1="12"
                y1="66"
                x2="148"
                y2="66"
                stroke="currentColor"
                strokeOpacity="0.22"
                strokeDasharray="3 3"
              />
              <path
                d="M 22 66 A 58 58 0 0 1 138 66"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.2"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <path
                d="M 22 66 A 58 58 0 0 1 138 66"
                fill="none"
                stroke="#F59E0B"
                strokeWidth="3"
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray={`${Math.round(daylight.progress * 100)} 100`}
              />
              <circle
                cx={sunX}
                cy={sunY}
                r="5.5"
                fill={daylight.isDaylight ? '#FBBF24' : '#94A3B8'}
                stroke="#FFFFFF"
                strokeWidth="1.8"
              />
              <text x="10" y="78" fontSize="9" fill="currentColor" opacity="0.72" className="font-mono-tabular">
                {formatIsoClockTime(cur.sunrise).replace(' AM', 'a').replace(' PM', 'p')}
              </text>
              <text
                x="150"
                y="78"
                textAnchor="end"
                fontSize="9"
                fill="currentColor"
                opacity="0.72"
                className="font-mono-tabular"
              >
                {formatIsoClockTime(cur.sunset).replace(' AM', 'a').replace(' PM', 'p')}
              </text>
            </svg>
          </div>

          <p className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
            {daylight.statusText}
          </p>
        </article>
      </div>
    </section>
  );
}
