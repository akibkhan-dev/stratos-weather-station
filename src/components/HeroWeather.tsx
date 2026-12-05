import {
  AlertTriangle,
  Compass,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sunrise,
  Sunset,
  WifiOff,
} from 'lucide-react';
import {
  formatIsoClockTime,
  formatLocalDateTime,
  formatTemp,
} from '../lib/weatherEngine';
import type {
  LocationSource,
  PermissionStatus,
  ResolvedThemeState,
  TemperatureUnit,
  WeatherBundle,
} from '../types/weather';
import { WeatherIllustration } from './WeatherIllustration';

interface HeroWeatherProps {
  weather: WeatherBundle;
  themeState: ResolvedThemeState;
  unit: TemperatureUnit;
  locationSource: LocationSource;
  permissionStatus: PermissionStatus;
  locationNotice: string | null;
  isOffline: boolean;
  isRefreshing: boolean;
  isDetectingLocation: boolean;
  nowMs: number;
  onUseCurrentLocation: () => void;
  onRefresh: () => void;
  onToggleUnit: (unit: TemperatureUnit) => void;
  onOpenSearch: () => void;
  onOpenTheme: () => void;
}

export function HeroWeather({
  weather,
  themeState,
  unit,
  locationSource,
  permissionStatus,
  locationNotice,
  isOffline,
  isRefreshing,
  isDetectingLocation,
  nowMs,
  onUseCurrentLocation,
  onRefresh,
  onToggleUnit,
  onOpenSearch,
  onOpenTheme,
}: HeroWeatherProps) {
  const { dateLabel, timeLabel } = formatLocalDateTime(weather.utcOffsetSeconds, nowMs);
  const lastUpdatedStr = new Date(weather.fetchedAt).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });

  // Truthful location status — never claim GPS allowed proves detected location
  const locationOriginLabel =
    locationSource === 'gps'
      ? 'Current GPS Location'
      : locationSource === 'manual'
        ? 'Manually Selected City'
        : permissionStatus === 'denied'
          ? 'Fallback City · Location Permission Denied'
          : 'Fallback City · GPS Unavailable';

  return (
    <section aria-label="Current Weather" className="space-y-5 pt-2 sm:pt-4">
      {/* Offline banner when network drops */}
      {isOffline && (
        <div
          role="status"
          className="weather-card-strong flex items-center gap-3 rounded-2xl px-4 py-3 text-xs sm:text-sm"
          style={{ color: 'var(--text-primary)' }}
        >
          <WifiOff className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
          <span>
            You appear to be offline. Showing the last fetched weather from {lastUpdatedStr} until
            connectivity returns.
          </span>
        </div>
      )}

      {/* Friendly permission / GPS notice */}
      {locationNotice && (
        <div
          className="weather-card flex flex-col justify-between gap-3 rounded-2xl px-4 py-3.5 sm:flex-row sm:items-center"
          role="status"
        >
          <p className="text-xs leading-relaxed sm:text-sm" style={{ color: 'var(--text-primary)' }}>
            {locationNotice}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenSearch}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-text)',
              }}
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Search City</span>
            </button>
            {permissionStatus !== 'unsupported' && (
              <button
                type="button"
                onClick={onUseCurrentLocation}
                disabled={isDetectingLocation}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-60"
                style={{
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry GPS</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* OPEN-SKY IMMERSIVE HERO AREA (No heavy white rectangle trapping the atmosphere) */}
      <div className="px-1 py-2 sm:py-4">
        {/* Top Row: Location Identity + Sleek Frosted Quick Actions */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="hero-sky-text space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium opacity-90">
              {locationSource === 'gps' ? (
                <Navigation className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true" />
              ) : (
                <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{locationOriginLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{themeState.greeting}</span>
            </div>

            <h1
              className="text-3xl font-bold tracking-tight sm:text-4xl lg:text-[2.8rem] leading-tight"
              style={{ textWrap: 'balance' }}
            >
              {weather.location.name}
              <span className="font-normal opacity-85">
                , {[weather.location.admin1, weather.location.country].filter(Boolean).join(', ')}
              </span>
            </h1>

            <p className="font-mono-tabular text-xs sm:text-sm opacity-85">
              {dateLabel} · {timeLabel} {weather.timezoneAbbreviation} · Updated {lastUpdatedStr}
            </p>
          </div>

          {/* Compact Frosted Sky Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onUseCurrentLocation}
              disabled={isDetectingLocation}
              className="hero-sky-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer disabled:opacity-60"
              title="Use browser GPS to detect current location"
            >
              <Compass
                className={`h-3.5 w-3.5 ${isDetectingLocation ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isDetectingLocation ? 'Locating…' : 'Current Location'}</span>
            </button>

            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="hero-sky-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer disabled:opacity-60"
              title="Fetch fresh live weather from Open-Meteo"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>

            {/* Celsius / Fahrenheit Switcher */}
            <div
              className="hero-sky-btn inline-flex items-center rounded-xl p-0.5"
              role="group"
              aria-label="Temperature unit"
            >
              {(['C', 'F'] as const).map((u) => {
                const selected = unit === u;
                return (
                  <button
                    key={u}
                    type="button"
                    onClick={() => onToggleUnit(u)}
                    className="min-h-[34px] min-w-[36px] rounded-[10px] px-2 text-xs font-semibold font-mono-tabular cursor-pointer transition-colors"
                    style={{
                      backgroundColor: selected ? 'rgba(255, 255, 255, 0.92)' : 'transparent',
                      color: selected ? '#0b1629' : '#ffffff',
                    }}
                  >
                    °{u}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onOpenTheme}
              className="hero-sky-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer"
              title="Light/Dark mode and atmospheric theme settings"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Theme</span>
            </button>
          </div>
        </div>

        {/* Main Hero Visual Stage: Giant Temperature + Prominent Balanced Weather Illustration */}
        <div className="mt-6 flex flex-col items-start justify-between gap-6 sm:mt-8 md:flex-row md:items-center">
          <div className="hero-sky-text space-y-3">
            <div className="flex items-end gap-5">
              <div
                className="font-mono-tabular font-semibold leading-none tracking-tighter"
                style={{ fontSize: 'clamp(4.75rem, 11vw, 7.25rem)' }}
              >
                {formatTemp(weather.current.temperature, unit, false)}
                <span className="ml-1 text-3xl font-normal align-top opacity-80 sm:text-4xl">
                  {unit}
                </span>
              </div>

              {/* Mobile-aligned illustration directly beside temp */}
              <div className="md:hidden pb-1">
                <WeatherIllustration
                  condition={themeState.weatherKey}
                  isNight={themeState.timePeriod === 'night'}
                  timePeriod={themeState.timePeriod}
                  size="hero"
                  className="!w-28 !h-28 sm:!w-36 sm:!h-36"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-2xl font-semibold sm:text-3xl">{themeState.weatherLabel}</p>
              <p className="max-w-lg text-sm leading-relaxed opacity-90 sm:text-base">
                {themeState.weatherSummary}
              </p>
            </div>

            {/* Clean inline key metrics (Feels like · High/Low · Sunrise · Sunset) */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-sm font-medium">
              <span className="font-mono-tabular">
                Feels like <strong>{formatTemp(weather.current.apparentTemperature, unit)}</strong>
              </span>
              <span aria-hidden="true" className="opacity-55">
                ·
              </span>
              <span className="font-mono-tabular">
                H: <strong>{formatTemp(weather.current.todayHigh, unit, false)}</strong>{' '}
                <span className="ml-1.5 opacity-85">
                  L: {formatTemp(weather.current.todayLow, unit, false)}
                </span>
              </span>
              <span aria-hidden="true" className="hidden sm:inline opacity-55">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono-tabular text-xs sm:text-sm opacity-90">
                <Sunrise className="h-4 w-4" aria-hidden="true" />
                {formatIsoClockTime(weather.current.sunrise)}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono-tabular text-xs sm:text-sm opacity-90">
                <Sunset className="h-4 w-4" aria-hidden="true" />
                {formatIsoClockTime(weather.current.sunset)}
              </span>
            </div>
          </div>

          {/* Desktop Prominent Balanced Illustration + Live Atmosphere Caption */}
          <div className="hidden md:flex flex-col items-center pr-2 lg:pr-6">
            <WeatherIllustration
              condition={themeState.weatherKey}
              isNight={themeState.timePeriod === 'night'}
              timePeriod={themeState.timePeriod}
              size="hero"
            />
            <p className="hero-sky-text mt-1 text-xs font-medium opacity-85">
              {themeState.atmosphereLabel}
              {themeState.isManualOverride ? ' · Manual theme active' : ' · Live atmosphere'}
            </p>
          </div>
        </div>
      </div>

      {/* Live Meteorological Alerts (Only rendered when real Open-Meteo thresholds trigger) */}
      {weather.alerts.length > 0 && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {weather.alerts.map((alert) => (
            <div
              key={alert.id}
              className="weather-card-strong flex items-start gap-3.5 rounded-2xl p-4"
              role="alert"
            >
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-500"
                aria-hidden="true"
              />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {alert.title}
                  </h2>
                  <span className="font-mono-tabular text-xs" style={{ color: 'var(--text-muted)' }}>
                    · {alert.metric} · {alert.severity}
                  </span>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {alert.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
