import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { ValidatedReportInput } from '../middleware/validateReport.ts';
import {
  appendReportToDisk,
  readReportsFromDisk,
  type WeatherStationReport,
} from '../services/reportStorage.ts';

export async function listReports(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const reports = await readReportsFromDisk();
    res.status(200).json({
      ok: true,
      count: reports.length,
      reports,
    });
  } catch (err) {
    next(err);
  }
}

export async function createReport(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const validated = res.locals.validatedReport as ValidatedReportInput;
    const created: WeatherStationReport = {
      id: `WS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      ...validated,
      submittedAt: new Date().toISOString(),
    };

    await appendReportToDisk(created);

    res.status(201).json({
      ok: true,
      message: 'Weather station observation report validated and saved persistently.',
      report: created,
    });
  } catch (err) {
    next(err);
  }
}
