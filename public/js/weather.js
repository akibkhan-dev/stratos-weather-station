/**
 * Stratos Weather Station — Weather Data Client & Meteorological Formatters
 * Communicates with Express backend routes `/api/weather` and `/api/forecast`.
 */

export async function fetchForecastByLocation(location, forceFresh = false) {
  const params = new URLSearchParams({
    lat: String(location.latitude),
    lon: String(location.longitude),
  });
  if (location.name) params.set('name', location.name);
  if (location.country) params.set('country', location.country);
  if (location.admin1) params.set('admin1', location.admin1);
  if (forceFresh) params.set('refresh', '1');

  const response = await fetch(`/api/forecast?${params.toString()}`);
  const payload = await response.json();

  if (!response.ok || !payload.ok) {
    throw new Error(payload?.error?.message || 'Unable to load live weather forecast.');
  }

  return payload.data;
}

export async function fetchCurrentWeatherByCity(city) {
  const response = await fetch(`/api/weather?city=${encodeURIComponent(city)}`);
  const payload = await response.json();

  if (!response.ok || !payload.ok) {
    throw new Error(payload?.error?.message || 'Unable to load weather for that city.');
  }

  return payload.data;
}

export function formatTemperature(celsius, unit = 'C', includeUnit = true) {
  if (typeof celsius !== 'number' || !Number.isFinite(celsius)) return '--';
  const value = unit === 'F' ? (celsius * 9) / 5 + 32 : celsius;
  const rounded = Math.round(value);
  return includeUnit ? `${rounded}°${unit}` : `${rounded}°`;
}

export function degreesToCompass(degrees) {
  if (typeof degrees !== 'number' || !Number.isFinite(degrees)) return '--';
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((degrees % 360) / 45)) % 8;
  return directions[idx < 0 ? idx + 8 : idx];
}

export function classifyUvIndex(uv) {
  if (typeof uv !== 'number' || !Number.isFinite(uv)) return { level: 'Unavailable', advice: 'No reading' };
  if (uv < 3) return { level: 'Low', advice: 'Minimal protection required' };
  if (uv < 6) return { level: 'Moderate', advice: 'Sunglasses and SPF 30+ advised' };
  if (uv < 8) return { level: 'High', advice: 'Seek shade near solar noon' };
  if (uv < 11) return { level: 'Very High', advice: 'Limit direct sun exposure' };
  return { level: 'Extreme', advice: 'Avoid midday outdoor exposure' };
}

export function classifyPressure(hpa) {
  if (typeof hpa !== 'number' || !Number.isFinite(hpa)) return 'Unavailable';
  if (hpa < 1005) return 'Low pressure (unsettled)';
  if (hpa <= 1020) return 'Normal atmospheric range';
  return 'High pressure (stable)';
}

export function formatLocalClock(utcOffsetSeconds = 0, nowMs = Date.now()) {
  const shifted = new Date(nowMs + utcOffsetSeconds * 1000);
  const dateStr = shifted.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const timeStr = shifted.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'UTC',
  });
  return { dateStr, timeStr };
}
