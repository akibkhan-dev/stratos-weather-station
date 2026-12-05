/**
 * Stratos Weather Station — Modular Application Controller
 * Coordinates geolocation, live Open-Meteo retrieval via Express,
 * dynamic time/weather theme updates, animations, charts, and station reports.
 */

import { getAtmosphereSceneConfig } from './animations.js';
import {
  buildHumidityChartConfig,
  buildPrecipitationChartConfig,
  buildTemperatureChartConfig,
  buildWindChartConfig,
} from './charts.js';
import {
  DEFAULT_FALLBACK_CITY,
  detectCurrentLocation,
  queryGeolocationPermission,
  searchLocations,
} from './location.js';
import { fetchStationReports, submitStationReport } from './reports.js';
import { applyThemeToDocument, resolveThemeState } from './themeEngine.js';
import { fetchForecastByLocation } from './weather.js';

export class WeatherStationController {
  constructor() {
    this.weatherBundle = null;
    this.locationSource = 'pending'; // 'gps' | 'manual' | 'fallback'
    this.permissionState = 'prompt';
    this.overrides = { appearanceMode: 'auto', timePeriod: 'auto', weatherCondition: 'auto' };
    this.options = { highContrast: false, reducedMotion: false };
    this.themeState = null;
  }

  async initialize() {
    this.permissionState = await queryGeolocationPermission();
    try {
      const gpsLocation = await detectCurrentLocation();
      this.locationSource = 'gps';
      return await this.loadLocation(gpsLocation, 'gps');
    } catch {
      this.locationSource = 'fallback';
      return await this.loadLocation(DEFAULT_FALLBACK_CITY, 'fallback');
    }
  }

  async loadLocation(location, source = 'manual', forceFresh = false) {
    this.locationSource = source;
    this.weatherBundle = await fetchForecastByLocation(location, forceFresh);
    this.syncTheme();
    return {
      weather: this.weatherBundle,
      theme: this.themeState,
      atmosphere: getAtmosphereSceneConfig(
        this.themeState.timePeriod,
        this.themeState.weatherKey,
        this.options.reducedMotion
      ),
    };
  }

  syncTheme() {
    this.themeState = resolveThemeState(this.weatherBundle, this.overrides);
    applyThemeToDocument(this.themeState, this.options);
    return this.themeState;
  }

  setOverrides(nextOverrides) {
    this.overrides = { ...this.overrides, ...nextOverrides };
    return this.syncTheme();
  }

  searchCities(query) {
    return searchLocations(query);
  }

  getChartConfigs(unit = 'C') {
    const hourly = this.weatherBundle?.hourly || [];
    return {
      temperature: buildTemperatureChartConfig(hourly, unit),
      humidity: buildHumidityChartConfig(hourly),
      wind: buildWindChartConfig(hourly),
      precipitation: buildPrecipitationChartConfig(hourly),
    };
  }

  loadReports() {
    return fetchStationReports();
  }

  createReport(payload) {
    return submitStationReport(payload);
  }
}

export {
  applyThemeToDocument,
  detectCurrentLocation,
  fetchForecastByLocation,
  fetchStationReports,
  resolveThemeState,
  searchLocations,
  submitStationReport,
};
