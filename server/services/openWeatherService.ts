import { AppError } from '../middleware/errorHandler.ts';
import {
  buildLiveAlerts,
  type DailyPoint,
  type HourlyPoint,
  type NormalizedWeatherBundle,
  type ResolvedLocation,
  type WeatherCacheInfo,
} from './openMeteoService.ts';

const OWM_CURRENT_URL = 'https://api.openweathermap.org/data/2.5/weather';
const OWM_FORECAST_25_URL = 'https://api.openweathermap.org/data/2.5/forecast';
const OWM_ONECALL_30_URL = 'https://api.openweathermap.org/data/3.0/onecall';
const OWM_GEO_DIRECT_URL = 'https://api.openweathermap.org/geo/1.0/direct';
const OWM_GEO_REVERSE_URL = 'https://api.openweathermap.org/geo/1.0/reverse';

const FETCH_TIMEOUT_MS = 8500;
const CURRENT_FRESH_TTL_MS = 5 * 60 * 1000; // 5 minutes fresh cache for current observations
const CURRENT_STALE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours stale cache for 429/5xx resilience
const FORECAST_FRESH_TTL_MS = 10 * 60 * 1000; // 10 minutes fresh cache for forecast responses
const FORECAST_STALE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours stale cache for forecast resilience
const GEOCODE_FRESH_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours fresh geocoding cache
const GEOCODE_STALE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days stale geocoding cache
const MIN_FORCE_REFRESH_INTERVAL_MS = 60 * 1000; // 60-second guard against repeated manual refresh clicks

const MAX_CACHE_ENTRIES = 128;
const MAX_GEO_CACHE_ENTRIES = 256;

const MAX_UPSTREAM_RETRIES = 2;
const BASE_BACKOFF_MS = 700;
const MAX_INLINE_RETRY_WAIT_MS = 3000;
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 30 * 1000;
const MAX_RATE_LIMIT_COOLDOWN_MS = 120 * 1000;

const CAPABILITY_AVAILABLE_TTL_MS = 6 * 60 * 60 * 1000; // Re-verify available status every 6 hours
const CAPABILITY_UNAVAILABLE_TTL_MS = 30 * 60 * 1000; // Avoid re-calling unsubscribed endpoints for 30 min
const CAPABILITY_AUTH_RETRY_TTL_MS = 5 * 60 * 1000; // Re-check 401 key activation every 5 min

export type OpenWeatherProductKey =
  | 'currentWeather'
  | 'forecast5Day3Hour'
  | 'oneCall3'
  | 'geocoding';

export type OpenWeatherProductStatus =
  | 'unconfigured'
  | 'untested'
  | 'available'
  | 'unauthorized'
  | 'rate_limited'
  | 'unavailable';

interface CapabilityRecord {
  status: OpenWeatherProductStatus;
  checkedAt: number;
  expiresAt: number;
  detail?: string;
}

interface CacheEntry<T> {
  cachedAt: number;
  freshExpiresAt: number;
  staleExpiresAt: number;
  data: T;
}

export interface OpenWeatherCurrentResult {
  location: ResolvedLocation;
  timezone: string;
  timezoneAbbreviation: string;
  utcOffsetSeconds: number;
  fetchedAt: string;
  current: NormalizedWeatherBundle['current'];
  alerts: NormalizedWeatherBundle['alerts'];
  cacheInfo: WeatherCacheInfo;
}

export interface OpenWeatherForecastPayload {
  timezone: string;
  timezoneAbbreviation: string;
  utcOffsetSeconds: number;
  hourly: HourlyPoint[];
  daily: DailyPoint[];
  todayHigh: number | null;
  todayLow: number | null;
  uvIndex: number | null;
  precipitationProbability: number | null;
  product: 'onecall-3.0' | 'forecast-2.5';
  cacheInfo: WeatherCacheInfo;
}

const currentCache = new Map<string, CacheEntry<OpenWeatherCurrentResult>>();
const forecast25Cache = new Map<string, CacheEntry<OpenWeatherForecastPayload>>();
const oneCallCache = new Map<string, CacheEntry<OpenWeatherForecastPayload>>();
const geocodeCache = new Map<string, CacheEntry<ResolvedLocation[]>>();
const reverseGeocodeCache = new Map<string, CacheEntry<ResolvedLocation>>();

const inFlightCurrent = new Map<string, Promise<OpenWeatherCurrentResult>>();
const inFlightForecast25 = new Map<string, Promise<OpenWeatherForecastPayload>>();
const inFlightOneCall = new Map<string, Promise<OpenWeatherForecastPayload>>();
const inFlightGeocode = new Map<string, Promise<ResolvedLocation[]>>();
const inFlightReverseGeocode = new Map<string, Promise<ResolvedLocation>>();

// Per-endpoint-bucket cooldowns on HTTP 429
const rateLimitCooldownUntil = new Map<string, number>();

// Runtime subscription capability tracking (never assumes paid endpoints exist)
const productCapabilities = new Map<OpenWeatherProductKey, CapabilityRecord>();
let lastObservedKeySignature = '';

const regionDisplayNames =
  typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : null;

/**
 * Reads process.env.WEATHER_API_KEY strictly on the server.
 * Never logs or exposes the key value.
 */
export function getOpenWeatherApiKey(): string | null {
  const raw = process.env.WEATHER_API_KEY;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'MY_WEATHER_API_KEY') return null;
  return trimmed;
}

export function isOpenWeatherConfigured(): boolean {
  return getOpenWeatherApiKey() !== null;
}

function syncCapabilityKeyState(apiKey: string | null): void {
  // Non-reversible lightweight change detector (length + first/last char codes) to reset capability cache if env changes
  const sig = apiKey ? `${apiKey.length}:${apiKey.charCodeAt(0)}:${apiKey.charCodeAt(apiKey.length - 1)}` : '';
  if (sig !== lastObservedKeySignature) {
    lastObservedKeySignature = sig;
    productCapabilities.clear();
    rateLimitCooldownUntil.clear();
  }
}

function setProductCapability(
  product: OpenWeatherProductKey,
  status: OpenWeatherProductStatus,
  detail?: string
): void {
  const now = Date.now();
  const ttl =
    status === 'available'
      ? CAPABILITY_AVAILABLE_TTL_MS
      : status === 'unauthorized'
        ? CAPABILITY_AUTH_RETRY_TTL_MS
        : CAPABILITY_UNAVAILABLE_TTL_MS;
  productCapabilities.set(product, {
    status,
    checkedAt: now,
    expiresAt: now + ttl,
    detail,
  });
}

export function getProductCapability(product: OpenWeatherProductKey): OpenWeatherProductStatus {
  const apiKey = getOpenWeatherApiKey();
  syncCapabilityKeyState(apiKey);
  if (!apiKey) return 'unconfigured';

  const record = productCapabilities.get(product);
  if (!record) return 'untested';
  if (Date.now() >= record.expiresAt) {
    productCapabilities.delete(product);
    return 'untested';
  }
  return record.status;
}

/**
 * Returns non-secret OpenWeatherMap status & verified subscription capability summary for /api/health.
 */
export function getOpenWeatherStatus(): {
  configured: boolean;
  products: Record<OpenWeatherProductKey, OpenWeatherProductStatus>;
} {
  const configured = isOpenWeatherConfigured();
  return {
    configured,
    products: {
      currentWeather: getProductCapability('currentWeather'),
      forecast5Day3Hour: getProductCapability('forecast5Day3Hour'),
      oneCall3: getProductCapability('oneCall3'),
      geocoding: getProductCapability('geocoding'),
    },
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pruneCache<T>(cache: Map<string, CacheEntry<T>>, maxEntries: number): void {
  if (cache.size <= maxEntries) return;
  const now = Date.now();
  for (const [key, entry] of cache.entries()) {
    if (entry.staleExpiresAt <= now) {
      cache.delete(key);
    }
  }
  while (cache.size > maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(Math.max(Math.round(seconds * 1000), 500), MAX_RATE_LIMIT_COOLDOWN_MS);
    }
  }

  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    const delta = parsedDate - Date.now();
    if (delta > 0) {
      return Math.min(Math.max(delta, 500), MAX_RATE_LIMIT_COOLDOWN_MS);
    }
  }

  return null;
}

function getCooldownRemainingMs(bucket: string): number {
  const until = rateLimitCooldownUntil.get(bucket);
  if (!until) return 0;
  const remaining = until - Date.now();
  if (remaining <= 0) {
    rateLimitCooldownUntil.delete(bucket);
    return 0;
  }
  return remaining;
}

function setCooldown(bucket: string, durationMs: number): void {
  const clamped = Math.min(Math.max(durationMs, 1000), MAX_RATE_LIMIT_COOLDOWN_MS);
  const nextUntil = Date.now() + clamped;
  const existing = rateLimitCooldownUntil.get(bucket) ?? 0;
  if (nextUntil > existing) {
    rateLimitCooldownUntil.set(bucket, nextUntil);
  }
}

function expandCountryCode(code?: string): string {
  if (!code) return 'Unknown';
  const normalized = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalized)) return code;
  try {
    return regionDisplayNames?.of(normalized) || normalized;
  } catch {
    return normalized;
  }
}

function formatUtcOffsetLabel(offsetSeconds: number): { timezone: string; abbreviation: string } {
  const sign = offsetSeconds >= 0 ? '+' : '-';
  const abs = Math.abs(Math.round(offsetSeconds));
  const hours = Math.floor(abs / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  const abbr = mins === 0 ? `UTC${sign}${hours}` : `UTC${sign}${pad(hours)}:${pad(mins)}`;
  return { timezone: abbr, abbreviation: abbr };
}

/**
 * Formats a Unix epoch (seconds) + UTC offset (seconds) into a local ISO-8601 string ("YYYY-MM-DDTHH:MM")
 * matching the exact format expected by Stratos Weather's sunrise/sunset time engine.
 */
function epochToLocalIso(epochSeconds: number | undefined, utcOffsetSeconds: number): string | null {
  if (typeof epochSeconds !== 'number' || !Number.isFinite(epochSeconds)) return null;
  const shifted = new Date((epochSeconds + utcOffsetSeconds) * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const min = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

function epochToLocalDate(epochSeconds: number, utcOffsetSeconds: number): string {
  const shifted = new Date((epochSeconds + utcOffsetSeconds) * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function metersPerSecToKmh(mps: number | undefined): number | null {
  if (typeof mps !== 'number' || !Number.isFinite(mps)) return null;
  return Number((mps * 3.6).toFixed(1));
}

/**
 * Maps OpenWeatherMap weather condition IDs (200..804) to WMO weather codes
 * so all existing themes, weather illustrations, and alerts stay 100% compatible.
 */
export function mapOpenWeatherIdToWmoCode(owmId: number | undefined, cloudsPercent?: number): number {
  const id = Number(owmId);
  if (!Number.isFinite(id)) return 0;

  // 2xx Thunderstorm
  if (id >= 200 && id < 300) {
    if (id === 202 || id === 212 || id === 221 || id === 232) return 99;
    return 95;
  }

  // 3xx Drizzle
  if (id >= 300 && id < 400) {
    if (id === 300 || id === 310) return 51;
    if (id === 302 || id === 312 || id === 314) return 55;
    return 53;
  }

  // 5xx Rain
  if (id >= 500 && id < 600) {
    if (id === 500) return 61;
    if (id === 501) return 63;
    if (id === 502 || id === 503 || id === 504) return 65;
    if (id === 511) return 66;
    if (id === 520) return 80;
    if (id === 521) return 81;
    if (id === 522 || id === 531) return 82;
    return 63;
  }

  // 6xx Snow
  if (id >= 600 && id < 700) {
    if (id === 600 || id === 612 || id === 615) return 71;
    if (id === 602 || id === 622) return 75;
    if (id === 620 || id === 621) return 85;
    return 73;
  }

  // 7xx Atmosphere (Mist, Smoke, Haze, Fog, Dust, Sand, Squall, Tornado)
  if (id >= 700 && id < 800) {
    if (id === 781) return 99;
    return 45;
  }

  // 800 Clear
  if (id === 800) return 0;

  // 80x Clouds
  if (id === 801) return 1; // few clouds (11-25%)
  if (id === 802) return 2; // scattered clouds (25-50%)
  if (id === 803 || id === 804) return 3; // broken / overcast clouds

  if (typeof cloudsPercent === 'number') {
    if (cloudsPercent < 15) return 0;
    if (cloudsPercent < 40) return 1;
    if (cloudsPercent < 70) return 2;
    return 3;
  }

  return 0;
}

/**
 * Performs a secure, timeout-bounded OpenWeatherMap API request.
 * Never logs or attaches the API key / full URL to errors.
 */
async function fetchOpenWeatherJson<T>(
  baseUrl: string,
  params: Record<string, string>,
  product: OpenWeatherProductKey
): Promise<T> {
  const apiKey = getOpenWeatherApiKey();
  syncCapabilityKeyState(apiKey);
  if (!apiKey) {
    throw new AppError(
      'OpenWeatherMap API key (WEATHER_API_KEY) is not configured on the server.',
      503,
      'OPENWEATHER_NOT_CONFIGURED'
    );
  }

  const cooldownMs = getCooldownRemainingMs(product);
  if (cooldownMs > 0) {
    const retryAfterSeconds = Math.max(1, Math.ceil(cooldownMs / 1000));
    throw new AppError(
      `OpenWeatherMap API is temporarily rate-limited. Please wait about ${retryAfterSeconds} seconds and try again.`,
      429,
      'UPSTREAM_RATE_LIMITED',
      undefined,
      retryAfterSeconds
    );
  }

  const url = new URL(baseUrl);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  url.searchParams.set('appid', apiKey);

  let lastError: AppError | null = null;

  for (let attempt = 0; attempt <= MAX_UPSTREAM_RETRIES; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      if (response.ok) {
        setProductCapability(product, 'available');
        return (await response.json()) as T;
      }

      // Safely read sanitized upstream message (never contains our key)
      let providerMessage = '';
      try {
        const errBody = (await response.json()) as { message?: string };
        if (typeof errBody?.message === 'string') {
          providerMessage = errBody.message.slice(0, 180);
        }
      } catch {
        // Ignore non-JSON error bodies
      }

      // HTTP 401 / 403: Invalid key, unactivated key, or product not included in account subscription
      if (response.status === 401 || response.status === 403) {
        const isSubscriptionProduct = product === 'oneCall3' || product === 'forecast5Day3Hour';
        setProductCapability(
          product,
          isSubscriptionProduct ? 'unavailable' : 'unauthorized',
          providerMessage || `HTTP ${response.status}`
        );
        throw new AppError(
          isSubscriptionProduct
            ? `OpenWeatherMap ${product} endpoint is not included in the current API subscription.`
            : 'OpenWeatherMap rejected the server API key (HTTP 401). Verify WEATHER_API_KEY and ensure the key is activated.',
          401,
          isSubscriptionProduct ? 'OPENWEATHER_SUBSCRIPTION_REQUIRED' : 'OPENWEATHER_AUTH_ERROR'
        );
      }

      // HTTP 404: City/resource not found
      if (response.status === 404) {
        throw new AppError(
          providerMessage || 'Requested location was not found by OpenWeatherMap.',
          404,
          'CITY_NOT_FOUND'
        );
      }

      // HTTP 429: Rate limit exceeded
      if (response.status === 429) {
        const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
        const cooldown = retryAfterMs ?? DEFAULT_RATE_LIMIT_COOLDOWN_MS;
        setProductCapability(product, 'rate_limited', 'HTTP 429');

        if (
          attempt >= MAX_UPSTREAM_RETRIES ||
          (retryAfterMs !== null && retryAfterMs > MAX_INLINE_RETRY_WAIT_MS)
        ) {
          setCooldown(product, cooldown);
          const retrySec = Math.max(1, Math.ceil(cooldown / 1000));
          throw new AppError(
            `OpenWeatherMap API rate limit reached. Please wait about ${retrySec} seconds and try again.`,
            429,
            'UPSTREAM_RATE_LIMITED',
            undefined,
            retrySec
          );
        }

        const waitMs = Math.min(
          MAX_INLINE_RETRY_WAIT_MS,
          retryAfterMs !== null
            ? Math.max(retryAfterMs, 500)
            : Math.round(BASE_BACKOFF_MS * 2 ** attempt + Math.random() * 250)
        );
        await sleep(waitMs);
        continue;
      }

      // HTTP 5xx: Transient upstream server errors — retry with backoff
      if (response.status >= 500 && response.status < 600) {
        lastError = new AppError(
          `OpenWeatherMap is temporarily experiencing a server error (HTTP ${response.status}). Please try again shortly.`,
          502,
          'UPSTREAM_HTTP_ERROR'
        );
        if (attempt < MAX_UPSTREAM_RETRIES) {
          const waitMs = Math.min(
            MAX_INLINE_RETRY_WAIT_MS,
            Math.round(BASE_BACKOFF_MS * 2 ** attempt + Math.random() * 250)
          );
          await sleep(waitMs);
          continue;
        }
        throw lastError;
      }

      throw new AppError(
        `OpenWeatherMap returned an unexpected response (HTTP ${response.status}).`,
        502,
        'UPSTREAM_HTTP_ERROR'
      );
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        lastError = new AppError(
          'OpenWeatherMap request timed out. Please try again.',
          504,
          'UPSTREAM_TIMEOUT'
        );
      } else {
        lastError = new AppError(
          'Unable to reach OpenWeatherMap weather service.',
          502,
          'UPSTREAM_NETWORK_ERROR'
        );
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

  throw lastError ?? new AppError('Unable to reach OpenWeatherMap weather service.', 502, 'UPSTREAM_NETWORK_ERROR');
}

function applyLocationOverlay(
  result: OpenWeatherCurrentResult,
  knownLocation: Partial<ResolvedLocation> | undefined,
  cacheInfo: WeatherCacheInfo
): OpenWeatherCurrentResult {
  return {
    ...result,
    location: {
      ...result.location,
      ...(knownLocation?.name ? { name: knownLocation.name } : {}),
      ...(knownLocation?.country && knownLocation.country !== 'Unknown'
        ? { country: knownLocation.country }
        : {}),
      ...(knownLocation?.admin1 ? { admin1: knownLocation.admin1 } : {}),
      ...(knownLocation?.countryCode ? { countryCode: knownLocation.countryCode } : {}),
    },
    cacheInfo,
  };
}

interface RawOwmCurrentResponse {
  coord?: { lon: number; lat: number };
  weather?: Array<{ id: number; main: string; description: string; icon: string }>;
  main?: {
    temp?: number;
    feels_like?: number;
    temp_min?: number;
    temp_max?: number;
    pressure?: number;
    humidity?: number;
  };
  visibility?: number;
  wind?: { speed?: number; deg?: number; gust?: number };
  clouds?: { all?: number };
  rain?: { '1h'?: number; '3h'?: number };
  snow?: { '1h'?: number; '3h'?: number };
  dt?: number;
  sys?: { country?: string; sunrise?: number; sunset?: number };
  timezone?: number;
  name?: string;
}

/**
 * Fetches live current weather from OpenWeatherMap Current Weather API 2.5.
 * Includes server-side caching, 60s force-refresh protection, stale fallback, and request deduplication.
 */
export async function fetchOpenWeatherCurrent(
  lat: number,
  lon: number,
  knownLocation?: Partial<ResolvedLocation>,
  forceFresh = false
): Promise<OpenWeatherCurrentResult> {
  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const now = Date.now();
  const cached = currentCache.get(cacheKey);
  const hasUsableStale = Boolean(cached && now < cached.staleExpiresAt);

  if (!forceFresh && cached && now < cached.freshExpiresAt) {
    return applyLocationOverlay(cached.data, knownLocation, { cached: true, stale: false });
  }

  if (forceFresh && cached && now - cached.cachedAt < MIN_FORCE_REFRESH_INTERVAL_MS) {
    return applyLocationOverlay(cached.data, knownLocation, { cached: true, stale: false });
  }

  if (hasUsableStale && cached && getCooldownRemainingMs('currentWeather') > 0) {
    return applyLocationOverlay(cached.data, knownLocation, {
      cached: true,
      stale: true,
      notice: 'OpenWeatherMap is temporarily rate-limited. Showing recent cached weather.',
    });
  }

  const existingInFlight = inFlightCurrent.get(cacheKey);
  if (existingInFlight) {
    const shared = await existingInFlight;
    return applyLocationOverlay(shared, knownLocation, shared.cacheInfo);
  }

  const fetchPromise = (async (): Promise<OpenWeatherCurrentResult> => {
    try {
      const raw = await fetchOpenWeatherJson<RawOwmCurrentResponse>(
        OWM_CURRENT_URL,
        {
          lat: String(lat),
          lon: String(lon),
          units: 'metric',
        },
        'currentWeather'
      );

      if (!raw.main || typeof raw.main.temp !== 'number') {
        throw new AppError(
          'OpenWeatherMap returned an incomplete current weather payload.',
          502,
          'INCOMPLETE_DATA'
        );
      }

      const utcOffsetSeconds = typeof raw.timezone === 'number' ? raw.timezone : 0;
      const tzLabel = formatUtcOffsetLabel(utcOffsetSeconds);
      const dtSec = typeof raw.dt === 'number' ? raw.dt : Math.floor(Date.now() / 1000);
      const sunriseSec = raw.sys?.sunrise;
      const sunsetSec = raw.sys?.sunset;

      const isDay =
        typeof sunriseSec === 'number' && typeof sunsetSec === 'number'
          ? dtSec >= sunriseSec && dtSec < sunsetSec
            ? 1
            : 0
          : raw.weather?.[0]?.icon?.endsWith('n')
            ? 0
            : 1;

      const cloudCover = typeof raw.clouds?.all === 'number' ? raw.clouds.all : null;
      const weatherCode = mapOpenWeatherIdToWmoCode(raw.weather?.[0]?.id, cloudCover ?? undefined);
      const rainMm = typeof raw.rain?.['1h'] === 'number' ? raw.rain['1h'] : 0;
      const snowMm = typeof raw.snow?.['1h'] === 'number' ? raw.snow['1h'] : 0;
      const totalPrecip = Number((rainMm + snowMm).toFixed(2));

      const countryCode = raw.sys?.country || knownLocation?.countryCode;
      const resolvedLocation: ResolvedLocation = {
        name: knownLocation?.name || raw.name || `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`,
        admin1: knownLocation?.admin1,
        country:
          knownLocation?.country && knownLocation.country !== 'Unknown'
            ? knownLocation.country
            : expandCountryCode(countryCode),
        countryCode,
        latitude: lat,
        longitude: lon,
        timezone: tzLabel.timezone,
      };

      const currentData: NormalizedWeatherBundle['current'] = {
        time: epochToLocalIso(dtSec, utcOffsetSeconds) || new Date().toISOString().slice(0, 16),
        temperature: raw.main.temp,
        apparentTemperature:
          typeof raw.main.feels_like === 'number' ? raw.main.feels_like : raw.main.temp,
        humidity: typeof raw.main.humidity === 'number' ? raw.main.humidity : null,
        isDay,
        precipitation: totalPrecip,
        rain: rainMm,
        showers: null,
        snowfall: snowMm,
        weatherCode,
        cloudCover,
        surfacePressure: typeof raw.main.pressure === 'number' ? raw.main.pressure : null,
        windSpeed: metersPerSecToKmh(raw.wind?.speed),
        windDirection: typeof raw.wind?.deg === 'number' ? raw.wind.deg : null,
        windGusts: metersPerSecToKmh(raw.wind?.gust),
        visibility: typeof raw.visibility === 'number' ? raw.visibility : null,
        uvIndex: null, // Not included in OWM 2.5 Current Weather API (populated from forecast if available)
        precipitationProbability: null,
        todayHigh: typeof raw.main.temp_max === 'number' ? raw.main.temp_max : null,
        todayLow: typeof raw.main.temp_min === 'number' ? raw.main.temp_min : null,
        sunrise: epochToLocalIso(sunriseSec, utcOffsetSeconds),
        sunset: epochToLocalIso(sunsetSec, utcOffsetSeconds),
      };

      const result: OpenWeatherCurrentResult = {
        location: resolvedLocation,
        timezone: tzLabel.timezone,
        timezoneAbbreviation: tzLabel.abbreviation,
        utcOffsetSeconds,
        fetchedAt: new Date().toISOString(),
        current: currentData,
        alerts: buildLiveAlerts(currentData),
        cacheInfo: { cached: false, stale: false },
      };

      const savedAt = Date.now();
      pruneCache(currentCache, MAX_CACHE_ENTRIES);
      currentCache.set(cacheKey, {
        cachedAt: savedAt,
        freshExpiresAt: savedAt + CURRENT_FRESH_TTL_MS,
        staleExpiresAt: savedAt + CURRENT_STALE_TTL_MS,
        data: result,
      });

      return result;
    } catch (err) {
      const stale = currentCache.get(cacheKey);
      if (stale && Date.now() < stale.staleExpiresAt) {
        return applyLocationOverlay(stale.data, knownLocation, {
          cached: true,
          stale: true,
          notice:
            err instanceof AppError && err.statusCode === 429
              ? 'OpenWeatherMap is temporarily rate-limited. Showing recent cached weather.'
              : 'OpenWeatherMap is temporarily unreachable. Showing recent cached weather.',
        });
      }
      throw err;
    }
  })().finally(() => {
    inFlightCurrent.delete(cacheKey);
  });

  inFlightCurrent.set(cacheKey, fetchPromise);
  return fetchPromise;
}

interface RawOwmForecast25Response {
  city?: {
    timezone?: number;
    sunrise?: number;
    sunset?: number;
  };
  list?: Array<{
    dt: number;
    main?: {
      temp?: number;
      feels_like?: number;
      temp_min?: number;
      temp_max?: number;
      humidity?: number;
    };
    weather?: Array<{ id: number; main: string; description: string; icon: string }>;
    clouds?: { all?: number };
    wind?: { speed?: number; deg?: number; gust?: number };
    visibility?: number;
    pop?: number;
    rain?: { '3h'?: number };
    snow?: { '3h'?: number };
    sys?: { pod?: 'd' | 'n' };
  }>;
}

/**
 * Fetches real 5-day / 3-hour forecast from OpenWeatherMap 2.5 Forecast API (included on standard free tier).
 * Does NOT invent or interpolate missing hours/days — uses only actual provider intervals and daily aggregates.
 */
export async function fetchOpenWeatherForecast25(
  lat: number,
  lon: number,
  forceFresh = false
): Promise<OpenWeatherForecastPayload | null> {
  const cap = getProductCapability('forecast5Day3Hour');
  if (cap === 'unconfigured' || cap === 'unavailable' || cap === 'unauthorized') {
    return null;
  }

  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const now = Date.now();
  const cached = forecast25Cache.get(cacheKey);

  if (!forceFresh && cached && now < cached.freshExpiresAt) {
    return { ...cached.data, cacheInfo: { cached: true, stale: false } };
  }
  if (forceFresh && cached && now - cached.cachedAt < MIN_FORCE_REFRESH_INTERVAL_MS) {
    return { ...cached.data, cacheInfo: { cached: true, stale: false } };
  }
  if (cached && now < cached.staleExpiresAt && getCooldownRemainingMs('forecast5Day3Hour') > 0) {
    return {
      ...cached.data,
      cacheInfo: { cached: true, stale: true },
    };
  }

  const existingInFlight = inFlightForecast25.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const fetchPromise = (async (): Promise<OpenWeatherForecastPayload> => {
    try {
      const raw = await fetchOpenWeatherJson<RawOwmForecast25Response>(
        OWM_FORECAST_25_URL,
        {
          lat: String(lat),
          lon: String(lon),
          units: 'metric',
        },
        'forecast5Day3Hour'
      );

      const list = Array.isArray(raw.list) ? raw.list : [];
      const utcOffsetSeconds = typeof raw.city?.timezone === 'number' ? raw.city.timezone : 0;
      const tzLabel = formatUtcOffsetLabel(utcOffsetSeconds);
      const sunriseIso = epochToLocalIso(raw.city?.sunrise, utcOffsetSeconds);
      const sunsetIso = epochToLocalIso(raw.city?.sunset, utcOffsetSeconds);

      // Next 8 real 3-hour slots (= 24 hours) for hourly strip & Chart.js telemetry curves
      const hourly: HourlyPoint[] = list.slice(0, 8).map((slot) => {
        const rain3h = typeof slot.rain?.['3h'] === 'number' ? slot.rain['3h'] : 0;
        const snow3h = typeof slot.snow?.['3h'] === 'number' ? slot.snow['3h'] : 0;
        const precip = Number((rain3h + snow3h).toFixed(2));
        const popPct = typeof slot.pop === 'number' ? Math.round(slot.pop * 100) : null;
        return {
          time: epochToLocalIso(slot.dt, utcOffsetSeconds) || new Date(slot.dt * 1000).toISOString().slice(0, 16),
          temperature: typeof slot.main?.temp === 'number' ? slot.main.temp : null,
          apparentTemperature:
            typeof slot.main?.feels_like === 'number' ? slot.main.feels_like : null,
          humidity: typeof slot.main?.humidity === 'number' ? slot.main.humidity : null,
          precipitationProbability: popPct,
          precipitation: precip,
          weatherCode: mapOpenWeatherIdToWmoCode(slot.weather?.[0]?.id, slot.clouds?.all),
          visibility: typeof slot.visibility === 'number' ? slot.visibility : null,
          windSpeed: metersPerSecToKmh(slot.wind?.speed),
          windGusts: metersPerSecToKmh(slot.wind?.gust),
          uvIndex: null,
          isDay: slot.sys?.pod === 'n' ? 0 : 1,
        };
      });

      // Aggregate real daily outlook across the available dates (up to 5-6 days from 40 x 3-hour slots)
      const byDate = new Map<
        string,
        {
          tempsMax: number[];
          tempsMin: number[];
          pops: number[];
          winds: number[];
          precipSum: number;
          representativeCode: number;
          representativeHourDist: number;
        }
      >();

      for (const slot of list) {
        const dateKey = epochToLocalDate(slot.dt, utcOffsetSeconds);
        const localHour = new Date((slot.dt + utcOffsetSeconds) * 1000).getUTCHours();
        const distFromMidday = Math.abs(localHour - 12);
        const code = mapOpenWeatherIdToWmoCode(slot.weather?.[0]?.id, slot.clouds?.all);
        const rain3h = typeof slot.rain?.['3h'] === 'number' ? slot.rain['3h'] : 0;
        const snow3h = typeof slot.snow?.['3h'] === 'number' ? slot.snow['3h'] : 0;
        const windKmh = metersPerSecToKmh(slot.wind?.speed);
        const popPct = typeof slot.pop === 'number' ? Math.round(slot.pop * 100) : null;

        let bucket = byDate.get(dateKey);
        if (!bucket) {
          bucket = {
            tempsMax: [],
            tempsMin: [],
            pops: [],
            winds: [],
            precipSum: 0,
            representativeCode: code,
            representativeHourDist: distFromMidday,
          };
          byDate.set(dateKey, bucket);
        }

        if (typeof slot.main?.temp_max === 'number') bucket.tempsMax.push(slot.main.temp_max);
        else if (typeof slot.main?.temp === 'number') bucket.tempsMax.push(slot.main.temp);

        if (typeof slot.main?.temp_min === 'number') bucket.tempsMin.push(slot.main.temp_min);
        else if (typeof slot.main?.temp === 'number') bucket.tempsMin.push(slot.main.temp);

        if (popPct !== null) bucket.pops.push(popPct);
        if (windKmh !== null) bucket.winds.push(windKmh);
        bucket.precipSum += rain3h + snow3h;

        if (distFromMidday < bucket.representativeHourDist) {
          bucket.representativeHourDist = distFromMidday;
          bucket.representativeCode = code;
        }
      }

      const daily: DailyPoint[] = Array.from(byDate.entries()).map(([date, agg], idx) => ({
        date,
        weatherCode: agg.representativeCode,
        tempMax: agg.tempsMax.length > 0 ? Math.max(...agg.tempsMax) : null,
        tempMin: agg.tempsMin.length > 0 ? Math.min(...agg.tempsMin) : null,
        sunrise: idx === 0 ? sunriseIso : null,
        sunset: idx === 0 ? sunsetIso : null,
        uvIndexMax: null,
        precipitationSum: Number(agg.precipSum.toFixed(2)),
        precipitationProbabilityMax: agg.pops.length > 0 ? Math.max(...agg.pops) : null,
        windSpeedMax: agg.winds.length > 0 ? Math.max(...agg.winds) : null,
      }));

      const payload: OpenWeatherForecastPayload = {
        timezone: tzLabel.timezone,
        timezoneAbbreviation: tzLabel.abbreviation,
        utcOffsetSeconds,
        hourly,
        daily,
        todayHigh: daily[0]?.tempMax ?? null,
        todayLow: daily[0]?.tempMin ?? null,
        uvIndex: null,
        precipitationProbability:
          hourly[0]?.precipitationProbability ?? daily[0]?.precipitationProbabilityMax ?? null,
        product: 'forecast-2.5',
        cacheInfo: { cached: false, stale: false },
      };

      const savedAt = Date.now();
      pruneCache(forecast25Cache, MAX_CACHE_ENTRIES);
      forecast25Cache.set(cacheKey, {
        cachedAt: savedAt,
        freshExpiresAt: savedAt + FORECAST_FRESH_TTL_MS,
        staleExpiresAt: savedAt + FORECAST_STALE_TTL_MS,
        data: payload,
      });

      return payload;
    } catch (err) {
      const stale = forecast25Cache.get(cacheKey);
      if (stale && Date.now() < stale.staleExpiresAt) {
        return { ...stale.data, cacheInfo: { cached: true, stale: true } };
      }
      throw err;
    }
  })().finally(() => {
    inFlightForecast25.delete(cacheKey);
  });

  inFlightForecast25.set(cacheKey, fetchPromise);
  try {
    return await fetchPromise;
  } catch (err) {
    if (err instanceof AppError && (err.statusCode === 401 || err.statusCode === 403)) {
      return null;
    }
    throw err;
  }
}

interface RawOwmOneCall3Response {
  timezone?: string;
  timezone_offset?: number;
  current?: { uvi?: number };
  hourly?: Array<{
    dt: number;
    temp?: number;
    feels_like?: number;
    humidity?: number;
    pop?: number;
    rain?: { '1h'?: number };
    snow?: { '1h'?: number };
    weather?: Array<{ id: number }>;
    clouds?: number;
    visibility?: number;
    wind_speed?: number;
    wind_gust?: number;
    uvi?: number;
  }>;
  daily?: Array<{
    dt: number;
    sunrise?: number;
    sunset?: number;
    temp?: { max?: number; min?: number };
    weather?: Array<{ id: number }>;
    clouds?: number;
    uvi?: number;
    rain?: number;
    snow?: number;
    pop?: number;
    wind_speed?: number;
  }>;
}

/**
 * Dynamically probes OpenWeatherMap One Call API 3.0 ONLY if not already marked unavailable.
 * Never assumes One Call 3.0 is subscribed: HTTP 401/403 gracefully caches `unavailable` and returns null.
 */
export async function fetchOpenWeatherOneCall3IfSubscribed(
  lat: number,
  lon: number,
  forceFresh = false
): Promise<OpenWeatherForecastPayload | null> {
  const cap = getProductCapability('oneCall3');
  if (cap === 'unconfigured' || cap === 'unavailable' || cap === 'unauthorized') {
    return null;
  }

  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const now = Date.now();
  const cached = oneCallCache.get(cacheKey);

  if (!forceFresh && cached && now < cached.freshExpiresAt) {
    return { ...cached.data, cacheInfo: { cached: true, stale: false } };
  }
  if (forceFresh && cached && now - cached.cachedAt < MIN_FORCE_REFRESH_INTERVAL_MS) {
    return { ...cached.data, cacheInfo: { cached: true, stale: false } };
  }
  if (cached && now < cached.staleExpiresAt && getCooldownRemainingMs('oneCall3') > 0) {
    return { ...cached.data, cacheInfo: { cached: true, stale: true } };
  }

  const existingInFlight = inFlightOneCall.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const fetchPromise = (async (): Promise<OpenWeatherForecastPayload> => {
    const raw = await fetchOpenWeatherJson<RawOwmOneCall3Response>(
      OWM_ONECALL_30_URL,
      {
        lat: String(lat),
        lon: String(lon),
        units: 'metric',
        exclude: 'minutely,alerts',
      },
      'oneCall3'
    );

    const utcOffsetSeconds = typeof raw.timezone_offset === 'number' ? raw.timezone_offset : 0;
    const tzLabel = formatUtcOffsetLabel(utcOffsetSeconds);
    const todaySunrise = raw.daily?.[0]?.sunrise;
    const todaySunset = raw.daily?.[0]?.sunset;

    const hourly: HourlyPoint[] = (raw.hourly || []).slice(0, 24).map((h) => {
      const rain1h = typeof h.rain?.['1h'] === 'number' ? h.rain['1h'] : 0;
      const snow1h = typeof h.snow?.['1h'] === 'number' ? h.snow['1h'] : 0;
      const isDay =
        typeof todaySunrise === 'number' && typeof todaySunset === 'number'
          ? (() => {
              const secOfDay = ((h.dt + utcOffsetSeconds) % 86400 + 86400) % 86400;
              const srOfDay = ((todaySunrise + utcOffsetSeconds) % 86400 + 86400) % 86400;
              const ssOfDay = ((todaySunset + utcOffsetSeconds) % 86400 + 86400) % 86400;
              return secOfDay >= srOfDay && secOfDay < ssOfDay ? 1 : 0;
            })()
          : 1;
      return {
        time: epochToLocalIso(h.dt, utcOffsetSeconds) || new Date(h.dt * 1000).toISOString().slice(0, 16),
        temperature: typeof h.temp === 'number' ? h.temp : null,
        apparentTemperature: typeof h.feels_like === 'number' ? h.feels_like : null,
        humidity: typeof h.humidity === 'number' ? h.humidity : null,
        precipitationProbability: typeof h.pop === 'number' ? Math.round(h.pop * 100) : null,
        precipitation: Number((rain1h + snow1h).toFixed(2)),
        weatherCode: mapOpenWeatherIdToWmoCode(h.weather?.[0]?.id, h.clouds),
        visibility: typeof h.visibility === 'number' ? h.visibility : null,
        windSpeed: metersPerSecToKmh(h.wind_speed),
        windGusts: metersPerSecToKmh(h.wind_gust),
        uvIndex: typeof h.uvi === 'number' ? h.uvi : null,
        isDay,
      };
    });

    const daily: DailyPoint[] = (raw.daily || []).slice(0, 7).map((d) => ({
      date: epochToLocalDate(d.dt, utcOffsetSeconds),
      weatherCode: mapOpenWeatherIdToWmoCode(d.weather?.[0]?.id, d.clouds),
      tempMax: typeof d.temp?.max === 'number' ? d.temp.max : null,
      tempMin: typeof d.temp?.min === 'number' ? d.temp.min : null,
      sunrise: epochToLocalIso(d.sunrise, utcOffsetSeconds),
      sunset: epochToLocalIso(d.sunset, utcOffsetSeconds),
      uvIndexMax: typeof d.uvi === 'number' ? d.uvi : null,
      precipitationSum: Number(((d.rain ?? 0) + (d.snow ?? 0)).toFixed(2)),
      precipitationProbabilityMax: typeof d.pop === 'number' ? Math.round(d.pop * 100) : null,
      windSpeedMax: metersPerSecToKmh(d.wind_speed),
    }));

    const payload: OpenWeatherForecastPayload = {
      timezone: raw.timezone || tzLabel.timezone,
      timezoneAbbreviation: tzLabel.abbreviation,
      utcOffsetSeconds,
      hourly,
      daily,
      todayHigh: daily[0]?.tempMax ?? null,
      todayLow: daily[0]?.tempMin ?? null,
      uvIndex: typeof raw.current?.uvi === 'number' ? raw.current.uvi : hourly[0]?.uvIndex ?? null,
      precipitationProbability:
        hourly[0]?.precipitationProbability ?? daily[0]?.precipitationProbabilityMax ?? null,
      product: 'onecall-3.0',
      cacheInfo: { cached: false, stale: false },
    };

    const savedAt = Date.now();
    pruneCache(oneCallCache, MAX_CACHE_ENTRIES);
    oneCallCache.set(cacheKey, {
      cachedAt: savedAt,
      freshExpiresAt: savedAt + FORECAST_FRESH_TTL_MS,
      staleExpiresAt: savedAt + FORECAST_STALE_TTL_MS,
      data: payload,
    });

    return payload;
  })().finally(() => {
    inFlightOneCall.delete(cacheKey);
  });

  inFlightOneCall.set(cacheKey, fetchPromise);
  try {
    return await fetchPromise;
  } catch (err) {
    if (err instanceof AppError && (err.statusCode === 401 || err.statusCode === 403)) {
      return null;
    }
    const stale = oneCallCache.get(cacheKey);
    if (stale && Date.now() < stale.staleExpiresAt) {
      return { ...stale.data, cacheInfo: { cached: true, stale: true } };
    }
    throw err;
  }
}

interface RawOwmGeoItem {
  name: string;
  lat: number;
  lon: number;
  country?: string;
  state?: string;
}

/**
 * Direct city search via OpenWeatherMap Geocoding API 1.0 (cached 24h & deduplicated).
 */
export async function searchCitiesWithOpenWeather(
  query: string,
  limit = 6
): Promise<ResolvedLocation[]> {
  const cleaned = query.trim();
  if (cleaned.length < 2 || cleaned.length > 100) {
    throw new AppError('Search query must be between 2 and 100 characters.', 400, 'INVALID_QUERY');
  }

  const clampedLimit = Math.min(Math.max(Math.round(limit), 1), 5); // OWM geo/1.0 max limit is 5
  const cacheKey = `${cleaned.toLowerCase()}:${clampedLimit}`;
  const now = Date.now();
  const cached = geocodeCache.get(cacheKey);

  if (cached && now < cached.freshExpiresAt) {
    return cached.data;
  }

  const existingInFlight = inFlightGeocode.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  if (cached && now < cached.staleExpiresAt && getCooldownRemainingMs('geocoding') > 0) {
    return cached.data;
  }

  const fetchPromise = (async (): Promise<ResolvedLocation[]> => {
    try {
      const items = await fetchOpenWeatherJson<RawOwmGeoItem[]>(
        OWM_GEO_DIRECT_URL,
        {
          q: cleaned,
          limit: String(clampedLimit),
        },
        'geocoding'
      );

      const results: ResolvedLocation[] = (Array.isArray(items) ? items : []).map((item) => ({
        name: item.name,
        admin1: item.state,
        country: expandCountryCode(item.country),
        countryCode: item.country,
        latitude: item.lat,
        longitude: item.lon,
      }));

      const savedAt = Date.now();
      pruneCache(geocodeCache, MAX_GEO_CACHE_ENTRIES);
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
    inFlightGeocode.delete(cacheKey);
  });

  inFlightGeocode.set(cacheKey, fetchPromise);
  return fetchPromise;
}

/**
 * Reverse geocoding via OpenWeatherMap Geocoding API 1.0 (cached 24h & deduplicated).
 */
export async function reverseGeocodeWithOpenWeather(
  lat: number,
  lon: number
): Promise<ResolvedLocation | null> {
  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const now = Date.now();
  const cached = reverseGeocodeCache.get(cacheKey);

  if (cached && now < cached.freshExpiresAt) {
    return { ...cached.data, latitude: lat, longitude: lon };
  }

  const existingInFlight = inFlightReverseGeocode.get(cacheKey);
  if (existingInFlight) {
    const resolved = await existingInFlight;
    return { ...resolved, latitude: lat, longitude: lon };
  }

  const fetchPromise = (async (): Promise<ResolvedLocation> => {
    const items = await fetchOpenWeatherJson<RawOwmGeoItem[]>(
      OWM_GEO_REVERSE_URL,
      {
        lat: String(lat),
        lon: String(lon),
        limit: '1',
      },
      'geocoding'
    );

    const first = Array.isArray(items) ? items[0] : undefined;
    if (!first?.name) {
      throw new AppError('No reverse geocoding match from OpenWeatherMap.', 404, 'LOCATION_NOT_FOUND');
    }

    const result: ResolvedLocation = {
      name: first.name,
      admin1: first.state && first.state !== first.name ? first.state : undefined,
      country: expandCountryCode(first.country),
      countryCode: first.country,
      latitude: lat,
      longitude: lon,
    };

    const savedAt = Date.now();
    pruneCache(reverseGeocodeCache, MAX_GEO_CACHE_ENTRIES);
    reverseGeocodeCache.set(cacheKey, {
      cachedAt: savedAt,
      freshExpiresAt: savedAt + GEOCODE_FRESH_TTL_MS,
      staleExpiresAt: savedAt + GEOCODE_STALE_TTL_MS,
      data: result,
    });

    return result;
  })().finally(() => {
    inFlightReverseGeocode.delete(cacheKey);
  });

  inFlightReverseGeocode.set(cacheKey, fetchPromise);
  try {
    return await fetchPromise;
  } catch {
    return null;
  }
}
