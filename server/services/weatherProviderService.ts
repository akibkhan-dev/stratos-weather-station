import { AppError } from '../middleware/errorHandler.ts';
import {
  buildLiveAlerts,
  fetchOpenMeteoBundle,
  reverseGeocodeCoordinates as reverseGeocodeFallback,
  searchCities as searchCitiesOpenMeteo,
  type NormalizedWeatherBundle,
  type ResolvedLocation,
  type WeatherCacheInfo,
} from './openMeteoService.ts';
import {
  fetchOpenWeatherCurrent,
  fetchOpenWeatherForecast25,
  fetchOpenWeatherOneCall3IfSubscribed,
  getOpenWeatherStatus,
  isOpenWeatherConfigured,
  reverseGeocodeWithOpenWeather,
  searchCitiesWithOpenWeather,
  type OpenWeatherCurrentResult,
  type OpenWeatherForecastPayload,
} from './openWeatherService.ts';

const BUNDLE_FRESH_TTL_MS = 5 * 60 * 1000; // 5 minutes fresh combined bundle cache
const BUNDLE_STALE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours stale fallback cache
const MIN_FORCE_REFRESH_INTERVAL_MS = 60 * 1000;
const MAX_BUNDLE_CACHE_ENTRIES = 128;

export interface WeatherProviderInfo {
  primary: 'OpenWeatherMap' | 'Open-Meteo';
  current: 'OpenWeatherMap' | 'Open-Meteo';
  forecast: 'OpenWeatherMap' | 'Open-Meteo' | 'Unavailable';
  forecastProduct: 'open-meteo-7d' | 'onecall-3.0' | 'forecast-2.5' | 'none';
  fallbackUsed: boolean;
  headerValue: string;
}

export interface UnifiedWeatherBundle extends NormalizedWeatherBundle {
  provider: WeatherProviderInfo;
}

export interface UnifiedCurrentWeatherResponse {
  location: ResolvedLocation;
  timezone: string;
  timezoneAbbreviation: string;
  utcOffsetSeconds: number;
  fetchedAt: string;
  current: NormalizedWeatherBundle['current'];
  alerts: NormalizedWeatherBundle['alerts'];
  cacheInfo: WeatherCacheInfo;
  provider: WeatherProviderInfo;
}

interface BundleCacheEntry {
  cachedAt: number;
  freshExpiresAt: number;
  staleExpiresAt: number;
  data: UnifiedWeatherBundle;
}

const bundleCache = new Map<string, BundleCacheEntry>();
const inFlightBundles = new Map<string, Promise<UnifiedWeatherBundle>>();

function pruneBundleCache(): void {
  if (bundleCache.size <= MAX_BUNDLE_CACHE_ENTRIES) return;
  const now = Date.now();
  for (const [key, entry] of bundleCache.entries()) {
    if (entry.staleExpiresAt <= now) {
      bundleCache.delete(key);
    }
  }
  while (bundleCache.size > MAX_BUNDLE_CACHE_ENTRIES) {
    const oldestKey = bundleCache.keys().next().value;
    if (oldestKey === undefined) break;
    bundleCache.delete(oldestKey);
  }
}

function overlayBundleLocation(
  bundle: UnifiedWeatherBundle,
  knownLocation: Partial<ResolvedLocation> | undefined,
  cacheInfo: WeatherCacheInfo
): UnifiedWeatherBundle {
  return {
    ...bundle,
    location: {
      ...bundle.location,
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

function describeOwmFallbackReason(err: unknown): string {
  if (err instanceof AppError) {
    if (err.statusCode === 401) {
      return 'OpenWeatherMap returned HTTP 401 (verify WEATHER_API_KEY activation). Showing live Open-Meteo fallback.';
    }
    if (err.statusCode === 429) {
      return 'OpenWeatherMap is temporarily rate-limited. Showing live Open-Meteo fallback.';
    }
  }
  return 'OpenWeatherMap is temporarily unavailable. Showing live Open-Meteo fallback.';
}

function pickBestUpstreamError(primaryErr: unknown, fallbackErr: unknown): AppError {
  if (primaryErr instanceof AppError && primaryErr.statusCode === 401) {
    return primaryErr;
  }
  if (primaryErr instanceof AppError && primaryErr.statusCode === 429) {
    return primaryErr;
  }
  if (fallbackErr instanceof AppError && fallbackErr.statusCode === 429) {
    return fallbackErr;
  }
  if (primaryErr instanceof AppError) {
    return primaryErr;
  }
  if (fallbackErr instanceof AppError) {
    return fallbackErr;
  }
  return new AppError('Unable to reach live weather providers.', 502, 'UPSTREAM_NETWORK_ERROR');
}

function mergeOwmCurrentWithOpenMeteoForecast(
  owm: OpenWeatherCurrentResult,
  om: NormalizedWeatherBundle
): UnifiedWeatherBundle {
  const mergedCurrent: NormalizedWeatherBundle['current'] = {
    ...om.current,
    time: owm.current.time || om.current.time,
    temperature: owm.current.temperature ?? om.current.temperature,
    apparentTemperature: owm.current.apparentTemperature ?? om.current.apparentTemperature,
    humidity: owm.current.humidity ?? om.current.humidity,
    isDay: owm.current.isDay,
    precipitation: owm.current.precipitation ?? om.current.precipitation,
    rain: owm.current.rain ?? om.current.rain,
    snowfall: owm.current.snowfall ?? om.current.snowfall,
    weatherCode: owm.current.weatherCode,
    cloudCover: owm.current.cloudCover ?? om.current.cloudCover,
    surfacePressure: owm.current.surfacePressure ?? om.current.surfacePressure,
    windSpeed: owm.current.windSpeed ?? om.current.windSpeed,
    windDirection: owm.current.windDirection ?? om.current.windDirection,
    windGusts: owm.current.windGusts ?? om.current.windGusts,
    visibility: owm.current.visibility ?? om.current.visibility,
    // Keep Open-Meteo real UV, daily high/low, and precip probability where OWM Current 2.5 lacks them
    uvIndex: om.current.uvIndex,
    precipitationProbability: om.current.precipitationProbability,
    todayHigh: om.current.todayHigh ?? owm.current.todayHigh,
    todayLow: om.current.todayLow ?? owm.current.todayLow,
    sunrise: owm.current.sunrise ?? om.current.sunrise,
    sunset: owm.current.sunset ?? om.current.sunset,
  };

  return {
    location: {
      ...om.location,
      name: owm.location.name || om.location.name,
      country:
        owm.location.country && owm.location.country !== 'Unknown'
          ? owm.location.country
          : om.location.country,
      countryCode: owm.location.countryCode || om.location.countryCode,
      admin1: owm.location.admin1 || om.location.admin1,
      timezone: om.timezone || owm.timezone,
    },
    timezone: om.timezone || owm.timezone,
    timezoneAbbreviation: om.timezoneAbbreviation || owm.timezoneAbbreviation,
    utcOffsetSeconds: om.utcOffsetSeconds ?? owm.utcOffsetSeconds,
    fetchedAt: owm.fetchedAt,
    current: mergedCurrent,
    hourly: om.hourly,
    daily: om.daily,
    alerts: buildLiveAlerts(mergedCurrent),
    cacheInfo: {
      cached: Boolean(owm.cacheInfo.cached && om.cacheInfo?.cached),
      stale: Boolean(owm.cacheInfo.stale || om.cacheInfo?.stale),
      ...(owm.cacheInfo.notice || om.cacheInfo?.notice
        ? { notice: owm.cacheInfo.notice || om.cacheInfo?.notice }
        : {}),
    },
    provider: {
      primary: 'OpenWeatherMap',
      current: 'OpenWeatherMap',
      forecast: 'Open-Meteo',
      forecastProduct: 'open-meteo-7d',
      fallbackUsed: false,
      headerValue: 'openweathermap+open-meteo',
    },
  };
}

function mergeOwmCurrentWithOwmForecast(
  owm: OpenWeatherCurrentResult,
  forecast: OpenWeatherForecastPayload | null
): UnifiedWeatherBundle {
  const mergedCurrent: NormalizedWeatherBundle['current'] = {
    ...owm.current,
    todayHigh: forecast?.todayHigh ?? owm.current.todayHigh,
    todayLow: forecast?.todayLow ?? owm.current.todayLow,
    uvIndex: forecast?.uvIndex ?? owm.current.uvIndex,
    precipitationProbability:
      forecast?.precipitationProbability ?? owm.current.precipitationProbability,
  };

  const hasForecast = Boolean(forecast && (forecast.hourly.length > 0 || forecast.daily.length > 0));
  const notice = !hasForecast
    ? 'Live current weather is powered by OpenWeatherMap. Extended hourly/daily forecast endpoints are not currently available.'
    : forecast?.product === 'forecast-2.5'
      ? 'Showing OpenWeatherMap live current weather with 5-day / 3-hour forecast outlook.'
      : owm.cacheInfo.notice;

  return {
    location: {
      ...owm.location,
      timezone: forecast?.timezone || owm.timezone,
    },
    timezone: forecast?.timezone || owm.timezone,
    timezoneAbbreviation: forecast?.timezoneAbbreviation || owm.timezoneAbbreviation,
    utcOffsetSeconds: forecast?.utcOffsetSeconds ?? owm.utcOffsetSeconds,
    fetchedAt: owm.fetchedAt,
    current: mergedCurrent,
    hourly: forecast?.hourly ?? [],
    daily: forecast?.daily ?? [],
    alerts: buildLiveAlerts(mergedCurrent),
    cacheInfo: {
      cached: Boolean(owm.cacheInfo.cached && (forecast?.cacheInfo.cached ?? true)),
      stale: Boolean(owm.cacheInfo.stale || forecast?.cacheInfo.stale),
      ...(notice ? { notice } : {}),
    },
    provider: {
      primary: 'OpenWeatherMap',
      current: 'OpenWeatherMap',
      forecast: hasForecast ? 'OpenWeatherMap' : 'Unavailable',
      forecastProduct: forecast ? forecast.product : 'none',
      fallbackUsed: false,
      headerValue: 'openweathermap',
    },
  };
}

/**
 * Fetches live current weather for `/api/weather`.
 * Uses OpenWeatherMap Current Weather API as primary when WEATHER_API_KEY is configured,
 * falling back cleanly to Open-Meteo if OpenWeatherMap is unconfigured or unreachable.
 */
export async function getCurrentWeatherData(
  lat: number,
  lon: number,
  knownLocation?: Partial<ResolvedLocation>,
  forceFresh = false
): Promise<UnifiedCurrentWeatherResponse> {
  if (!isOpenWeatherConfigured()) {
    const om = await fetchOpenMeteoBundle(lat, lon, knownLocation, forceFresh);
    return {
      location: om.location,
      timezone: om.timezone,
      timezoneAbbreviation: om.timezoneAbbreviation,
      utcOffsetSeconds: om.utcOffsetSeconds,
      fetchedAt: om.fetchedAt,
      current: om.current,
      alerts: om.alerts,
      cacheInfo: om.cacheInfo ?? { cached: false, stale: false },
      provider: {
        primary: 'Open-Meteo',
        current: 'Open-Meteo',
        forecast: 'Open-Meteo',
        forecastProduct: 'open-meteo-7d',
        fallbackUsed: false,
        headerValue: 'open-meteo',
      },
    };
  }

  try {
    const owm = await fetchOpenWeatherCurrent(lat, lon, knownLocation, forceFresh);
    return {
      ...owm,
      provider: {
        primary: 'OpenWeatherMap',
        current: 'OpenWeatherMap',
        forecast: 'Unavailable',
        forecastProduct: 'none',
        fallbackUsed: false,
        headerValue: 'openweathermap',
      },
    };
  } catch (owmErr) {
    // Fallback to Open-Meteo when OWM fails (401/429/5xx/network)
    try {
      const om = await fetchOpenMeteoBundle(lat, lon, knownLocation, forceFresh);
      return {
        location: om.location,
        timezone: om.timezone,
        timezoneAbbreviation: om.timezoneAbbreviation,
        utcOffsetSeconds: om.utcOffsetSeconds,
        fetchedAt: om.fetchedAt,
        current: om.current,
        alerts: om.alerts,
        cacheInfo: {
          cached: Boolean(om.cacheInfo?.cached),
          stale: Boolean(om.cacheInfo?.stale),
          notice: describeOwmFallbackReason(owmErr),
        },
        provider: {
          primary: 'OpenWeatherMap',
          current: 'Open-Meteo',
          forecast: 'Open-Meteo',
          forecastProduct: 'open-meteo-7d',
          fallbackUsed: true,
          headerValue: 'open-meteo-fallback',
        },
      };
    } catch (omErr) {
      throw pickBestUpstreamError(owmErr, omErr);
    }
  }
}

/**
 * Fetches full weather bundle (current + hourly + daily + alerts) for `/api/forecast`.
 * Uses OpenWeatherMap Current Weather API as primary, enriched with Open-Meteo 24h/7d forecast,
 * and falls back automatically to subscription-verified OpenWeatherMap forecast endpoints
 * (One Call 3.0 if subscribed, or 5-day / 3-hour Forecast 2.5) if Open-Meteo is rate-limited.
 */
export async function getForecastWeatherBundle(
  lat: number,
  lon: number,
  knownLocation?: Partial<ResolvedLocation>,
  forceFresh = false
): Promise<UnifiedWeatherBundle> {
  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}:${isOpenWeatherConfigured() ? 'owm' : 'om'}`;
  const now = Date.now();
  const cached = bundleCache.get(cacheKey);

  if (!forceFresh && cached && now < cached.freshExpiresAt) {
    return overlayBundleLocation(cached.data, knownLocation, {
      cached: true,
      stale: false,
      ...(cached.data.cacheInfo?.notice ? { notice: cached.data.cacheInfo.notice } : {}),
    });
  }

  if (forceFresh && cached && now - cached.cachedAt < MIN_FORCE_REFRESH_INTERVAL_MS) {
    return overlayBundleLocation(cached.data, knownLocation, {
      cached: true,
      stale: false,
      ...(cached.data.cacheInfo?.notice ? { notice: cached.data.cacheInfo.notice } : {}),
    });
  }

  const existingInFlight = inFlightBundles.get(cacheKey);
  if (existingInFlight) {
    const shared = await existingInFlight;
    return overlayBundleLocation(
      shared,
      knownLocation,
      shared.cacheInfo ?? { cached: false, stale: false }
    );
  }

  const fetchPromise = (async (): Promise<UnifiedWeatherBundle> => {
    try {
      let bundle: UnifiedWeatherBundle;

      if (!isOpenWeatherConfigured()) {
        const om = await fetchOpenMeteoBundle(lat, lon, knownLocation, forceFresh);
        bundle = {
          ...om,
          provider: {
            primary: 'Open-Meteo',
            current: 'Open-Meteo',
            forecast: 'Open-Meteo',
            forecastProduct: 'open-meteo-7d',
            fallbackUsed: false,
            headerValue: 'open-meteo',
          },
        };
      } else {
        const [owmRes, omRes] = await Promise.allSettled([
          fetchOpenWeatherCurrent(lat, lon, knownLocation, forceFresh),
          fetchOpenMeteoBundle(lat, lon, knownLocation, forceFresh),
        ]);

        if (owmRes.status === 'fulfilled' && omRes.status === 'fulfilled') {
          bundle = mergeOwmCurrentWithOpenMeteoForecast(owmRes.value, omRes.value);
        } else if (owmRes.status === 'fulfilled' && omRes.status === 'rejected') {
          // Open-Meteo failed (e.g. Render shared-IP HTTP 429) — verify available OWM forecast products without assuming paid tiers
          let owmForecast: OpenWeatherForecastPayload | null = null;
          try {
            owmForecast = await fetchOpenWeatherOneCall3IfSubscribed(lat, lon, forceFresh);
          } catch {
            owmForecast = null;
          }

          if (!owmForecast) {
            try {
              owmForecast = await fetchOpenWeatherForecast25(lat, lon, forceFresh);
            } catch {
              owmForecast = null;
            }
          }

          bundle = mergeOwmCurrentWithOwmForecast(owmRes.value, owmForecast);
        } else if (owmRes.status === 'rejected' && omRes.status === 'fulfilled') {
          const om = omRes.value;
          bundle = {
            ...om,
            cacheInfo: {
              cached: Boolean(om.cacheInfo?.cached),
              stale: Boolean(om.cacheInfo?.stale),
              notice: describeOwmFallbackReason(owmRes.reason),
            },
            provider: {
              primary: 'OpenWeatherMap',
              current: 'Open-Meteo',
              forecast: 'Open-Meteo',
              forecastProduct: 'open-meteo-7d',
              fallbackUsed: true,
              headerValue: 'open-meteo-fallback',
            },
          };
        } else {
          throw pickBestUpstreamError(
            owmRes.status === 'rejected' ? owmRes.reason : null,
            omRes.status === 'rejected' ? omRes.reason : null
          );
        }
      }

      const savedAt = Date.now();
      pruneBundleCache();
      bundleCache.set(cacheKey, {
        cachedAt: savedAt,
        freshExpiresAt: savedAt + BUNDLE_FRESH_TTL_MS,
        staleExpiresAt: savedAt + BUNDLE_STALE_TTL_MS,
        data: bundle,
      });

      return bundle;
    } catch (err) {
      const stale = bundleCache.get(cacheKey);
      if (stale && Date.now() < stale.staleExpiresAt) {
        return overlayBundleLocation(stale.data, knownLocation, {
          cached: true,
          stale: true,
          notice:
            err instanceof AppError && err.statusCode === 429
              ? 'Weather providers are temporarily rate-limited. Showing recent cached weather.'
              : 'Live weather providers are temporarily unreachable. Showing recent cached weather.',
        });
      }
      throw err;
    }
  })().finally(() => {
    inFlightBundles.delete(cacheKey);
  });

  inFlightBundles.set(cacheKey, fetchPromise);
  return fetchPromise;
}

/**
 * Searches global cities using OpenWeatherMap Direct Geocoding 1.0 when WEATHER_API_KEY is set,
 * falling back to Open-Meteo Geocoding API seamlessly.
 */
export async function searchWeatherCities(
  query: string,
  limit = 6
): Promise<ResolvedLocation[]> {
  if (!isOpenWeatherConfigured()) {
    return searchCitiesOpenMeteo(query, limit);
  }

  try {
    const owmResults = await searchCitiesWithOpenWeather(query, limit);
    if (owmResults.length > 0) {
      return owmResults;
    }
    // If OWM geocoder returns empty, cross-check Open-Meteo geocoder for smaller localities
    return await searchCitiesOpenMeteo(query, limit).catch(() => owmResults);
  } catch (owmErr) {
    try {
      return await searchCitiesOpenMeteo(query, limit);
    } catch (omErr) {
      throw pickBestUpstreamError(owmErr, omErr);
    }
  }
}

/**
 * Resolves GPS coordinates into a readable city/country using OpenWeatherMap Reverse Geocoding 1.0
 * first when WEATHER_API_KEY is set, falling back to BigDataCloud / Nominatim.
 */
export async function reverseGeocodeWeatherLocation(
  lat: number,
  lon: number
): Promise<ResolvedLocation> {
  if (isOpenWeatherConfigured()) {
    const owmLocation = await reverseGeocodeWithOpenWeather(lat, lon);
    if (owmLocation) {
      return owmLocation;
    }
  }
  return reverseGeocodeFallback(lat, lon);
}

/**
 * Non-secret upstream provider diagnostics for `/api/health`.
 */
export function getUpstreamDiagnostics() {
  const owm = getOpenWeatherStatus();
  return {
    primaryProvider: owm.configured
      ? 'OpenWeatherMap Current Weather API 2.5'
      : 'Open-Meteo (fallback — WEATHER_API_KEY not configured)',
    forecastProvider: owm.configured
      ? 'OpenWeatherMap + Open-Meteo Hybrid Forecast'
      : 'Open-Meteo Forecast API',
    geocodingProvider: owm.configured
      ? 'OpenWeatherMap Geocoding API 1.0 (Open-Meteo fallback)'
      : 'Open-Meteo Geocoding API',
    openWeatherConfigured: owm.configured,
    openWeatherProducts: owm.products,
  };
}
