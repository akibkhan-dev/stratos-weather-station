import fs from 'node:fs/promises';
import path from 'node:path';
import { AppError } from '../middleware/errorHandler.ts';

export const ALLOWED_CONDITIONS = [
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

export type StationCondition = (typeof ALLOWED_CONDITIONS)[number];

export interface WeatherStationReport {
  id: string;
  stationName: string;
  observerName: string;
  city: string;
  temperature: number;
  humidity: number;
  windSpeed: number;
  pressure: number;
  condition: StationCondition;
  observationDate: string;
  notes: string;
  submittedAt: string;
}

const DATA_DIR = path.resolve(
  process.env.REPORTS_DATA_DIR ? process.env.REPORTS_DATA_DIR : path.join(process.cwd(), 'data')
);
const REPORTS_FILE = path.resolve(DATA_DIR, 'reports.json');

// Ensure resolved path remains strictly confined inside DATA_DIR
if (!REPORTS_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid reports storage path configuration.');
}

// Serialized promise queue to prevent concurrent write race conditions
let writeQueue: Promise<void> = Promise.resolve();

async function ensureStorageReady(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(REPORTS_FILE);
  } catch {
    await fs.writeFile(REPORTS_FILE, '[]\n', 'utf8');
  }
}

export async function readReportsFromDisk(): Promise<WeatherStationReport[]> {
  try {
    await ensureStorageReady();
    const raw = await fs.readFile(REPORTS_FILE, 'utf8');
    if (!raw.trim()) {
      return [];
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // Preserve corrupted file as a timestamped backup and recover cleanly without crashing
      const backupFile = path.resolve(DATA_DIR, `reports.corrupt.${Date.now()}.json.bak`);
      if (backupFile.startsWith(DATA_DIR + path.sep)) {
        await fs.copyFile(REPORTS_FILE, backupFile).catch(() => {});
      }
      await fs.writeFile(REPORTS_FILE, '[]\n', 'utf8');
      return [];
    }

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(
      (item): item is WeatherStationReport =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as WeatherStationReport).id === 'string' &&
        typeof (item as WeatherStationReport).stationName === 'string' &&
        typeof (item as WeatherStationReport).city === 'string'
    );
  } catch (err) {
    console.error('[Report Storage Read Error]', err);
    throw new AppError('Unable to read persistent weather reports storage.', 500, 'STORAGE_READ_ERROR');
  }
}

export async function appendReportToDisk(report: WeatherStationReport): Promise<WeatherStationReport> {
  const operation = async () => {
    const existing = await readReportsFromDisk();
    const updated = [report, ...existing].slice(0, 200);
    const tempFile = path.resolve(DATA_DIR, `reports.${process.pid}.${Date.now()}.tmp`);
    if (!tempFile.startsWith(DATA_DIR + path.sep)) {
      throw new AppError('Storage path safety check failed.', 500, 'STORAGE_PATH_ERROR');
    }

    try {
      await fs.writeFile(tempFile, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
      await fs.rename(tempFile, REPORTS_FILE);
    } catch (err) {
      await fs.unlink(tempFile).catch(() => {});
      console.error('[Report Storage Write Error]', err);
      throw new AppError(
        'Unable to persist weather station report to storage.',
        500,
        'STORAGE_WRITE_ERROR'
      );
    }
  };

  const resultPromise = writeQueue.then(operation, operation);
  writeQueue = resultPromise.catch(() => {});
  await resultPromise;
  return report;
}

export function getStorageMeta(): {
  mode: string;
  directory: string;
  persistentDiskConfigured: boolean;
} {
  return {
    mode: process.env.REPORTS_DATA_DIR
      ? 'Persistent Disk JSON Storage (REPORTS_DATA_DIR)'
      : 'Local Atomic JSON File Storage (./data)',
    directory: path.basename(DATA_DIR),
    persistentDiskConfigured: Boolean(process.env.REPORTS_DATA_DIR),
  };
}
