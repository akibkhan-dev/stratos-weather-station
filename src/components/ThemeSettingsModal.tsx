import { Monitor, Moon, RotateCcw, Sun, X } from 'lucide-react';
import type {
  AppearanceMode,
  ResolvedThemeState,
  ThemeOverrides,
  TimePeriod,
  WeatherConditionKey,
} from '../types/weather';

interface ThemeSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  overrides: ThemeOverrides;
  onChangeOverrides: (next: ThemeOverrides) => void;
  themeState: ResolvedThemeState;
}

const APPEARANCE_OPTIONS: Array<{
  value: AppearanceMode;
  label: string;
  Icon: typeof Sun;
}> = [
  { value: 'auto', label: 'Auto (Weather)', Icon: Monitor },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
];

const TIME_OPTIONS: Array<{ value: 'auto' | TimePeriod; label: string }> = [
  { value: 'auto', label: 'Auto (Local Sun)' },
  { value: 'morning', label: 'Morning' },
  { value: 'afternoon', label: 'Afternoon' },
  { value: 'evening', label: 'Evening' },
  { value: 'night', label: 'Night' },
];

const WEATHER_OPTIONS: Array<{ value: 'auto' | WeatherConditionKey; label: string }> = [
  { value: 'auto', label: 'Auto (Live WMO)' },
  { value: 'clear', label: 'Clear / Sunny' },
  { value: 'partly-cloudy', label: 'Partly Cloudy' },
  { value: 'cloudy', label: 'Cloudy' },
  { value: 'overcast', label: 'Overcast' },
  { value: 'drizzle', label: 'Drizzle' },
  { value: 'rain', label: 'Rain' },
  { value: 'thunderstorm', label: 'Thunderstorm' },
  { value: 'snow', label: 'Snow' },
  { value: 'fog', label: 'Fog / Mist' },
];

export function ThemeSettingsModal({
  isOpen,
  onClose,
  overrides,
  onChangeOverrides,
  themeState,
}: ThemeSettingsModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="theme-engine-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="weather-card-strong max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl p-5 shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-current opacity-20 sm:hidden" />

        <div className="mb-4 flex items-center justify-between gap-4">
          <div>
            <h2 id="theme-engine-title" className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
              Appearance & Dynamic Atmosphere
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              Live detected: {themeState.detectedPeriod} · {themeState.weatherLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
            aria-label="Close theme settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Light / Dark / Auto Surface Appearance */}
        <div className="mb-5">
          <label className="mb-2 block text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            Surface Appearance Mode
          </label>
          <div className="grid grid-cols-3 gap-2">
            {APPEARANCE_OPTIONS.map(({ value, label, Icon }) => {
              const active = overrides.appearanceMode === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => onChangeOverrides({ ...overrides, appearanceMode: value })}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent-primary)' : 'var(--surface-elevated)',
                    color: active ? 'var(--accent-text)' : 'var(--text-primary)',
                    borderColor: active ? 'var(--accent-primary)' : 'var(--border-card-inner)',
                  }}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs" style={{ color: 'var(--text-muted)' }}>
            Automatic mode follows real local daylight and weather conditions. Manual Light or Dark
            never alters live readings.
          </p>
        </div>

        {/* Time Period Selector */}
        <div className="mb-5">
          <label className="mb-2 block text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            Sky Time Period
          </label>
          <div className="flex flex-wrap gap-2">
            {TIME_OPTIONS.map((opt) => {
              const active = overrides.timePeriod === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeOverrides({ ...overrides, timePeriod: opt.value })}
                  className="min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent-primary)' : 'var(--surface-elevated)',
                    color: active ? 'var(--accent-text)' : 'var(--text-primary)',
                    borderColor: active ? 'var(--accent-primary)' : 'var(--border-card-inner)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Weather Condition Selector */}
        <div className="mb-5">
          <label className="mb-2 block text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            Weather Atmosphere Layer
          </label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {WEATHER_OPTIONS.map((opt) => {
              const active = overrides.weatherCondition === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeOverrides({ ...overrides, weatherCondition: opt.value })}
                  className="min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-medium text-left cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent-primary)' : 'var(--surface-elevated)',
                    color: active ? 'var(--accent-text)' : 'var(--text-primary)',
                    borderColor: active ? 'var(--accent-primary)' : 'var(--border-card-inner)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Accessibility Toggles */}
        <div
          className="mb-5 space-y-3 border-t pt-4"
          style={{ borderColor: 'var(--border-card-inner)' }}
        >
          <label className="flex min-h-[40px] cursor-pointer items-center justify-between gap-3">
            <div>
              <span className="block text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                High Contrast Surfaces
              </span>
              <span className="block text-xs" style={{ color: 'var(--text-muted)' }}>
                Increases card opacity and border definition for maximum legibility
              </span>
            </div>
            <input
              type="checkbox"
              checked={overrides.highContrast}
              onChange={(e) => onChangeOverrides({ ...overrides, highContrast: e.target.checked })}
              className="h-5 w-5 accent-sky-600"
            />
          </label>

          <label className="flex min-h-[40px] cursor-pointer items-center justify-between gap-3">
            <div>
              <span className="block text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                Reduce Atmospheric Motion
              </span>
              <span className="block text-xs" style={{ color: 'var(--text-muted)' }}>
                Pauses rain, snow, cloud drift, and star animations
              </span>
            </div>
            <input
              type="checkbox"
              checked={overrides.reducedMotion}
              onChange={(e) => onChangeOverrides({ ...overrides, reducedMotion: e.target.checked })}
              className="h-5 w-5 accent-sky-600"
            />
          </label>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() =>
              onChangeOverrides({
                appearanceMode: 'auto',
                timePeriod: 'auto',
                weatherCondition: 'auto',
                highContrast: false,
                reducedMotion: false,
              })
            }
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium cursor-pointer"
            style={{
              borderColor: 'var(--border-strong)',
              color: 'var(--text-secondary)',
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset to Live Auto</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-xl px-5 py-2 text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-text)',
            }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
