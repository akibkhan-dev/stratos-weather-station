import { AppError } from '../middleware/errorHandler.ts';

const OPEN_METEO_FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const OPEN_METEO_GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const BIGDATACLOUD_REVERSE_URL = 'https://api.bigdatacloud.net/data/reverse-geocode-client';
const NOMINATIM_REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';

const FETCH_TIMEOUT_MS = 8500;
const FORECAST_FRESH_TTL_MS = 10 * 60 * 1000; // 10 minutes fresh cache (matches Open-Meteo model update cadence)
const FORECAST_STALE_TTL_MS = 6 * 60 * 60 * 1000; // Retain cached data up to 6 hours for 429/outage fallback
const MIN_FORCE_REFRESH_INTERVAL_MS = 60 * 1000; // Prevent repeated manual refreshes from spamming upstream
const GEOCODE_FRESH_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours fresh geocode cache
const GEOCODE_STALE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days stale geocode fallback
const REVERSE_GEOCODE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours reverse geocode cache

const MAX_FORECAST_CACHE_ENTRIES = 128;
const MAX_GEOCODE_CACHE_ENTRIES = 256;
const MAX_REVERSE_CACHE_ENTRIES = 256;

const MAX_UPSTREAM_RETRIES = 2;
const BASE_BACKOFF_MS = 800;
const MAX_INLINE_RETRY_WAIT_MS = 3500;
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 25 * 1000;
const MAX_RATE_LIMIT_COOLDOWN_MS = 120 * 1000;

interface CacheEntry<T> {
  cachedAt: number;
  freshExpiresAt: number;
  staleExpiresAt: number;
  data: T;
}

const forecastCache = new Map<string, CacheEntry<NormalizedWeatherBundle>>();
const geocodeCache = new Map<string, CacheEntry<ResolvedLocation[]>>();
const reverseGeocodeCache = new Map<string, CacheEntry<ResolvedLocation>>();

// In-flight request coalescing maps so concurrent callers share a single upstream request
const inFlightForecasts = new Map<string, Promise<NormalizedWeatherBundle>>();
const inFlightGeocodes = new Map<string, Promise<ResolvedLocation[]>>();
const inFlightReverseGeocodes = new Map<string, Promise<ResolvedLocation>>();

// Tracks per-host upstream rate-limit cooldown windows (keyed by hostname)
const hostCooldownUntil = new Map<string, number>();

export interface WeatherCacheInfo {
  cached: boolean;
  stale: boolean;
  notice?: string;
}

export interface ResolvedLocation {
  name: string;
  admin1?: string;
  country: string;
  countryCode?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

export interface HourlyPoint {
  time: string;
  temperature: number | null;
  apparentTemperature: number | null;
  humidity: number | null;
  precipitationProbability: number | null;
  precipitation: number | null;
  weatherCode: number;
  visibility: number | null;
  windSpeed: number | null;
  windGusts: number | null;
  uvIndex: number | null;
  isDay: number;
}

export interface DailyPoint {
  date: string;
  weatherCode: number;
  tempMax: number | null;
  tempMin: number | null;
  sunrise: string | null;
  sunset: string | null;
  uvIndexMax: number | null;
  precipitationSum: number | null;
  precipitationProbabilityMax: number | null;
  windSpeedMax: number | null;
}

export interface WeatherAlert {
  id: string;
  severity: 'advisory' | 'watch' | 'warning';
  title: string;
  description: string;
  metric: string;
}

export interface NormalizedWeatherBundle {
  location: ResolvedLocation;
  timezone: string;
  timezoneAbbreviation: string;
  utcOffsetSeconds: number;
  fetchedAt: string;
  current: {
    time: string;
    temperature: number | null;
    apparentTemperature: number | null;
    humidity: number | null;
    isDay: number;
    precipitation: number | null;
    rain: number | null;
    showers: number | null;
    snowfall: number | null;
    weatherCode: number;
    cloudCover: number | null;
    surfacePressure: number | null;
    windSpeed: number | null;
    windDirection: number | null;
    windGusts: number | null;
    visibility: number | null;
    uvIndex: number | null;
    precipitationProbability: number | null;
    todayHigh: number | null;
    todayLow: number | null;
    sunrise: string | null;
    sunset: string | null;
  };
  hourly: HourlyPoint[];
  daily: DailyPoint[];
  alerts: WeatherAlert[];
  cacheInfo?: WeatherCacheInfo;
}

export function validateCoordinates(latRaw: unknown, lonRaw: unknown): { lat: number; lon: number } {
  const lat = typeof latRaw === 'number' ? latRaw : Number(latRaw);
  const lon = typeof lonRaw === 'number' ? lonRaw : Number(lonRaw);

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new AppError('Invalid latitude. Must be a number between -90 and 90.', 400, 'INVALID_COORDINATES');
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new AppError('Invalid longitude. Must be a number between -180 and 180.', 400, 'INVALID_COORDINATES');
  }

  return { lat, lon };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  // Numeric delta-seconds format (e.g. "30")
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(Math.max(Math.round(seconds * 1000), 500), MAX_RATE_LIMIT_COOLDOWN_MS);
    }
  }

  // HTTP-date format (e.g. "Wed, 21 Oct 2026 07:28:00 GMT")
  const parsedDateMs = Date.parse(trimmed);
  if (Number.isFinite(parsedDateMs)) {
    const delta = parsedDateMs - Date.now();
    if (delta > 0) {
      return Math.min(Math.max(delta, 500), MAX_RATE_LIMIT_COOLDOWN_MS);
    }
  }

  return null;
}

function getHostCooldownRemainingMs(url: URL): number {
  const until = hostCooldownUntil.get(url.host);
  if (!until) return 0;
  const remaining = until - Date.now();
  if (remaining <= 0) {
    hostCooldownUntil.delete(url.host);
    return 0;
  }
  return remaining;
}

function setHostCooldown(url: URL, durationMs: number): void {
  const clamped = Math.min(Math.max(durationMs, 1000), MAX_RATE_LIMIT_COOLDOWN_MS);
  const nextUntil = Date.now() + clamped;
  const existing = hostCooldownUntil.get(url.host) ?? 0;
  if (nextUntil > existing) {
    hostCooldownUntil.set(url.host, nextUntil);
  }
}

function createRateLimitError(retryAfterMs: number): AppError {
  const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return new AppError(
    `Live weather provider (Open-Meteo) is temporarily rate-limited. Please wait about ${retryAfterSeconds} seconds and try again.`,
    429,
    'UPSTREAM_RATE_LIMITED',
    undefined,
    retryAfterSeconds
  );
}

function pruneCache<T>(cache: Map<string, CacheEntry<T>>, maxEntries: number): void {
  if (cache.size <= maxEntries) return;
  const now = Date.now();
  for (const [key, entry] of cache.entries()) {
    if (entry.staleExpiresAt <= now) {
      cache.delete(key);
    }
  }
  // If still over capacity, evict oldest entries (Map preserves insertion order)
  while (cache.size > maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

function isRetryableUpstreamStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

async function fetchJsonWithTimeout<T>(url: URL, headers?: Record<string, string>): Promise<T> {
  // Respect active host cooldown immediately without sending another upstream request
  const activeCooldownMs = getHostCooldownRemainingMs(url);
  if (activeCooldownMs > 0) {
    throw createRateLimitError(activeCooldownMs);
  }

  let lastError: AppError | null = null;

  for (let attempt = 0; attempt <= MAX_UPSTREAM_RETRIES; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...headers,
        },
        signal: controller.signal,
      });

      if (response.ok) {
        return (await response.json()) as T;
      }

      if (response.status === 429) {
        const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
        const cooldownMs = retryAfterMs ?? DEFAULT_RATE_LIMIT_COOLDOWN_MS;

        // If Retry-After exceeds our inline wait budget or retries are exhausted, enter cooldown & fail fast
        if (
          attempt >= MAX_UPSTREAM_RETRIES ||
          (retryAfterMs !== null && retryAfterMs > MAX_INLINE_RETRY_WAIT_MS)
        ) {
          setHostCooldown(url, cooldownMs);
          throw createRateLimitError(cooldownMs);
        }

        const backoffWithJitter = Math.round(
          BASE_BACKOFF_MS * 2 ** attempt + Math.random() * 250
        );
        const waitMs = Math.min(
          MAX_INLINE_RETRY_WAIT_MS,
          retryAfterMs !== null ? Math.max(retryAfterMs, 500) : backoffWithJitter
        );
        await sleep(waitMs);
        continue;
      }

      if (isRetryableUpstreamStatus(response.status) && attempt < MAX_UPSTREAM_RETRIES) {
        const waitMs = Math.min(
          MAX_INLINE_RETRY_WAIT_MS,
          Math.round(BASE_BACKOFF_MS * 2 ** attempt + Math.random() * 200)
        );
        await sleep(waitMs);
        continue;
      }

      throw new AppError(
        `Weather service is temporarily unavailable (HTTP ${response.status}). Please try again shortly.`,
        502,
        'UPSTREAM_HTTP_ERROR'
      );
    } catch (err) {
      if (err instanceof AppError) {
        // Non-retryable or already-handled AppError (including 429 cooldown)
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        lastError = new AppError('Weather data request timed out. Please try again.', 504, 'UPSTREAM_TIMEOUT');
      } else {
        lastError = new AppError('Unable to reach live weather data provider.', 502, 'UPSTREAM_NETWORK_ERROR');
      }

      if (attempt < MAX_UPSTREAM_RETRIES) {
        const waitMs = Math.min(
          MAX_INLINE_RETRY_WAIT_MS,
          Math.round(BASE_BACKOFF_MS * 2 ** attempt + Math.random() * 200)
        );
        await sleep(waitMs);
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(timeout);
    }
  }

  throw lastError ?? new AppError('Unable to reach live weather data provider.', 502, 'UPSTREAM_NETWORK_ERROR');
}

export async function searchCities(query: string, limit = 6): Promise<ResolvedLocation[]> {
  const cleaned = query.trim();
  if (cleaned.length < 2 || cleaned.length > 100) {
    throw new AppError('Search query must be between 2 and 100 characters.', 400, 'INVALID_QUERY');
  }

  const clampedLimit = Math.min(Math.max(Math.round(limit), 1), 10);
  const cacheKey = `${cleaned.toLowerCase()}:${clampedLimit}`;
  const now = Date.now();
  const cached = geocodeCache.get(cacheKey);

  if (cached && now < cached.freshExpiresAt) {
    return cached.data;
  }

  const existingInFlight = inFlightGeocodes.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const url = new URL(OPEN_METEO_GEOCODE_URL);
  url.searchParams.set('name', cleaned);
  url.searchParams.set('count', String(clampedLimit));
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');

  // If geocoding host is in rate-limit cooldown and stale data exists, serve it immediately
  if (cached && now < cached.staleExpiresAt && getHostCooldownRemainingMs(url) > 0) {
    return cached.data;
  }

  interface OpenMeteoGeocodeResponse {
    results?: Array<{
      name: string;
      admin1?: string;
      country?: string;
      country_code?: string;
      latitude: number;
      longitude: number;
      timezone?: string;
    }>;
  }

  const fetchPromise = (async (): Promise<ResolvedLocation[]> => {
    try {
      const payload = await fetchJsonWithTimeout<OpenMeteoGeocodeResponse>(url);
      const results: ResolvedLocation[] = (payload.results || []).map((item) => ({
        name: item.name,
        admin1: item.admin1,
        country: item.country || item.country_code || 'Unknown',
        countryCode: item.country_code,
        latitude: item.latitude,
        longitude: item.longitude,
        timezone: item.timezone,
      }));

      const savedAt = Date.now();
      pruneCache(geocodeCache, MAX_GEOCODE_CACHE_ENTRIES);
      geocodeCache.set(cacheKey, {
        cachedAt: savedAt,
        freshExpiresAt: savedAt + GEOCODE_FRESH_TTL_MS,
        staleExpiresAt: savedAt + GEOCODE_STALE_TTL_MS,
        data: results,
      });

      return results;
    } catch (err) {
      if (cached && Date.now() < cached.staleExpiresAt) {
        return cached.data;
      }
      throw err;
    }
  })().finally(() => {
    inFlightGeocodes.delete(cacheKey);
  });

  inFlightGeocodes.set(cacheKey, fetchPromise);
  return fetchPromise;
}

export async function reverseGeocodeCoordinates(lat: number, lon: number): Promise<ResolvedLocation> {
  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const now = Date.now();
  const cached = reverseGeocodeCache.get(cacheKey);
  if (cached && now < cached.freshExpiresAt) {
    return {
      ...cached.data,
      latitude: lat,
      longitude: lon,
    };
  }

  const existingInFlight = inFlightReverseGeocodes.get(cacheKey);
  if (existingInFlight) {
    const resolved = await existingInFlight;
    return {
      ...resolved,
      latitude: lat,
      longitude: lon,
    };
  }

  const reversePromise = (async (): Promise<ResolvedLocation> => {
    // Primary: BigDataCloud client reverse geocoder (reliable, no key required)
    try {
      const bdcUrl = new URL(BIGDATACLOUD_REVERSE_URL);
      bdcUrl.searchParams.set('latitude', String(lat));
      bdcUrl.searchParams.set('longitude', String(lon));
      bdcUrl.searchParams.set('localityLanguage', 'en');

      interface BigDataCloudResponse {
        city?: string;
        locality?: string;
        principalSubdivision?: string;
        countryName?: string;
        countryCode?: string;
      }

      const data = await fetchJsonWithTimeout<BigDataCloudResponse>(bdcUrl);
      const cityName = data.city || data.locality || data.principalSubdivision;
      if (cityName) {
        const result: ResolvedLocation = {
          name: cityName,
          admin1:
            data.principalSubdivision && data.principalSubdivision !== cityName
              ? data.principalSubdivision
              : undefined,
          country: data.countryName || data.countryCode || 'Unknown',
          countryCode: data.countryCode,
          latitude: lat,
          longitude: lon,
        };
        const savedAt = Date.now();
        pruneCache(reverseGeocodeCache, MAX_REVERSE_CACHE_ENTRIES);
        reverseGeocodeCache.set(cacheKey, {
          cachedAt: savedAt,
          freshExpiresAt: savedAt + REVERSE_GEOCODE_TTL_MS,
          staleExpiresAt: savedAt + REVERSE_GEOCODE_TTL_MS,
          data: result,
        });
        return result;
      }
    } catch {
      // Fall through to Nominatim backup
    }

    // Secondary fallback: OpenStreetMap Nominatim reverse geocoding
    try {
      const nomUrl = new URL(NOMINATIM_REVERSE_URL);
      nomUrl.searchParams.set('lat', String(lat));
      nomUrl.searchParams.set('lon', String(lon));
      nomUrl.searchParams.set('format', 'jsonv2');
      nomUrl.searchParams.set('accept-language', 'en');

      interface NominatimResponse {
        address?: {
          city?: string;
          town?: string;
          village?: string;
          municipality?: string;
          county?: string;
          state?: string;
          country?: string;
          country_code?: string;
        };
      }

      const data = await fetchJsonWithTimeout<NominatimResponse>(nomUrl, {
        'User-Agent': 'StratosWeatherStation/1.0 (Academic Express Weather App)',
      });

      const addr = data.address;
      const cityName =
        addr?.city || addr?.town || addr?.village || addr?.municipality || addr?.county || addr?.state;

      if (cityName) {
        const result: ResolvedLocation = {
          name: cityName,
          admin1: addr?.state && addr.state !== cityName ? addr.state : undefined,
          country: addr?.country || 'Unknown',
          countryCode: addr?.country_code?.toUpperCase(),
          latitude: lat,
          longitude: lon,
        };
        const savedAt = Date.now();
        pruneCache(reverseGeocodeCache, MAX_REVERSE_CACHE_ENTRIES);
        reverseGeocodeCache.set(cacheKey, {
          cachedAt: savedAt,
          freshExpiresAt: savedAt + REVERSE_GEOCODE_TTL_MS,
          staleExpiresAt: savedAt + REVERSE_GEOCODE_TTL_MS,
          data: result,
        });
        return result;
      }
    } catch {
      // Graceful coordinate-formatted fallback if both reverse geocoders are unreachable
    }

    return {
      name: `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`,
      country: 'Detected Coordinates',
      latitude: lat,
      longitude: lon,
    };
  })().finally(() => {
    inFlightReverseGeocodes.delete(cacheKey);
  });

  inFlightReverseGeocodes.set(cacheKey, reversePromise);
  return reversePromise;
}

function buildLiveAlerts(current: NormalizedWeatherBundle['current']): WeatherAlert[] {
  const alerts: WeatherAlert[] = [];

  if ([95, 96, 99].includes(current.weatherCode)) {
    alerts.push({
      id: 'thunderstorm-active',
      severity: 'warning',
      title: 'Thunderstorm Activity',
      description:
        current.weatherCode === 99
          ? 'Severe thunderstorm with heavy hail reported by Open-Meteo atmospheric analysis. Seek indoor shelter.'
          : 'Active thunderstorm conditions detected in this area. Avoid open terrain and tall isolated structures.',
      metric: `WMO ${current.weatherCode}`,
    });
  }

  if (typeof current.windSpeed === 'number' && current.windSpeed >= 45) {
    alerts.push({
      id: 'high-wind',
      severity: current.windSpeed >= 65 ? 'warning' : 'watch',
      title: 'Strong Wind Advisory',
      description: `Sustained surface winds of ${Math.round(current.windSpeed)} km/h${
        typeof current.windGusts === 'number' ? ` with gusts near ${Math.round(current.windGusts)} km/h` : ''
      }. Secure loose outdoor items.`,
      metric: `${Math.round(current.windSpeed)} km/h`,
    });
  }

  if (typeof current.uvIndex === 'number' && current.uvIndex >= 8) {
    alerts.push({
      id: 'high-uv',
      severity: current.uvIndex >= 11 ? 'warning' : 'advisory',
      title: current.uvIndex >= 11 ? 'Extreme UV Exposure' : 'Very High UV Index',
      description: `Live UV index is ${current.uvIndex.toFixed(1)}. Limit direct midday sun exposure and wear broad-spectrum sun protection.`,
      metric: `UV ${current.uvIndex.toFixed(1)}`,
    });
  }

  if (typeof current.visibility === 'number' && current.visibility <= 1000) {
    alerts.push({
      id: 'low-visibility',
      severity: 'advisory',
      title: 'Low Visibility Conditions',
      description: `Atmospheric visibility has dropped to ${(current.visibility / 1000).toFixed(1)} km. Use caution when driving.`,
      metric: `${(current.visibility / 1000).toFixed(1)} km`,
    });
  }

  if (typeof current.temperature === 'number' && current.temperature >= 38) {
    alerts.push({
      id: 'heat-advisory',
      severity: 'warning',
      title: 'Excessive Heat Advisory',
      description: `Air temperature reached ${current.temperature.toFixed(1)}°C. Stay hydrated and limit strenuous outdoor activity.`,
      metric: `${current.temperature.toFixed(1)}°C`,
    });
  } else if (typeof current.temperature === 'number' && current.temperature <= -15) {
    alerts.push({
      id: 'freeze-advisory',
      severity: 'watch',
      title: 'Extreme Cold Advisory',
      description: `Air temperature is ${current.temperature.toFixed(1)}°C. Dress in insulated layers to prevent frostbite.`,
      metric: `${current.temperature.toFixed(1)}°C`,
    });
  }

  return alerts;
}

function applyKnownLocationOverlay(
  bundle: NormalizedWeatherBundle,
  knownLocation: Partial<ResolvedLocation> | undefined,
  cacheInfo: WeatherCacheInfo
): NormalizedWeatherBundle {
  return {
    ...bundle,
    location: {
      ...bundle.location,
      ...(knownLocation?.name ? { name: knownLocation.name } : {}),
      ...(knownLocation?.country ? { country: knownLocation.country } : {}),
      ...(knownLocation?.admin1 ? { admin1: knownLocation.admin1 } : {}),
    },
    cacheInfo,
  };
}

export async function fetchOpenMeteoBundle(
  lat: number,
  lon: number,
  knownLocation?: Partial<ResolvedLocation>,
  forceFresh = false
): Promise<NormalizedWeatherBundle> {
  // Round cache key to 2 decimals (~1.1 km) to protect privacy and maximize cache hit rate
  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const now = Date.now();
  const cached = forecastCache.get(cacheKey);
  const hasUsableStaleCache = Boolean(cached && now < cached.staleExpiresAt);

  // 1. Return fresh cached data immediately when not forcing refresh
  if (!forceFresh && cached && now < cached.freshExpiresAt) {
    return applyKnownLocationOverlay(cached.data, knownLocation, {
      cached: true,
      stale: false,
    });
  }

  // 2. Protect upstream against rapid repeated manual refreshes within 60 seconds
  if (forceFresh && cached && now - cached.cachedAt < MIN_FORCE_REFRESH_INTERVAL_MS) {
    return applyKnownLocationOverlay(cached.data, knownLocation, {
      cached: true,
      stale: false,
    });
  }

  const url = new URL(OPEN_METEO_FORECAST_URL);

  // 3. If Open-Meteo is currently rate-limited and we have cached data, return stale cache right away
  if (hasUsableStaleCache && cached && getHostCooldownRemainingMs(url) > 0) {
    return applyKnownLocationOverlay(cached.data, knownLocation, {
      cached: true,
      stale: true,
      notice:
        'Open-Meteo is temporarily rate-limited. Showing recent cached weather while the limit resets.',
    });
  }

  // 4. Deduplicate concurrent requests for the same location so all callers share one upstream request
  const existingInFlight = inFlightForecasts.get(cacheKey);
  if (existingInFlight) {
    const sharedBundle = await existingInFlight;
    return applyKnownLocationOverlay(
      sharedBundle,
      knownLocation,
      sharedBundle.cacheInfo ?? { cached: false, stale: false }
    );
  }

  url.searchParams.set('latitude', String(lat));
  url.searchParams.set('longitude', String(lon));
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('forecast_days', '7');
  url.searchParams.set(
    'current',
    [
      'temperature_2m',
      'relative_humidity_2m',
      'apparent_temperature',
      'is_day',
      'precipitation',
      'rain',
      'showers',
      'snowfall',
      'weather_code',
      'cloud_cover',
      'surface_pressure',
      'wind_speed_10m',
      'wind_direction_10m',
      'wind_gusts_10m',
    ].join(',')
  );
  url.searchParams.set(
    'hourly',
    [
      'temperature_2m',
      'relative_humidity_2m',
      'apparent_temperature',
      'precipitation_probability',
      'precipitation',
      'weather_code',
      'visibility',
      'wind_speed_10m',
      'wind_gusts_10m',
      'uv_index',
      'is_day',
    ].join(',')
  );
  url.searchParams.set(
    'daily',
    [
      'weather_code',
      'temperature_2m_max',
      'temperature_2m_min',
      'sunrise',
      'sunset',
      'uv_index_max',
      'precipitation_sum',
      'precipitation_probability_max',
      'wind_speed_10m_max',
    ].join(',')
  );

  interface RawOpenMeteoResponse {
    latitude: number;
    longitude: number;
    utc_offset_seconds: number;
    timezone: string;
    timezone_abbreviation: string;
    current?: Record<string, number | string | null>;
    hourly?: {
      time?: string[];
      temperature_2m?: Array<number | null>;
      relative_humidity_2m?: Array<number | null>;
      apparent_temperature?: Array<number | null>;
      precipitation_probability?: Array<number | null>;
      precipitation?: Array<number | null>;
      weather_code?: Array<number | null>;
      visibility?: Array<number | null>;
      wind_speed_10m?: Array<number | null>;
      wind_gusts_10m?: Array<number | null>;
      uv_index?: Array<number | null>;
      is_day?: Array<number | null>;
    };
    daily?: {
      time?: string[];
      weather_code?: Array<number | null>;
      temperature_2m_max?: Array<number | null>;
      temperature_2m_min?: Array<number | null>;
      sunrise?: Array<string | null>;
      sunset?: Array<string | null>;
      uv_index_max?: Array<number | null>;
      precipitation_sum?: Array<number | null>;
      precipitation_probability_max?: Array<number | null>;
      wind_speed_10m_max?: Array<number | null>;
    };
  }

  const fetchPromise = (async (): Promise<NormalizedWeatherBundle> => {
    try {
      const [raw, resolvedGeo] = await Promise.all([
        fetchJsonWithTimeout<RawOpenMeteoResponse>(url),
        knownLocation?.name
          ? Promise.resolve({
              name: knownLocation.name,
              admin1: knownLocation.admin1,
              country: knownLocation.country || 'Unknown',
              countryCode: knownLocation.countryCode,
              latitude: lat,
              longitude: lon,
            })
          : reverseGeocodeCoordinates(lat, lon),
      ]);

      if (!raw.current) {
        throw new AppError('Open-Meteo returned an incomplete weather response.', 502, 'INCOMPLETE_DATA');
      }

      const currentTimeStr = String(raw.current.time || '');
      const currentHourPrefix = currentTimeStr.slice(0, 13); // "YYYY-MM-DDTHH"

      const hourlyTimes = raw.hourly?.time || [];
      let startIndex = hourlyTimes.findIndex((t) => t.startsWith(currentHourPrefix));
      if (startIndex < 0) startIndex = 0;

      // Build next 24 hours starting from the current local hour
      const hourly: HourlyPoint[] = [];
      for (let i = startIndex; i < Math.min(startIndex + 24, hourlyTimes.length); i++) {
        hourly.push({
          time: hourlyTimes[i],
          temperature: raw.hourly?.temperature_2m?.[i] ?? null,
          apparentTemperature: raw.hourly?.apparent_temperature?.[i] ?? null,
          humidity: raw.hourly?.relative_humidity_2m?.[i] ?? null,
          precipitationProbability: raw.hourly?.precipitation_probability?.[i] ?? null,
          precipitation: raw.hourly?.precipitation?.[i] ?? null,
          weatherCode: raw.hourly?.weather_code?.[i] ?? 0,
          visibility: raw.hourly?.visibility?.[i] ?? null,
          windSpeed: raw.hourly?.wind_speed_10m?.[i] ?? null,
          windGusts: raw.hourly?.wind_gusts_10m?.[i] ?? null,
          uvIndex: raw.hourly?.uv_index?.[i] ?? null,
          isDay: raw.hourly?.is_day?.[i] ?? 1,
        });
      }

      const dailyTimes = raw.daily?.time || [];
      const daily: DailyPoint[] = dailyTimes.map((date, idx) => ({
        date,
        weatherCode: raw.daily?.weather_code?.[idx] ?? 0,
        tempMax: raw.daily?.temperature_2m_max?.[idx] ?? null,
        tempMin: raw.daily?.temperature_2m_min?.[idx] ?? null,
        sunrise: raw.daily?.sunrise?.[idx] ?? null,
        sunset: raw.daily?.sunset?.[idx] ?? null,
        uvIndexMax: raw.daily?.uv_index_max?.[idx] ?? null,
        precipitationSum: raw.daily?.precipitation_sum?.[idx] ?? null,
        precipitationProbabilityMax: raw.daily?.precipitation_probability_max?.[idx] ?? null,
        windSpeedMax: raw.daily?.wind_speed_10m_max?.[idx] ?? null,
      }));

      const currentHourSample = hourly[0];
      const todayDaily = daily[0];

      const currentData: NormalizedWeatherBundle['current'] = {
        time: currentTimeStr,
        temperature: typeof raw.current.temperature_2m === 'number' ? raw.current.temperature_2m : null,
        apparentTemperature:
          typeof raw.current.apparent_temperature === 'number' ? raw.current.apparent_temperature : null,
        humidity:
          typeof raw.current.relative_humidity_2m === 'number' ? raw.current.relative_humidity_2m : null,
        isDay: typeof raw.current.is_day === 'number' ? raw.current.is_day : 1,
        precipitation: typeof raw.current.precipitation === 'number' ? raw.current.precipitation : null,
        rain: typeof raw.current.rain === 'number' ? raw.current.rain : null,
        showers: typeof raw.current.showers === 'number' ? raw.current.showers : null,
        snowfall: typeof raw.current.snowfall === 'number' ? raw.current.snowfall : null,
        weatherCode: typeof raw.current.weather_code === 'number' ? raw.current.weather_code : 0,
        cloudCover: typeof raw.current.cloud_cover === 'number' ? raw.current.cloud_cover : null,
        surfacePressure:
          typeof raw.current.surface_pressure === 'number' ? raw.current.surface_pressure : null,
        windSpeed: typeof raw.current.wind_speed_10m === 'number' ? raw.current.wind_speed_10m : null,
        windDirection:
          typeof raw.current.wind_direction_10m === 'number' ? raw.current.wind_direction_10m : null,
        windGusts: typeof raw.current.wind_gusts_10m === 'number' ? raw.current.wind_gusts_10m : null,
        visibility: currentHourSample?.visibility ?? null,
        uvIndex: currentHourSample?.uvIndex ?? null,
        precipitationProbability:
          currentHourSample?.precipitationProbability ?? todayDaily?.precipitationProbabilityMax ?? null,
        todayHigh: todayDaily?.tempMax ?? null,
        todayLow: todayDaily?.tempMin ?? null,
        sunrise: todayDaily?.sunrise ?? null,
        sunset: todayDaily?.sunset ?? null,
      };

      const bundle: NormalizedWeatherBundle = {
        location: {
          ...resolvedGeo,
          timezone: raw.timezone,
        },
        timezone: raw.timezone || 'UTC',
        timezoneAbbreviation: raw.timezone_abbreviation || 'UTC',
        utcOffsetSeconds: typeof raw.utc_offset_seconds === 'number' ? raw.utc_offset_seconds : 0,
        fetchedAt: new Date().toISOString(),
        current: currentData,
        hourly,
        daily,
        alerts: buildLiveAlerts(currentData),
        cacheInfo: {
          cached: false,
          stale: false,
        },
      };

      const savedAt = Date.now();
      pruneCache(forecastCache, MAX_FORECAST_CACHE_ENTRIES);
      forecastCache.set(cacheKey, {
        cachedAt: savedAt,
        freshExpiresAt: savedAt + FORECAST_FRESH_TTL_MS,
        staleExpiresAt: savedAt + FORECAST_STALE_TTL_MS,
        data: bundle,
      });

      return bundle;
    } catch (err) {
      // 5. Fallback to cached weather data when Open-Meteo is temporarily rate-limited or unreachable
      const fallbackCached = forecastCache.get(cacheKey);
      if (fallbackCached && Date.now() < fallbackCached.staleExpiresAt) {
        const isRateLimit = err instanceof AppError && err.statusCode === 429;
        return applyKnownLocationOverlay(fallbackCached.data, knownLocation, {
          cached: true,
          stale: true,
          notice: isRateLimit
            ? 'Open-Meteo is temporarily rate-limited. Showing recent cached weather while the limit resets.'
            : 'Live weather provider is temporarily unreachable. Showing recent cached weather.',
        });
      }
      throw err;
    }
  })().finally(() => {
    inFlightForecasts.delete(cacheKey);
  });

  inFlightForecasts.set(cacheKey, fetchPromise);
  return fetchPromise;
}
