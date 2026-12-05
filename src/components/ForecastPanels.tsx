import { ChevronLeft, ChevronRight, Droplets } from 'lucide-react';
import { useRef } from 'react';
import {
  classifyWeatherCondition,
  formatIsoClockTime,
  formatTemp,
} from '../lib/weatherEngine';
import type { TemperatureUnit, WeatherBundle } from '../types/weather';
import { WeatherIllustration } from './WeatherIllustration';

interface ForecastPanelsProps {
  weather: WeatherBundle;
  unit: TemperatureUnit;
}

function formatDayName(dateStr: string, index: number): { day: string; shortDate: string } {
  const parts = dateStr.split('-').map(Number);
  const utcDate = new Date(Date.UTC(parts[0], (parts[1] || 1) - 1, parts[2] || 1));
  const shortDate = utcDate.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  if (index === 0) return { day: 'Today', shortDate };
  if (index === 1) return { day: 'Tomorrow', shortDate };
  const day = utcDate.toLocaleDateString('en-US', {
    weekday: 'short',
    timeZone: 'UTC',
  });
  return { day, shortDate };
}

export function ForecastPanels({ weather, unit }: ForecastPanelsProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const scrollHourly = (direction: 'left' | 'right') => {
    if (!scrollerRef.current) return;
    scrollerRef.current.scrollBy({
      left: direction === 'left' ? -320 : 320,
      behavior: 'smooth',
    });
  };

  const validMins = weather.daily
    .map((d) => d.tempMin)
    .filter((v): v is number => typeof v === 'number');
  const validMaxs = weather.daily
    .map((d) => d.tempMax)
    .filter((v): v is number => typeof v === 'number');
  const weekMin = validMins.length ? Math.min(...validMins) : 0;
  const weekMax = validMaxs.length ? Math.max(...validMaxs) : 30;
  const weekSpan = Math.max(weekMax - weekMin, 1);

  const isThreeHourOwm = weather.provider?.forecastProduct === 'forecast-2.5';
  const dailyTitle =
    weather.daily.length > 0 && weather.daily.length !== 7
      ? `${weather.daily.length}-Day Forecast`
      : '7-Day Forecast';

  return (
    <section aria-label="Hourly and Multi-Day Weather Forecast" className="space-y-5">
      {/* 24-Hour Horizontal Scrolling Forecast */}
      <div className="weather-card rounded-3xl p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold tracking-tight sm:text-lg" style={{ color: 'var(--text-primary)' }}>
              {isThreeHourOwm ? '24-Hour (3-Hour Interval) Forecast' : 'Hourly Forecast'}
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Next 24 hours in {weather.location.name} local time
            </p>
          </div>
          <div className="hidden sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollHourly('left')}
              className="flex h-9 w-9 items-center justify-center rounded-xl border cursor-pointer transition-opacity hover:opacity-80"
              style={{
                borderColor: 'var(--border-card-inner)',
                backgroundColor: 'var(--surface-elevated)',
                color: 'var(--text-primary)',
              }}
              aria-label="Scroll hourly forecast left"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollHourly('right')}
              className="flex h-9 w-9 items-center justify-center rounded-xl border cursor-pointer transition-opacity hover:opacity-80"
              style={{
                borderColor: 'var(--border-card-inner)',
                backgroundColor: 'var(--surface-elevated)',
                color: 'var(--text-primary)',
              }}
              aria-label="Scroll hourly forecast right"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {weather.hourly.length === 0 ? (
          <p className="py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            Hourly forecast data is temporarily unavailable.
          </p>
        ) : (
          <div ref={scrollerRef} className="hourly-scroll flex gap-3 overflow-x-auto pb-2">
            {weather.hourly.map((hour, idx) => {
              const cond = classifyWeatherCondition(hour.weatherCode, 50);
              const isNow = idx === 0;
              const timeText = isNow ? 'Now' : formatIsoClockTime(hour.time);
              return (
                <div
                  key={hour.time}
                  className="flex min-w-[94px] flex-col items-center justify-between rounded-2xl border px-3 py-4 text-center shrink-0 transition-transform"
                  style={{
                    backgroundColor: isNow ? 'var(--accent-soft)' : 'var(--surface-elevated)',
                    borderColor: isNow ? 'var(--accent-primary)' : 'var(--border-card-inner)',
                  }}
                >
                  <span
                    className="font-mono-tabular text-xs font-semibold whitespace-nowrap"
                    style={{ color: isNow ? 'var(--accent-primary)' : 'var(--text-secondary)' }}
                  >
                    {timeText}
                  </span>

                  <div className="my-2.5">
                    <WeatherIllustration
                      condition={cond.key}
                      isNight={hour.isDay === 0}
                      size="sm"
                    />
                  </div>

                  <span
                    className="font-mono-tabular text-lg font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {formatTemp(hour.temperature, unit, false)}
                  </span>

                  <span
                    className="mt-1.5 inline-flex items-center gap-0.5 font-mono-tabular text-[11px] font-medium"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Droplets className="h-3 w-3 text-sky-500" aria-hidden="true" />
                    {hour.precipitationProbability !== null
                      ? `${Math.round(hour.precipitationProbability)}%`
                      : '0%'}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Multi-Day Weekly Outlook */}
      <div className="weather-card rounded-3xl p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight sm:text-lg" style={{ color: 'var(--text-primary)' }}>
              {dailyTitle}
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Daily high/low temperature spectrum and rain probability
            </p>
          </div>
          {weather.daily.length > 0 && (
            <span className="font-mono-tabular text-xs" style={{ color: 'var(--text-muted)' }}>
              Outlook envelope: {formatTemp(weekMin, unit, false)} to {formatTemp(weekMax, unit, false)}
            </span>
          )}
        </div>

        {weather.daily.length === 0 ? (
          <p className="py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            Daily forecast data is temporarily unavailable.
          </p>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border-card-inner)' }}>
            {weather.daily.map((day, idx) => {
              const { day: dayLabel, shortDate } = formatDayName(day.date, idx);
              const cond = classifyWeatherCondition(day.weatherCode, 50);
              const lowPct =
                typeof day.tempMin === 'number' ? ((day.tempMin - weekMin) / weekSpan) * 100 : 0;
              const highPct =
                typeof day.tempMax === 'number' ? ((day.tempMax - weekMin) / weekSpan) * 100 : 100;
              const barWidth = Math.max(highPct - lowPct, 7);

              return (
                <div
                  key={day.date}
                  className="grid grid-cols-12 items-center gap-2 py-3.5 text-sm"
                >
                  {/* Day & Date */}
                  <div className="col-span-4 sm:col-span-3">
                    <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {dayLabel}
                    </p>
                    <p className="font-mono-tabular text-xs" style={{ color: 'var(--text-muted)' }}>
                      {shortDate}
                    </p>
                  </div>

                  {/* Weather Icon, Condition & Rain Probability */}
                  <div className="col-span-4 flex items-center gap-2.5 sm:col-span-4">
                    <WeatherIllustration condition={cond.key} isNight={false} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium sm:text-sm" style={{ color: 'var(--text-primary)' }}>
                        {cond.label}
                      </p>
                      <p className="inline-flex items-center gap-1 font-mono-tabular text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        <Droplets className="h-3 w-3 text-sky-500" aria-hidden="true" />
                        {day.precipitationProbabilityMax !== null
                          ? `${Math.round(day.precipitationProbabilityMax)}%`
                          : '0%'}
                      </p>
                    </div>
                  </div>

                  {/* Min - Thermal Range Bar - Max */}
                  <div className="col-span-4 flex items-center justify-end gap-3 sm:col-span-5">
                    <span
                      className="w-9 text-right font-mono-tabular text-xs sm:text-sm"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {formatTemp(day.tempMin, unit, false)}
                    </span>

                    <div
                      className="relative hidden h-2 flex-1 overflow-hidden rounded-full sm:block"
                      style={{ backgroundColor: 'var(--border-card-inner)' }}
                    >
                      <div
                        className="absolute top-0 bottom-0 rounded-full"
                        style={{
                          left: `${lowPct}%`,
                          width: `${barWidth}%`,
                          background: 'linear-gradient(90deg, #38bdf8 0%, #fbbf24 62%, #f97316 100%)',
                        }}
                      />
                    </div>

                    <span
                      className="w-9 text-right font-mono-tabular text-xs font-semibold sm:text-sm"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {formatTemp(day.tempMax, unit, false)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
