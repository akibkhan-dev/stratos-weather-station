import { CheckCircle2, ClipboardList, RotateCcw, Send, Wand2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  fetchReportsFromBackend,
  mapConditionKeyToStationLabel,
  STATION_CONDITION_OPTIONS,
  submitReportToBackend,
} from '../lib/weatherEngine';
import type {
  ResolvedThemeState,
  WeatherBundle,
  WeatherStationReport,
} from '../types/weather';

interface StationReportsSectionProps {
  weather: WeatherBundle | null;
  themeState: ResolvedThemeState;
}

interface ReportFormState {
  stationName: string;
  observerName: string;
  city: string;
  observationDate: string;
  temperature: string;
  humidity: string;
  windSpeed: string;
  pressure: string;
  condition: string;
  notes: string;
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createInitialForm(): ReportFormState {
  return {
    stationName: '',
    observerName: '',
    city: '',
    observationDate: getTodayDateString(),
    temperature: '',
    humidity: '',
    windSpeed: '',
    pressure: '',
    condition: 'Clear / Sunny',
    notes: '',
  };
}

export function StationReportsSection({
  weather,
  themeState,
}: StationReportsSectionProps) {
  const [form, setForm] = useState<ReportFormState>(createInitialForm);
  const [reports, setReports] = useState<WeatherStationReport[]>([]);
  const [loadingReports, setLoadingReports] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoadingReports(true);
    setLoadError(null);
    try {
      const list = await fetchReportsFromBackend();
      setReports(list);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load saved station reports.');
    } finally {
      setLoadingReports(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const handlePrefillFromLive = () => {
    if (!weather) return;
    const localDate = weather.current.time ? weather.current.time.slice(0, 10) : getTodayDateString();
    setForm((prev) => ({
      ...prev,
      stationName: prev.stationName || `${weather.location.name} Station`,
      city: `${weather.location.name}, ${weather.location.country}`,
      observationDate: localDate,
      temperature:
        weather.current.temperature !== null ? weather.current.temperature.toFixed(1) : '',
      humidity:
        weather.current.humidity !== null ? String(Math.round(weather.current.humidity)) : '',
      windSpeed:
        weather.current.windSpeed !== null ? weather.current.windSpeed.toFixed(1) : '',
      pressure:
        weather.current.surfacePressure !== null
          ? weather.current.surfacePressure.toFixed(1)
          : '',
      condition: mapConditionKeyToStationLabel(themeState.detectedWeatherKey),
    }));
    setFieldErrors({});
    setSubmitError(null);
    setSuccessMsg(null);
  };

  const handleResetForm = () => {
    setForm(createInitialForm());
    setFieldErrors({});
    setSubmitError(null);
    setSuccessMsg(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    setFieldErrors({});
    setSuccessMsg(null);

    try {
      const result = await submitReportToBackend({
        stationName: form.stationName,
        observerName: form.observerName,
        city: form.city,
        observationDate: form.observationDate,
        temperature: form.temperature,
        humidity: form.humidity,
        windSpeed: form.windSpeed,
        pressure: form.pressure,
        condition: form.condition,
        notes: form.notes,
      });

      if (result.error) {
        setSubmitError(result.error);
        setFieldErrors(result.fieldErrors || {});
        return;
      }

      if (result.report) {
        setReports((prev) => [result.report!, ...prev]);
        setSuccessMsg(
          `Report ${result.report.id} validated and saved persistently by the Express backend.`
        );
        setForm(createInitialForm());
      }
    } catch {
      setSubmitError('Unable to reach the Express backend to submit this report.');
    } finally {
      setSubmitting(false);
    }
  };

  const updateField = (key: keyof ReportFormState, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  return (
    <section aria-label="Weather Station Observation Reports" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div className="hero-sky-text">
          <h2 className="text-base font-semibold tracking-tight sm:text-lg">
            Weather Station Reports
          </h2>
          <p className="text-xs opacity-85">
            Server-validated field observations persisted via Express (POST /api/reports)
          </p>
        </div>

        {weather && (
          <button
            type="button"
            onClick={handlePrefillFromLive}
            className="hero-sky-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer"
          >
            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Fill From Live Readings</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Submission Form */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="weather-card space-y-4 rounded-3xl p-5 sm:p-6 lg:col-span-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Log Station Observation
            </h3>
            <button
              type="button"
              onClick={handleResetForm}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium cursor-pointer transition-opacity hover:opacity-80"
              style={{ color: 'var(--text-muted)' }}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>

          {submitError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-500/12 p-3 text-xs leading-relaxed text-rose-700 dark:text-rose-200"
            >
              {submitError}
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/12 p-3 text-xs leading-relaxed text-emerald-800 dark:text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="ws-station" className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Station Name *
              </label>
              <input
                id="ws-station"
                type="text"
                required
                value={form.stationName}
                onChange={(e) => updateField('stationName', e.target.value)}
                placeholder="Alpine Ridge Station"
                className="w-full min-h-[42px] rounded-xl border px-3 text-sm outline-none transition-colors focus:ring-2 focus:ring-sky-500/40"
                style={{
                  backgroundColor: 'var(--surface-input)',
                  borderColor: fieldErrors.stationName ? '#f43f5e' : 'var(--border-card-inner)',
                  color: 'var(--text-primary)',
                }}
              />
              {fieldErrors.stationName && (
                <p className="mt-1 text-xs text-rose-500">{fieldErrors.stationName}</p>
              )}
            </div>

            <div>
              <label htmlFor="ws-city" className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                City *
              </label>
              <input
                id="ws-city"
                type="text"
                required
                value={form.city}
                onChange={(e) => updateField('city', e.target.value)}
                placeholder="Zurich, Switzerland"
                className="w-full min-h-[42px] rounded-xl border px-3 text-sm outline-none transition-colors focus:ring-2 focus:ring-sky-500/40"
                style={{
                  backgroundColor: 'var(--surface-input)',
                  borderColor: fieldErrors.city ? '#f43f5e' : 'var(--border-card-inner)',
                  color: 'var(--text-primary)',
                }}
              />
              {fieldErrors.city && (
                <p className="mt-1 text-xs text-rose-500">{fieldErrors.city}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="ws-date" className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Observation Date *
              </label>
              <input
                id="ws-date"
                type="date"
                required
                value={form.observationDate}
                onChange={(e) => updateField('observationDate', e.target.value)}
                className="font-mono-tabular w-full min-h-[42px] rounded-xl border px-3 text-sm outline-none transition-colors focus:ring-2 focus:ring-sky-500/40"
                style={{
                  backgroundColor: 'var(--surface-input)',
                  borderColor: fieldErrors.observationDate ? '#f43f5e' : 'var(--border-card-inner)',
                  color: 'var(--text-primary)',
                }}
              />
              {fieldErrors.observationDate && (
                <p className="mt-1 text-xs text-rose-500">{fieldErrors.observationDate}</p>
              )}
            </div>

            <div>
              <label htmlFor="ws-condition" className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Weather Condition *
              </label>
              <select
                id="ws-condition"
                value={form.condition}
                onChange={(e) => updateField('condition', e.target.value)}
                className="w-full min-h-[42px] rounded-xl border px-3 text-sm outline-none transition-colors focus:ring-2 focus:ring-sky-500/40"
                style={{
                  backgroundColor: 'var(--surface-input)',
                  borderColor: fieldErrors.condition ? '#f43f5e' : 'var(--border-card-inner)',
                  color: 'var(--text-primary)',
                }}
              >
                {STATION_CONDITION_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              {fieldErrors.condition && (
                <p className="mt-1 text-xs text-rose-500">{fieldErrors.condition}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="ws-temp" className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Temperature (°C) *
              </label>
              <input
                id="ws-temp"
                type="number"
                step="0.1"
                required
                value={form.temperature}
                onChange={(e) => updateField('temperature', e.target.value)}
                placeholder="18.5"
                className="font-mono-tabular w-full min-h-[42px] rounded-xl border px-3 text-sm outline-none focus:ring-2 focus:ring-sky-500/40"
                style={{
                  backgroundColor: 'var(--surface-input)',
                  borderColor: fieldErrors.temperature ? '#f43f5e' : 'var(--border-card-inner)',
                  color: 'var(--text-primary)',
                }}
              />
              {fieldErrors.temperature && (
                <p className="mt-1 text-xs text-rose-500">{fieldErrors.temperature}</p>
              )}
            </div>

            <div>
              <label htmlFor="ws-humidity" className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Humidity (%) *
              </label>
              <input
                id="ws-humidity"
                type="number"
                step="1"
                required
                value={form.humidity}
                onChange={(e) => updateField('humidity', e.target.value)}
                placeholder="62"
                className="font-mono-tabular w-full min-h-[42px] rounded-xl border px-3 text-sm outline-none focus:ring-2 focus:ring-sky-500/40"
                style={{
                  backgroundColor: 'var(--surface-input)',
                  borderColor: fieldErrors.humidity ? '#f43f5e' : 'var(--border-card-inner)',
                  color: 'var(--text-primary)',
                }}
              />
              {fieldErrors.humidity && (
                <p className="mt-1 text-xs text-rose-500">{fieldErrors.humidity}</p>
              )}
            </div>

            <div>
              <label htmlFor="ws-wind" className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Wind Speed (km/h) *
              </label>
              <input
                id="ws-wind"
                type="number"
                step="0.1"
                required
                value={form.windSpeed}
                onChange={(e) => updateField('windSpeed', e.target.value)}
                placeholder="14.2"
                className="font-mono-tabular w-full min-h-[42px] rounded-xl border px-3 text-sm outline-none focus:ring-2 focus:ring-sky-500/40"
                style={{
                  backgroundColor: 'var(--surface-input)',
                  borderColor: fieldErrors.windSpeed ? '#f43f5e' : 'var(--border-card-inner)',
                  color: 'var(--text-primary)',
                }}
              />
              {fieldErrors.windSpeed && (
                <p className="mt-1 text-xs text-rose-500">{fieldErrors.windSpeed}</p>
              )}
            </div>

            <div>
              <label htmlFor="ws-pressure" className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Pressure (hPa) *
              </label>
              <input
                id="ws-pressure"
                type="number"
                step="0.1"
                required
                value={form.pressure}
                onChange={(e) => updateField('pressure', e.target.value)}
                placeholder="1014.5"
                className="font-mono-tabular w-full min-h-[42px] rounded-xl border px-3 text-sm outline-none focus:ring-2 focus:ring-sky-500/40"
                style={{
                  backgroundColor: 'var(--surface-input)',
                  borderColor: fieldErrors.pressure ? '#f43f5e' : 'var(--border-card-inner)',
                  color: 'var(--text-primary)',
                }}
              />
              {fieldErrors.pressure && (
                <p className="mt-1 text-xs text-rose-500">{fieldErrors.pressure}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="ws-observer" className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Observer Name (Optional)
              </label>
              <input
                id="ws-observer"
                type="text"
                value={form.observerName}
                onChange={(e) => updateField('observerName', e.target.value)}
                placeholder="Station Operator"
                className="w-full min-h-[42px] rounded-xl border px-3 text-sm outline-none focus:ring-2 focus:ring-sky-500/40"
                style={{
                  backgroundColor: 'var(--surface-input)',
                  borderColor: fieldErrors.observerName ? '#f43f5e' : 'var(--border-card-inner)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div>
              <label htmlFor="ws-notes" className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Field Notes (Optional)
              </label>
              <input
                id="ws-notes"
                type="text"
                value={form.notes}
                onChange={(e) => updateField('notes', e.target.value)}
                placeholder="Clear visibility, light breeze"
                className="w-full min-h-[42px] rounded-xl border px-3 text-sm outline-none focus:ring-2 focus:ring-sky-500/40"
                style={{
                  backgroundColor: 'var(--surface-input)',
                  borderColor: fieldErrors.notes ? '#f43f5e' : 'var(--border-card-inner)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-60"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-text)',
            }}
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Validating & Saving…' : 'Submit Station Report'}</span>
          </button>
        </form>

        {/* Persistently Saved Reports Table */}
        <div className="weather-card flex flex-col rounded-3xl p-5 sm:p-6 lg:col-span-7">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Saved Station Reports ({reports.length})
              </h3>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Stored persistently across server restarts · GET /api/reports
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadReports()}
              className="text-xs font-medium underline cursor-pointer"
              style={{ color: 'var(--accent-primary)' }}
            >
              Reload
            </button>
          </div>

          {loadingReports ? (
            <div className="space-y-3 py-6">
              <div className="h-11 animate-pulse rounded-xl bg-current opacity-10" />
              <div className="h-11 animate-pulse rounded-xl bg-current opacity-10" />
            </div>
          ) : loadError ? (
            <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-200">
              {loadError}
            </div>
          ) : reports.length === 0 ? (
            <div
              className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-12 text-center"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              <ClipboardList className="mb-3 h-8 w-8 opacity-45" style={{ color: 'var(--text-muted)' }} />
              <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                No weather station reports recorded yet
              </p>
              <p className="mt-1 max-w-sm text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Fill out the form (or pre-fill from live readings) to validate and save an observation
                on the Express server.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[580px] border-collapse text-left text-xs">
                <thead>
                  <tr
                    className="border-b font-semibold"
                    style={{ borderColor: 'var(--border-card-inner)', color: 'var(--text-muted)' }}
                  >
                    <th className="py-2.5 pr-3">Station & City</th>
                    <th className="py-2.5 px-3">Date & Condition</th>
                    <th className="py-2.5 px-3 text-right">Temp</th>
                    <th className="py-2.5 px-3 text-right">Humidity</th>
                    <th className="py-2.5 px-3 text-right">Wind</th>
                    <th className="py-2.5 pl-3 text-right">Pressure</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-card-inner)' }}>
                  {reports.map((rep) => (
                    <tr key={rep.id}>
                      <td className="py-3 pr-3 align-top">
                        <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {rep.stationName}
                        </p>
                        <p style={{ color: 'var(--text-muted)' }}>
                          {rep.city} · {rep.observerName}
                        </p>
                        {rep.notes && (
                          <p className="mt-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                            {rep.notes}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 align-top">
                        <p className="font-medium" style={{ color: 'var(--text-primary)' }}>
                          {rep.condition}
                        </p>
                        <p className="font-mono-tabular text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {rep.observationDate} · {rep.id}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-right align-top font-mono-tabular font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {rep.temperature.toFixed(1)}°C
                      </td>
                      <td className="py-3 px-3 text-right align-top font-mono-tabular" style={{ color: 'var(--text-secondary)' }}>
                        {Math.round(rep.humidity)}%
                      </td>
                      <td className="py-3 px-3 text-right align-top font-mono-tabular" style={{ color: 'var(--text-secondary)' }}>
                        {rep.windSpeed.toFixed(1)} km/h
                      </td>
                      <td className="py-3 pl-3 text-right align-top font-mono-tabular" style={{ color: 'var(--text-secondary)' }}>
                        {rep.pressure.toFixed(1)} hPa
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
