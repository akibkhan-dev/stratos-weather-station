import { Router } from 'express';
import { getAbout, getHealth, getTest } from '../controllers/systemController.ts';

export const systemRouter = Router();

systemRouter.get('/health', getHealth);
systemRouter.get('/about', getAbout);
systemRouter.get('/test', getTest);
