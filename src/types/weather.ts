export type TimePeriod = 'morning' | 'afternoon' | 'evening' | 'night';

export type AppearanceMode = 'auto' | 'light' | 'dark';

export type WeatherConditionKey =
  | 'clear'
  | 'partly-cloudy'
  | 'cloudy'
  | 'overcast'
  | 'drizzle'
  | 'rain'
  | 'thunderstorm'
  | 'snow'
  | 'fog';

export type LocationSource = 'gps' | 'manual' | 'fallback';

export type PermissionStatus = 'prompt' | 'granted' | 'denied' | 'unsupported' | 'detecting';

export type TemperatureUnit = 'C' | 'F';

export type ActiveSection = 'overview' | 'forecast' | 'charts' | 'reports' | 'about';

export interface ResolvedLocation {
  name: string;
  admin1?: string;
  country: string;
  countryCode?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

export interface HourlyPoint {
  time: string;
  temperature: number | null;
  apparentTemperature: number | null;
  humidity: number | null;
  precipitationProbability: number | null;
  precipitation: number | null;
  weatherCode: number;
  visibility: number | null;
  windSpeed: number | null;
  windGusts: number | null;
  uvIndex: number | null;
  isDay: number;
}

export interface DailyPoint {
  date: string;
  weatherCode: number;
  tempMax: number | null;
  tempMin: number | null;
  sunrise: string | null;
  sunset: string | null;
  uvIndexMax: number | null;
  precipitationSum: number | null;
  precipitationProbabilityMax: number | null;
  windSpeedMax: number | null;
}

export interface WeatherAlert {
  id: string;
  severity: 'advisory' | 'watch' | 'warning';
  title: string;
  description: string;
  metric: string;
}

export interface WeatherCacheInfo {
  cached: boolean;
  stale: boolean;
  notice?: string;
}

export interface WeatherProviderInfo {
  primary: 'OpenWeatherMap' | 'Open-Meteo';
  current: 'OpenWeatherMap' | 'Open-Meteo';
  forecast: 'OpenWeatherMap' | 'Open-Meteo' | 'Unavailable';
  forecastProduct: 'open-meteo-7d' | 'onecall-3.0' | 'forecast-2.5' | 'none';
  fallbackUsed: boolean;
  headerValue: string;
}

export interface WeatherBundle {
  location: ResolvedLocation;
  timezone: string;
  timezoneAbbreviation: string;
  utcOffsetSeconds: number;
  fetchedAt: string;
  current: {
    time: string;
    temperature: number | null;
    apparentTemperature: number | null;
    humidity: number | null;
    isDay: number;
    precipitation: number | null;
    rain: number | null;
    showers: number | null;
    snowfall: number | null;
    weatherCode: number;
    cloudCover: number | null;
    surfacePressure: number | null;
    windSpeed: number | null;
    windDirection: number | null;
    windGusts: number | null;
    visibility: number | null;
    uvIndex: number | null;
    precipitationProbability: number | null;
    todayHigh: number | null;
    todayLow: number | null;
    sunrise: string | null;
    sunset: string | null;
  };
  hourly: HourlyPoint[];
  daily: DailyPoint[];
  alerts: WeatherAlert[];
  cacheInfo?: WeatherCacheInfo;
  provider?: WeatherProviderInfo;
}

export interface ThemeOverrides {
  appearanceMode: AppearanceMode;
  timePeriod: 'auto' | TimePeriod;
  weatherCondition: 'auto' | WeatherConditionKey;
  highContrast: boolean;
  reducedMotion: boolean;
}

export interface ResolvedThemeState {
  timePeriod: TimePeriod;
  detectedPeriod: TimePeriod;
  weatherKey: WeatherConditionKey;
  detectedWeatherKey: WeatherConditionKey;
  weatherLabel: string;
  weatherSummary: string;
  greeting: string;
  atmosphereLabel: string;
  appearanceMode: AppearanceMode;
  isDarkSurface: boolean;
  isManualOverride: boolean;
}

export interface WeatherStationReport {
  id: string;
  stationName: string;
  observerName: string;
  city: string;
  temperature: number;
  humidity: number;
  windSpeed: number;
  pressure: number;
  condition: string;
  observationDate: string;
  notes: string;
  submittedAt: string;
}

export interface SystemHealthPayload {
  status: string;
  service: string;
  uptimeSeconds: number;
  startedAt: string;
  timestamp: string;
  runtime: {
    nodeVersion: string;
    rssMb: number;
    heapUsedMb: number;
  };
  storage?: {
    mode: string;
    directory: string;
  };
  upstream: {
    primaryProvider?: string;
    forecastProvider: string;
    geocodingProvider: string;
    openWeatherConfigured?: boolean;
    openWeatherProducts?: Record<string, string>;
  };
}

export interface AboutPayload {
  name: string;
  version: string;
  summary: string;
  architecture: {
    backend: string;
    middleware: string[];
    frontendModules: string[];
    dataSources: string[];
    privacyCommitment: string;
  };
  endpoints: Array<{
    method: string;
    path: string;
    description: string;
  }>;
}
