import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../middleware/errorHandler.ts';
import { validateCoordinates } from '../services/openMeteoService.ts';
import {
  getCurrentWeatherData,
  getForecastWeatherBundle,
  reverseGeocodeWeatherLocation,
  searchWeatherCities,
} from '../services/weatherProviderService.ts';

async function resolveTargetLocation(query: Record<string, unknown>) {
  if (query.lat !== undefined && query.lon !== undefined) {
    const { lat, lon } = validateCoordinates(query.lat, query.lon);
    const cityName =
      typeof query.name === 'string' && query.name.trim() ? query.name.trim().slice(0, 100) : undefined;
    const countryName =
      typeof query.country === 'string' && query.country.trim()
        ? query.country.trim().slice(0, 100)
        : undefined;
    const admin1 =
      typeof query.admin1 === 'string' && query.admin1.trim()
        ? query.admin1.trim().slice(0, 100)
        : undefined;

    return {
      lat,
      lon,
      knownLocation: cityName
        ? { name: cityName, country: countryName || 'Unknown', admin1, latitude: lat, longitude: lon }
        : undefined,
    };
  }

  if (typeof query.city === 'string' && query.city.trim().length > 0) {
    const matches = await searchWeatherCities(query.city, 1);
    if (matches.length === 0) {
      throw new AppError(`No matching location found for "${query.city.trim()}".`, 404, 'CITY_NOT_FOUND');
    }
    const top = matches[0];
    return {
      lat: top.latitude,
      lon: top.longitude,
      knownLocation: top,
    };
  }

  throw new AppError(
    'Provide either "lat" and "lon" coordinates or a "city" query parameter.',
    400,
    'MISSING_LOCATION_PARAMS'
  );
}

export async function getCurrentWeather(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = req.query as Record<string, unknown>;
    const forceFresh = query.refresh === '1' || query.refresh === 'true';
    const target = await resolveTargetLocation(query);
    const data = await getCurrentWeatherData(target.lat, target.lon, target.knownLocation, forceFresh);

    const cacheStatus = data.cacheInfo?.stale
      ? 'STALE'
      : data.cacheInfo?.cached
        ? 'HIT'
        : 'MISS';
    res.setHeader('X-Weather-Cache', cacheStatus);
    res.setHeader('X-Weather-Provider', data.provider.headerValue);

    res.status(200).json({
      ok: true,
      data: {
        location: data.location,
        timezone: data.timezone,
        timezoneAbbreviation: data.timezoneAbbreviation,
        utcOffsetSeconds: data.utcOffsetSeconds,
        fetchedAt: data.fetchedAt,
        current: data.current,
        alerts: data.alerts,
        provider: data.provider,
        ...(data.cacheInfo ? { cacheInfo: data.cacheInfo } : {}),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getForecast(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = req.query as Record<string, unknown>;
    const forceFresh = query.refresh === '1' || query.refresh === 'true';
    const target = await resolveTargetLocation(query);
    const bundle = await getForecastWeatherBundle(
      target.lat,
      target.lon,
      target.knownLocation,
      forceFresh
    );

    const cacheStatus = bundle.cacheInfo?.stale
      ? 'STALE'
      : bundle.cacheInfo?.cached
        ? 'HIT'
        : 'MISS';
    res.setHeader('X-Weather-Cache', cacheStatus);
    res.setHeader('X-Weather-Provider', bundle.provider.headerValue);

    res.status(200).json({
      ok: true,
      data: bundle,
    });
  } catch (err) {
    next(err);
  }
}

export async function getGeocode(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 6;
    const results = await searchWeatherCities(q, Number.isFinite(limit) ? limit : 6);

    res.status(200).json({
      ok: true,
      count: results.length,
      results,
    });
  } catch (err) {
    next(err);
  }
}

export async function getReverseGeocode(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { lat, lon } = validateCoordinates(req.query.lat, req.query.lon);
    const location = await reverseGeocodeWeatherLocation(lat, lon);

    res.status(200).json({
      ok: true,
      location,
    });
  } catch (err) {
    next(err);
  }
}
