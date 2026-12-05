import type { NextFunction, Request, Response } from 'express';
import { AppError } from './errorHandler.ts';
import {
  ALLOWED_CONDITIONS,
  type StationCondition,
  type WeatherStationReport,
} from '../services/reportStorage.ts';

function parseBoundedNumber(
  raw: unknown,
  fieldLabel: string,
  min: number,
  max: number
): { value?: number; error?: string } {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { error: `${fieldLabel} is required.` };
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return { error: `${fieldLabel} must be a valid number.` };
  }
  if (parsed < min || parsed > max) {
    return { error: `${fieldLabel} must be between ${min} and ${max}.` };
  }
  return { value: Number(parsed.toFixed(1)) };
}

function validateObservationDate(raw: unknown): { value?: string; error?: string } {
  const str = typeof raw === 'string' ? raw.trim() : '';
  if (!str) {
    return { error: 'Observation date is required.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return { error: 'Observation date must use YYYY-MM-DD format.' };
  }
  const [y, m, d] = str.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== y ||
    parsed.getUTCMonth() !== m - 1 ||
    parsed.getUTCDate() !== d
  ) {
    return { error: 'Observation date is not a valid calendar date.' };
  }
  const nowUtc = Date.now();
  const maxFutureMs = nowUtc + 48 * 60 * 60 * 1000; // allow timezone ahead up to 48h
  if (parsed.getTime() > maxFutureMs) {
    return { error: 'Observation date cannot be set far in the future.' };
  }
  if (y < 2000) {
    return { error: 'Observation date must be year 2000 or later.' };
  }
  return { value: str };
}

export type ValidatedReportInput = Omit<WeatherStationReport, 'id' | 'submittedAt'>;

/**
 * Dedicated Server-Side Validation Middleware for POST /api/reports
 * Supports both JSON and application/x-www-form-urlencoded submissions.
 */
export function validateReportSubmission(req: Request, res: Response, next: NextFunction): void {
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const stationName = typeof body.stationName === 'string' ? body.stationName.trim() : '';
  if (stationName.length < 2 || stationName.length > 80) {
    errors.stationName = 'Station name must be between 2 and 80 characters.';
  }

  const observerNameRaw = typeof body.observerName === 'string' ? body.observerName.trim() : '';
  if (observerNameRaw.length > 60) {
    errors.observerName = 'Observer name cannot exceed 60 characters.';
  }
  const observerName = observerNameRaw || 'Station Operator';

  const city = typeof body.city === 'string' ? body.city.trim() : '';
  if (city.length < 2 || city.length > 80) {
    errors.city = 'City must be between 2 and 80 characters.';
  }

  const tempCheck = parseBoundedNumber(body.temperature, 'Temperature (°C)', -90, 65);
  if (tempCheck.error) errors.temperature = tempCheck.error;

  const humidityCheck = parseBoundedNumber(body.humidity, 'Humidity (%)', 0, 100);
  if (humidityCheck.error) errors.humidity = humidityCheck.error;

  const windCheck = parseBoundedNumber(body.windSpeed, 'Wind speed (km/h)', 0, 400);
  if (windCheck.error) errors.windSpeed = windCheck.error;

  const pressureCheck = parseBoundedNumber(body.pressure, 'Atmospheric pressure (hPa)', 850, 1100);
  if (pressureCheck.error) errors.pressure = pressureCheck.error;

  const conditionRaw = typeof body.condition === 'string' ? body.condition.trim() : '';
  const isAllowedCondition = (ALLOWED_CONDITIONS as readonly string[]).includes(conditionRaw);
  if (!isAllowedCondition) {
    errors.condition = `Weather condition must be one of: ${ALLOWED_CONDITIONS.join(', ')}.`;
  }

  const dateCheck = validateObservationDate(body.observationDate);
  if (dateCheck.error) errors.observationDate = dateCheck.error;

  const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
  if (notes.length > 500) {
    errors.notes = 'Observation notes cannot exceed 500 characters.';
  }

  if (Object.keys(errors).length > 0) {
    next(
      new AppError(
        'Weather report validation failed. Please review the highlighted fields.',
        400,
        'VALIDATION_ERROR',
        errors
      )
    );
    return;
  }

  const validated: ValidatedReportInput = {
    stationName,
    observerName,
    city,
    temperature: tempCheck.value!,
    humidity: humidityCheck.value!,
    windSpeed: windCheck.value!,
    pressure: pressureCheck.value!,
    condition: conditionRaw as StationCondition,
    observationDate: dateCheck.value!,
    notes,
  };

  res.locals.validatedReport = validated;
  next();
}
