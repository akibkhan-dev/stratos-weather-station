import { Router } from 'express';
import {
  getCurrentWeather,
  getForecast,
  getGeocode,
  getReverseGeocode,
} from '../controllers/weatherController.ts';

export const weatherRouter = Router();

weatherRouter.get('/weather', getCurrentWeather);
weatherRouter.get('/forecast', getForecast);
weatherRouter.get('/geocode', getGeocode);
weatherRouter.get('/reverse-geocode', getReverseGeocode);
