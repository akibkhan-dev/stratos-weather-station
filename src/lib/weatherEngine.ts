import type {
  AboutPayload,
  PermissionStatus,
  ResolvedLocation,
  ResolvedThemeState,
  SystemHealthPayload,
  TemperatureUnit,
  ThemeOverrides,
  TimePeriod,
  WeatherBundle,
  WeatherConditionKey,
  WeatherStationReport,
} from '../types/weather';

export const DEFAULT_FALLBACK_CITY: ResolvedLocation = {
  name: 'London',
  admin1: 'England',
  country: 'United Kingdom',
  countryCode: 'GB',
  latitude: 51.5072,
  longitude: -0.1276,
};

export const STATION_CONDITION_OPTIONS = [
  'Clear / Sunny',
  'Partly Cloudy',
  'Cloudy',
  'Overcast',
  'Drizzle',
  'Rain',
  'Thunderstorm',
  'Snow',
  'Fog / Mist',
] as const;

export function classifyWeatherCondition(
  weatherCode: number,
  cloudCover: number | null = 0
): { key: WeatherConditionKey; label: string; summary: string } {
  const code = Number(weatherCode);

  if (code === 0) {
    return {
      key: 'clear',
      label: 'Clear Sky',
      summary: 'Unobstructed sky with crisp atmospheric clarity.',
    };
  }
  if (code === 1) {
    return {
      key: 'partly-cloudy',
      label: 'Mainly Clear',
      summary: 'Mostly clear skies with light scattered clouds.',
    };
  }
  if (code === 2) {
    return {
      key: 'partly-cloudy',
      label: 'Partly Cloudy',
      summary: 'Balanced sky with drifting cumulus cloud cover.',
    };
  }
  if (code === 3) {
    if (typeof cloudCover === 'number' && cloudCover >= 85) {
      return {
        key: 'overcast',
        label: 'Overcast',
        summary: 'Dense unbroken cloud deck with diffused ambient light.',
      };
    }
    return {
      key: 'cloudy',
      label: 'Cloudy',
      summary: 'Layered clouds moving steadily across the sky.',
    };
  }
  if (code === 45 || code === 48) {
    return {
      key: 'fog',
      label: code === 48 ? 'Freezing Fog' : 'Fog & Mist',
      summary: 'Low-lying mist reducing horizontal visibility.',
    };
  }
  if ([51, 53, 55, 56, 57].includes(code)) {
    return {
      key: 'drizzle',
      label: code >= 56 ? 'Freezing Drizzle' : 'Drizzle',
      summary: 'Fine intermittent droplets under damp skies.',
    };
  }
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
    const heavy = [65, 82].includes(code);
    return {
      key: 'rain',
      label: heavy ? 'Heavy Rain' : [80, 81, 82].includes(code) ? 'Rain Showers' : 'Rain',
      summary: heavy
        ? 'Steady rainfall with dense storm cloud cover.'
        : 'Active rainfall moving across the area.',
    };
  }
  if ([71, 73, 75, 77, 85, 86].includes(code)) {
    return {
      key: 'snow',
      label: [75, 86].includes(code) ? 'Heavy Snow' : 'Snowfall',
      summary: 'Active snowfall with wintry precipitation.',
    };
  }
  if ([95, 96, 99].includes(code)) {
    return {
      key: 'thunderstorm',
      label: code === 99 ? 'Severe Thunderstorm' : 'Thunderstorm',
      summary: 'Convective storm cells with lightning potential.',
    };
  }

  return {
    key: 'cloudy',
    label: 'Cloudy',
    summary: 'Changing atmospheric cloud conditions.',
  };
}

export function extractMinutesOfDay(isoLocalString: string | null | undefined): number | null {
  if (!isoLocalString || typeof isoLocalString !== 'string') return null;
  const timePart = isoLocalString.split('T')[1];
  if (!timePart) return null;
  const [hoursStr, minsStr] = timePart.split(':');
  const h = Number(hoursStr);
  const m = Number(minsStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

export function getLocationClockMinutes(utcOffsetSeconds = 0, nowMs = Date.now()): number {
  const shifted = new Date(nowMs + utcOffsetSeconds * 1000);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

export function determineLocalDayPeriod(params: {
  utcOffsetSeconds: number;
  sunriseIso: string | null;
  sunsetIso: string | null;
  isDay: number;
  nowMs?: number;
}): TimePeriod {
  const localMins = getLocationClockMinutes(params.utcOffsetSeconds, params.nowMs ?? Date.now());
  const sunriseMins = extractMinutesOfDay(params.sunriseIso);
  const sunsetMins = extractMinutesOfDay(params.sunsetIso);

  if (sunriseMins !== null && sunsetMins !== null) {
    const dawnStart = sunriseMins - 30;
    const morningEnd = sunriseMins + 180;
    const eveningStart = sunsetMins - 90;
    const duskEnd = sunsetMins + 45;

    if (localMins >= dawnStart && localMins < morningEnd) return 'morning';
    if (localMins >= morningEnd && localMins < eveningStart) return 'afternoon';
    if (localMins >= eveningStart && localMins <= duskEnd) return 'evening';
    return 'night';
  }

  if (params.isDay === 0) return 'night';
  if (localMins >= 300 && localMins < 660) return 'morning';
  if (localMins >= 660 && localMins < 1020) return 'afternoon';
  if (localMins >= 1020 && localMins < 1200) return 'evening';
  return 'night';
}

export function getGreetingForPeriod(period: TimePeriod): string {
  switch (period) {
    case 'morning':
      return 'Good morning';
    case 'afternoon':
      return 'Good afternoon';
    case 'evening':
      return 'Good evening';
    case 'night':
    default:
      return 'Good night';
  }
}

export function getCombinedAtmosphereName(
  timePeriod: TimePeriod,
  weatherKey: WeatherConditionKey
): string {
  const periodLabel = timePeriod.charAt(0).toUpperCase() + timePeriod.slice(1);
  const weatherLabels: Record<WeatherConditionKey, string> = {
    clear: timePeriod === 'night' ? 'Clear' : 'Sunny',
    'partly-cloudy': 'Partly Cloudy',
    cloudy: 'Cloudy',
    overcast: 'Overcast',
    drizzle: 'Drizzly',
    rain: 'Rainy',
    thunderstorm: 'Stormy',
    snow: 'Snowy',
    fog: 'Misty',
  };
  return `${weatherLabels[weatherKey]} ${periodLabel}`;
}

export function resolveThemeState(
  weather: WeatherBundle | null,
  overrides: ThemeOverrides,
  nowMs = Date.now()
): ResolvedThemeState {
  const detectedPeriod: TimePeriod = weather
    ? determineLocalDayPeriod({
        utcOffsetSeconds: weather.utcOffsetSeconds,
        sunriseIso: weather.current.sunrise,
        sunsetIso: weather.current.sunset,
        isDay: weather.current.isDay,
        nowMs,
      })
    : 'afternoon';

  const detectedWeather = weather
    ? classifyWeatherCondition(weather.current.weatherCode, weather.current.cloudCover)
    : classifyWeatherCondition(0, 0);

  const timePeriod: TimePeriod =
    overrides.timePeriod !== 'auto' ? overrides.timePeriod : detectedPeriod;

  const weatherKey: WeatherConditionKey =
    overrides.weatherCondition !== 'auto' ? overrides.weatherCondition : detectedWeather.key;

  const autoDark =
    timePeriod === 'night' || timePeriod === 'evening' || weatherKey === 'thunderstorm';
  const appearanceMode = overrides.appearanceMode || 'auto';
  const isDarkSurface =
    appearanceMode === 'dark' ? true : appearanceMode === 'light' ? false : autoDark;

  return {
    timePeriod,
    detectedPeriod,
    weatherKey,
    detectedWeatherKey: detectedWeather.key,
    weatherLabel: detectedWeather.label,
    weatherSummary: detectedWeather.summary,
    greeting: getGreetingForPeriod(timePeriod),
    atmosphereLabel: getCombinedAtmosphereName(timePeriod, weatherKey),
    appearanceMode,
    isDarkSurface,
    isManualOverride:
      appearanceMode !== 'auto' ||
      overrides.timePeriod !== 'auto' ||
      overrides.weatherCondition !== 'auto',
  };
}

export function applyThemeToDocument(theme: ResolvedThemeState, overrides: ThemeOverrides): void {
  const root = document.documentElement;
  root.setAttribute('data-time', theme.timePeriod);
  root.setAttribute('data-weather', theme.weatherKey);
  root.setAttribute('data-appearance', theme.appearanceMode);
  root.setAttribute('data-high-contrast', overrides.highContrast ? 'true' : 'false');
  root.setAttribute('data-reduced-motion', overrides.reducedMotion ? 'true' : 'false');

  if (theme.isDarkSurface) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

/* ---------- GEOLOCATION & EXPRESS API CLIENTS ---------- */

export async function queryGeolocationPermission(): Promise<PermissionStatus> {
  if (!('geolocation' in navigator)) return 'unsupported';
  if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
    return 'prompt';
  }
  try {
    const status = await navigator.permissions.query({ name: 'geolocation' });
    if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
      return status.state;
    }
    return 'prompt';
  } catch {
    return 'prompt';
  }
}

export function detectBrowserLocation(timeoutMs = 10000): Promise<ResolvedLocation> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject({
        code: 'UNSUPPORTED',
        message: 'Browser geolocation is unavailable. Use city search to pick your location.',
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        try {
          const response = await fetch(
            `/api/reverse-geocode?lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}`
          );
          const payload = await response.json();
          if (response.ok && payload.ok && payload.location) {
            resolve(payload.location as ResolvedLocation);
            return;
          }
        } catch {
          // Fall through to coordinates label
        }

        resolve({
          name: `${latitude.toFixed(2)}°, ${longitude.toFixed(2)}°`,
          country: 'Detected Coordinates',
          latitude,
          longitude,
        });
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          reject({
            code: 'DENIED',
            message:
              'Location permission was declined. Showing fallback weather until you search a city or allow location access.',
          });
        } else if (error.code === error.TIMEOUT) {
          reject({
            code: 'TIMEOUT',
            message: 'Location detection timed out. You can retry GPS detection or search manually.',
          });
        } else {
          reject({
            code: 'UNAVAILABLE',
            message: 'Current position could not be determined. Search manually or retry.',
          });
        }
      },
      {
        enableHighAccuracy: false,
        timeout: timeoutMs,
        maximumAge: 5 * 60 * 1000,
      }
    );
  });
}

export async function fetchForecastFromBackend(
  location: ResolvedLocation,
  options?: { forceFresh?: boolean; signal?: AbortSignal }
): Promise<WeatherBundle> {
  const params = new URLSearchParams({
    lat: String(location.latitude),
    lon: String(location.longitude),
  });
  if (location.name) params.set('name', location.name);
  if (location.country) params.set('country', location.country);
  if (location.admin1) params.set('admin1', location.admin1);
  if (options?.forceFresh) params.set('refresh', '1');

  const response = await fetch(`/api/forecast?${params.toString()}`, {
    signal: options?.signal,
  });
  const payload = await response.json();

  if (!response.ok || !payload.ok) {
    throw new Error(payload?.error?.message || 'Unable to load live weather forecast.');
  }

  return payload.data as WeatherBundle;
}

export async function searchCitiesFromBackend(query: string): Promise<ResolvedLocation[]> {
  const cleaned = query.trim();
  if (cleaned.length < 2) return [];

  const response = await fetch(`/api/geocode?q=${encodeURIComponent(cleaned)}&limit=6`);
  const payload = await response.json();
  if (!response.ok || !payload.ok) {
    throw new Error(payload?.error?.message || 'City search failed.');
  }

  return (payload.results || []) as ResolvedLocation[];
}

export async function fetchReportsFromBackend(): Promise<WeatherStationReport[]> {
  const response = await fetch('/api/reports');
  const payload = await response.json();
  if (!response.ok || !payload.ok) {
    throw new Error(payload?.error?.message || 'Unable to load station reports.');
  }
  return (payload.reports || []) as WeatherStationReport[];
}

export async function submitReportToBackend(
  data: Record<string, string | number>
): Promise<{ report?: WeatherStationReport; error?: string; fieldErrors?: Record<string, string> }> {
  const response = await fetch('/api/reports', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(data),
  });

  const payload = await response.json();
  if (!response.ok || !payload.ok) {
    return {
      error: payload?.error?.message || 'Validation failed.',
      fieldErrors: payload?.error?.details || {},
    };
  }
  return { report: payload.report as WeatherStationReport };
}

export async function fetchAboutFromBackend(): Promise<AboutPayload> {
  const response = await fetch('/api/about');
  const payload = await response.json();
  if (!response.ok || !payload.ok) {
    throw new Error('Unable to load project information.');
  }
  return payload.project as AboutPayload;
}

export async function fetchHealthFromBackend(): Promise<SystemHealthPayload> {
  const response = await fetch('/api/health');
  const payload = await response.json();
  if (!response.ok || !payload.ok) {
    throw new Error('Health check unavailable.');
  }
  return payload as SystemHealthPayload;
}

export async function runExpressTestEndpoint(): Promise<Record<string, unknown>> {
  const response = await fetch('/api/test?probe=weather-station');
  const payload = await response.json();
  return {
    httpStatus: response.status,
    responseTimeHeader: response.headers.get('X-Response-Time'),
    payload,
  };
}

/* ---------- METEOROLOGICAL FORMATTERS ---------- */

export function formatTemp(
  celsius: number | null | undefined,
  unit: TemperatureUnit,
  showSymbol = true
): string {
  if (typeof celsius !== 'number' || !Number.isFinite(celsius)) return '--';
  const converted = unit === 'F' ? (celsius * 9) / 5 + 32 : celsius;
  const rounded = Math.round(converted);
  return showSymbol ? `${rounded}°${unit}` : `${rounded}°`;
}

export function formatWindSpeed(kmh: number | null | undefined, unit: TemperatureUnit): string {
  if (typeof kmh !== 'number' || !Number.isFinite(kmh)) return '--';
  if (unit === 'F') {
    return `${Math.round(kmh * 0.621371)} mph`;
  }
  return `${Math.round(kmh)} km/h`;
}

export function degreesToCompass(degrees: number | null | undefined): string {
  if (typeof degrees !== 'number' || !Number.isFinite(degrees)) return '--';
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round((degrees % 360) / 45) % 8;
  return dirs[idx < 0 ? idx + 8 : idx];
}

export function classifyUvIndex(uv: number | null | undefined): { level: string; advice: string } {
  if (typeof uv !== 'number' || !Number.isFinite(uv)) {
    return { level: 'N/A', advice: 'Reading unavailable' };
  }
  if (uv < 3) return { level: 'Low', advice: 'Minimal sun protection needed' };
  if (uv < 6) return { level: 'Moderate', advice: 'Wear sunglasses and SPF 30+' };
  if (uv < 8) return { level: 'High', advice: 'Seek shade around midday' };
  if (uv < 11) return { level: 'Very High', advice: 'Limit prolonged sun exposure' };
  return { level: 'Extreme', advice: 'Avoid direct sun exposure' };
}

export function classifyPressure(hpa: number | null | undefined): string {
  if (typeof hpa !== 'number' || !Number.isFinite(hpa)) return 'Unavailable';
  if (hpa < 1005) return 'Low · Unsettled system';
  if (hpa <= 1020) return 'Normal · Balanced air mass';
  return 'High · Stable ridge';
}

export function classifyHumidity(humidity: number | null | undefined): string {
  if (typeof humidity !== 'number' || !Number.isFinite(humidity)) return 'Unavailable';
  if (humidity < 30) return 'Dry air';
  if (humidity <= 60) return 'Comfortable';
  if (humidity <= 75) return 'Humid';
  return 'Very humid';
}

export function formatLocalDateTime(utcOffsetSeconds: number, nowMs = Date.now()): {
  dateLabel: string;
  timeLabel: string;
} {
  const shifted = new Date(nowMs + utcOffsetSeconds * 1000);
  const dateLabel = shifted.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const timeLabel = shifted.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'UTC',
  });
  return { dateLabel, timeLabel };
}

export function formatIsoClockTime(isoLocal: string | null | undefined): string {
  if (!isoLocal) return '--:--';
  const timePart = isoLocal.split('T')[1];
  if (!timePart) return '--:--';
  const [hStr, mStr] = timePart.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return '--:--';
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export function computeDaylightProgress(
  utcOffsetSeconds: number,
  sunriseIso: string | null,
  sunsetIso: string | null,
  nowMs = Date.now()
): {
  progress: number;
  isDaylight: boolean;
  daylightDurationLabel: string;
  statusText: string;
} {
  const sunriseMins = extractMinutesOfDay(sunriseIso);
  const sunsetMins = extractMinutesOfDay(sunsetIso);
  const nowMins = getLocationClockMinutes(utcOffsetSeconds, nowMs);

  if (sunriseMins === null || sunsetMins === null || sunsetMins <= sunriseMins) {
    return {
      progress: 0.5,
      isDaylight: true,
      daylightDurationLabel: '--',
      statusText: 'Solar schedule unavailable',
    };
  }

  const totalMins = sunsetMins - sunriseMins;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  const daylightDurationLabel = `${hrs}h ${mins}m daylight`;

  if (nowMins < sunriseMins) {
    const until = sunriseMins - nowMins;
    const uh = Math.floor(until / 60);
    const um = until % 60;
    return {
      progress: 0,
      isDaylight: false,
      daylightDurationLabel,
      statusText: `Sunrise in ${uh > 0 ? `${uh}h ` : ''}${um}m`,
    };
  }

  if (nowMins > sunsetMins) {
    return {
      progress: 1,
      isDaylight: false,
      daylightDurationLabel,
      statusText: 'After local sunset',
    };
  }

  const remaining = sunsetMins - nowMins;
  const rh = Math.floor(remaining / 60);
  const rm = remaining % 60;
  return {
    progress: Math.min(1, Math.max(0, (nowMins - sunriseMins) / totalMins)),
    isDaylight: true,
    daylightDurationLabel,
    statusText: `${rh > 0 ? `${rh}h ` : ''}${rm}m until sunset`,
  };
}

export function mapConditionKeyToStationLabel(key: WeatherConditionKey): string {
  const map: Record<WeatherConditionKey, string> = {
    clear: 'Clear / Sunny',
    'partly-cloudy': 'Partly Cloudy',
    cloudy: 'Cloudy',
    overcast: 'Overcast',
    drizzle: 'Drizzle',
    rain: 'Rain',
    thunderstorm: 'Thunderstorm',
    snow: 'Snow',
    fog: 'Fog / Mist',
  };
  return map[key];
}
