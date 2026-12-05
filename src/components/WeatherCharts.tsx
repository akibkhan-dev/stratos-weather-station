import Chart from 'chart.js/auto';
import { useEffect, useRef, useState } from 'react';
import type { ResolvedThemeState, TemperatureUnit, WeatherBundle } from '../types/weather';

interface WeatherChartsProps {
  weather: WeatherBundle;
  unit: TemperatureUnit;
  themeState: ResolvedThemeState;
  highContrast: boolean;
}

type ChartKind = 'temperature' | 'humidity' | 'wind' | 'precipitation';

function readCssToken(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function buildHourLabels(hourly: WeatherBundle['hourly']): string[] {
  return hourly.map((pt, index) => {
    if (index === 0) return 'Now';
    const timePart = pt.time.split('T')[1] || '';
    return timePart.slice(0, 5) || `${index}h`;
  });
}

function ChartCanvas({
  kind,
  weather,
  unit,
  themeKey,
}: {
  kind: ChartKind;
  weather: WeatherBundle;
  unit: TemperatureUnit;
  themeKey: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);

  const hourly = weather.hourly.slice(0, 24);
  const hasData = hourly.length > 0;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !hasData) return;

    const frameId = requestAnimationFrame(() => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }

      const tempLine = readCssToken('--chart-line-temp', '#ea580c');
      const tempFill = readCssToken('--chart-fill-temp', 'rgba(234, 88, 12, 0.18)');
      const feelsLine = readCssToken('--chart-line-feels', '#1d4ed8');
      const humidityLine = readCssToken('--chart-line-humidity', '#0284c7');
      const humidityFill = readCssToken('--chart-fill-humidity', 'rgba(2, 132, 199, 0.18)');
      const windLine = readCssToken('--chart-line-wind', '#0d9488');
      const windFill = readCssToken('--chart-fill-wind', 'rgba(13, 148, 136, 0.18)');
      const precipBar = readCssToken('--chart-bar-precip', 'rgba(37, 99, 235, 0.62)');
      const precipBorder = readCssToken('--chart-bar-precip-border', '#2563eb');
      const gridColor = readCssToken('--chart-grid', 'rgba(15, 23, 42, 0.08)');
      const tickColor = readCssToken('--chart-tick', '#475569');

      const labels = buildHourLabels(hourly);

      const convertTemp = (c: number | null) =>
        typeof c === 'number'
          ? Number((unit === 'F' ? (c * 9) / 5 + 32 : c).toFixed(1))
          : null;

      const convertWind = (kmh: number | null) =>
        typeof kmh === 'number'
          ? Number((unit === 'F' ? kmh * 0.621371 : kmh).toFixed(1))
          : null;

      const windSuffix = unit === 'F' ? ' mph' : ' km/h';

      const baseOptions = (suffix: string, yBounds: { min?: number; max?: number } = {}) => ({
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index' as const, intersect: false },
        plugins: {
          legend: {
            position: 'top' as const,
            align: 'end' as const,
            labels: {
              color: tickColor,
              usePointStyle: true,
              boxWidth: 8,
              font: { family: "'Plus Jakarta Sans', sans-serif", size: 11 },
            },
          },
          tooltip: {
            padding: 10,
            cornerRadius: 10,
            titleFont: { family: "'IBM Plex Mono', monospace", size: 11 },
            bodyFont: { family: "'IBM Plex Mono', monospace", size: 12 },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: tickColor,
              maxTicksLimit: 8,
              font: { family: "'IBM Plex Mono', monospace", size: 10 },
            },
          },
          y: {
            ...yBounds,
            grid: { color: gridColor },
            ticks: {
              color: tickColor,
              font: { family: "'IBM Plex Mono', monospace", size: 10 },
              callback: (v: string | number) => `${v}${suffix}`,
            },
          },
        },
      });

      if (kind === 'temperature') {
        chartRef.current = new Chart(canvas, {
          type: 'line',
          data: {
            labels,
            datasets: [
              {
                label: `Temperature (°${unit})`,
                data: hourly.map((p) => convertTemp(p.temperature)),
                borderColor: tempLine,
                backgroundColor: tempFill,
                fill: true,
                spanGaps: true,
                tension: 0.38,
                borderWidth: 2.5,
                pointRadius: 2.5,
                pointHoverRadius: 5,
              },
              {
                label: `Feels Like (°${unit})`,
                data: hourly.map((p) => convertTemp(p.apparentTemperature)),
                borderColor: feelsLine,
                borderDash: [5, 4],
                fill: false,
                spanGaps: true,
                tension: 0.38,
                borderWidth: 1.8,
                pointRadius: 0,
                pointHoverRadius: 4,
              },
            ],
          },
          options: baseOptions(`°${unit}`),
        });
      } else if (kind === 'humidity') {
        chartRef.current = new Chart(canvas, {
          type: 'line',
          data: {
            labels,
            datasets: [
              {
                label: 'Relative Humidity (%)',
                data: hourly.map((p) => p.humidity),
                borderColor: humidityLine,
                backgroundColor: humidityFill,
                fill: true,
                spanGaps: true,
                tension: 0.35,
                borderWidth: 2.4,
                pointRadius: 2.5,
                pointHoverRadius: 5,
              },
            ],
          },
          options: baseOptions('%', { min: 0, max: 100 }),
        });
      } else if (kind === 'wind') {
        chartRef.current = new Chart(canvas, {
          type: 'line',
          data: {
            labels,
            datasets: [
              {
                label: `Wind Speed (${windSuffix.trim()})`,
                data: hourly.map((p) => convertWind(p.windSpeed)),
                borderColor: windLine,
                backgroundColor: windFill,
                fill: true,
                spanGaps: true,
                tension: 0.35,
                borderWidth: 2.4,
                pointRadius: 2.5,
              },
              {
                label: `Wind Gusts (${windSuffix.trim()})`,
                data: hourly.map((p) => convertWind(p.windGusts)),
                borderColor: tempLine,
                borderDash: [4, 4],
                fill: false,
                spanGaps: true,
                tension: 0.35,
                borderWidth: 1.7,
                pointRadius: 0,
              },
            ],
          },
          options: baseOptions(windSuffix, { min: 0 }),
        });
      } else {
        chartRef.current = new Chart(canvas, {
          type: 'bar',
          data: {
            labels,
            datasets: [
              {
                label: 'Precipitation Probability (%)',
                data: hourly.map((p) => p.precipitationProbability),
                backgroundColor: precipBar,
                borderColor: precipBorder,
                borderWidth: 1.2,
                borderRadius: 6,
                barPercentage: 0.65,
              },
            ],
          },
          options: baseOptions('%', { min: 0, max: 100 }),
        });
      }
    });

    return () => {
      cancelAnimationFrame(frameId);
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [kind, weather, unit, themeKey, hasData, hourly]);

  if (!hasData) {
    return (
      <div className="flex h-60 items-center justify-center text-sm" style={{ color: 'var(--text-muted)' }}>
        Hourly chart data is currently unavailable.
      </div>
    );
  }

  return (
    <div className="relative h-60 w-full sm:h-64">
      <canvas ref={canvasRef} />
    </div>
  );
}

const CHART_CARDS: Array<{
  id: ChartKind;
  shortLabel: string;
  title: string;
  subtitle: (unit: TemperatureUnit) => string;
}> = [
  {
    id: 'temperature',
    shortLabel: 'Temp',
    title: 'Temperature Variation',
    subtitle: (unit) => `24-hour actual vs feels-like (°${unit})`,
  },
  {
    id: 'humidity',
    shortLabel: 'Humidity',
    title: 'Relative Humidity',
    subtitle: () => '24-hour atmospheric moisture (0–100%)',
  },
  {
    id: 'wind',
    shortLabel: 'Wind',
    title: 'Wind Speed & Gusts',
    subtitle: (unit) => `24-hour surface wind profile (${unit === 'F' ? 'mph' : 'km/h'})`,
  },
  {
    id: 'precipitation',
    shortLabel: 'Rain %',
    title: 'Precipitation Probability',
    subtitle: () => '24-hour hourly chance of precipitation (%)',
  },
];

export function WeatherCharts({
  weather,
  unit,
  themeState,
  highContrast,
}: WeatherChartsProps) {
  const [mobileTab, setMobileTab] = useState<ChartKind>('temperature');
  const themeKey = `${themeState.timePeriod}-${themeState.weatherKey}-${themeState.appearanceMode}-${highContrast}`;

  const activeMobileMeta = CHART_CARDS.find((c) => c.id === mobileTab) || CHART_CARDS[0];

  return (
    <section aria-label="Interactive Weather Charts" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div className="hero-sky-text">
          <h2 className="text-base font-semibold tracking-tight sm:text-lg">
            Weather Telemetry Charts
          </h2>
          <p className="text-xs opacity-85">
            Live 24-hour {weather.provider?.forecast && weather.provider.forecast !== 'Unavailable' ? weather.provider.forecast : 'forecast'} curves rendered with Chart.js
          </p>
        </div>

        {/* Mobile/Tablet 4-Chart Switcher */}
        <div
          className="weather-card inline-flex rounded-xl p-1 lg:hidden"
          role="tablist"
          aria-label="Select weather chart"
        >
          {CHART_CARDS.map((tab) => {
            const active = mobileTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMobileTab(tab.id)}
                className="min-h-[36px] rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: active ? 'var(--accent-primary)' : 'transparent',
                  color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                {tab.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mobile/Tablet Focused Chart Card */}
      <div className="weather-card rounded-3xl p-5 lg:hidden">
        <div className="mb-3">
          <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            {activeMobileMeta.title}
          </h3>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {activeMobileMeta.subtitle(unit)}
          </p>
        </div>
        <ChartCanvas kind={mobileTab} weather={weather} unit={unit} themeKey={themeKey} />
      </div>

      {/* Desktop Balanced 2x2 Chart Grid */}
      <div className="hidden gap-4 lg:grid lg:grid-cols-2">
        {CHART_CARDS.map((card) => (
          <div key={card.id} className="weather-card rounded-3xl p-6">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                {card.title}
              </h3>
              <span className="font-mono-tabular text-xs" style={{ color: 'var(--text-muted)' }}>
                {card.subtitle(unit)}
              </span>
            </div>
            <ChartCanvas kind={card.id} weather={weather} unit={unit} themeKey={themeKey} />
          </div>
        ))}
      </div>
    </section>
  );
}
