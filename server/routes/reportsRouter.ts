import { Router } from 'express';
import { createReport, listReports } from '../controllers/reportsController.ts';
import { validateReportSubmission } from '../middleware/validateReport.ts';

export const reportsRouter = Router();

reportsRouter.get('/reports', listReports);
reportsRouter.post('/reports', validateReportSubmission, createReport);
