import { RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AboutProjectSection } from './components/AboutProjectSection';
import { AtmosphereBackdrop } from './components/AtmosphereBackdrop';
import { ForecastPanels } from './components/ForecastPanels';
import { HeroWeather } from './components/HeroWeather';
import { MetricsAndHighlights } from './components/MetricsAndHighlights';
import { MobileBottomNav } from './components/MobileBottomNav';
import { SearchLocationModal } from './components/SearchLocationModal';
import { StationReportsSection } from './components/StationReportsSection';
import { ThemeSettingsModal } from './components/ThemeSettingsModal';
import { TopNav } from './components/TopNav';
import { WeatherCharts } from './components/WeatherCharts';
import { WeatherSkeleton } from './components/WeatherSkeleton';
import {
  applyThemeToDocument,
  DEFAULT_FALLBACK_CITY,
  detectBrowserLocation,
  fetchForecastFromBackend,
  queryGeolocationPermission,
  resolveThemeState,
} from './lib/weatherEngine';
import type {
  ActiveSection,
  LocationSource,
  PermissionStatus,
  ResolvedLocation,
  TemperatureUnit,
  ThemeOverrides,
  WeatherBundle,
} from './types/weather';

const AUTO_REFRESH_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes gentle background refresh

export default function App() {
  const [weather, setWeather] = useState<WeatherBundle | null>(null);
  const [activeLocation, setActiveLocation] = useState<ResolvedLocation | null>(null);
  const [locationSource, setLocationSource] = useState<LocationSource>('fallback');
  const [permissionStatus, setPermissionStatus] = useState<PermissionStatus>('detecting');
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  const [initialLoading, setInitialLoading] = useState(true);
  const [loadingStatus, setLoadingStatus] = useState('Detecting your current location…');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDetectingLocation, setIsDetectingLocation] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);

  const [unit, setUnit] = useState<TemperatureUnit>('C');
  const [activeSection, setActiveSection] = useState<ActiveSection>('overview');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isThemeOpen, setIsThemeOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [overrides, setOverrides] = useState<ThemeOverrides>({
    appearanceMode: 'auto',
    timePeriod: 'auto',
    weatherCondition: 'auto',
    highContrast: false,
    reducedMotion: false,
  });

  const forecastSectionRef = useRef<HTMLDivElement>(null);
  const chartsSectionRef = useRef<HTMLDivElement>(null);
  const reportsSectionRef = useRef<HTMLDivElement>(null);
  const aboutSectionRef = useRef<HTMLDivElement>(null);

  // Prevents overlapping duplicate weather fetches
  const activeFetchControllerRef = useRef<AbortController | null>(null);
  const lastFetchedMsRef = useRef<number>(0);

  // Live clock tick every 30s so local time & automatic sunrise/sunset period transitions stay exact
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // Track online / offline connectivity status
  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Resolve and apply combined Time × Weather × Appearance theme
  const themeState = useMemo(
    () => resolveThemeState(weather, overrides, nowMs),
    [weather, overrides, nowMs]
  );

  useEffect(() => {
    applyThemeToDocument(themeState, overrides);
  }, [themeState, overrides]);

  // Core live weather loader communicating with Express backend
  const loadWeatherForLocation = useCallback(
    async (
      loc: ResolvedLocation,
      source: LocationSource,
      options?: { forceFresh?: boolean; silent?: boolean }
    ) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOffline(true);
        setFatalError('You are currently offline. Live weather will refresh when reconnected.');
        setInitialLoading(false);
        return;
      }

      // Abort any previous overlapping request to prevent stale race conditions
      if (activeFetchControllerRef.current) {
        activeFetchControllerRef.current.abort();
      }
      const controller = new AbortController();
      activeFetchControllerRef.current = controller;

      if (!options?.silent) {
        setIsRefreshing(true);
      }
      setFatalError(null);

      try {
        const bundle = await fetchForecastFromBackend(loc, {
          forceFresh: options?.forceFresh,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        setWeather(bundle);
        setActiveLocation(bundle.location);
        setLocationSource(source);
        lastFetchedMsRef.current = Date.now();
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        const message =
          err instanceof Error ? err.message : 'Unable to fetch live weather conditions.';
        setFatalError(message);
      } finally {
        if (activeFetchControllerRef.current === controller) {
          activeFetchControllerRef.current = null;
          setIsRefreshing(false);
          setInitialLoading(false);
        }
      }
    },
    []
  );

  // Real browser Geolocation API detection + reverse geocoding
  const handleDetectCurrentLocation = useCallback(
    async (isFirstVisit = false) => {
      setIsDetectingLocation(true);
      setPermissionStatus('detecting');
      if (isFirstVisit) {
        setLoadingStatus('Requesting browser geolocation permission…');
      }

      try {
        const gpsLoc = await detectBrowserLocation();
        setPermissionStatus('granted');
        setLocationNotice(null);
        if (isFirstVisit) {
          setLoadingStatus(`Fetching live weather for ${gpsLoc.name}…`);
        }
        await loadWeatherForLocation(gpsLoc, 'gps', { forceFresh: !isFirstVisit });
      } catch (err) {
        const geoErr = err as { code?: string; message?: string };
        if (geoErr?.code === 'DENIED') {
          setPermissionStatus('denied');
        } else if (geoErr?.code === 'UNSUPPORTED') {
          setPermissionStatus('unsupported');
        } else {
          const perm = await queryGeolocationPermission();
          setPermissionStatus(perm);
        }

        setLocationNotice(
          geoErr?.message ||
            'Location permission was not granted. Showing fallback weather for London until you search a city or allow GPS.'
        );

        // Only load fallback when nothing is loaded yet — never fake GPS
        if (isFirstVisit || !weather) {
          setLoadingStatus(`Loading fallback weather for ${DEFAULT_FALLBACK_CITY.name}…`);
          await loadWeatherForLocation(DEFAULT_FALLBACK_CITY, 'fallback');
        }
      } finally {
        setIsDetectingLocation(false);
      }
    },
    [loadWeatherForLocation, weather]
  );

  // Automatic geolocation on initial page visit
  useEffect(() => {
    void handleDetectCurrentLocation(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Periodic automatic background refresh + visibility return refresh
  useEffect(() => {
    if (!activeLocation) return;

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void loadWeatherForLocation(activeLocation, locationSource, {
          forceFresh: true,
          silent: true,
        });
      }
    }, AUTO_REFRESH_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        navigator.onLine &&
        Date.now() - lastFetchedMsRef.current >= AUTO_REFRESH_INTERVAL_MS
      ) {
        void loadWeatherForLocation(activeLocation, locationSource, {
          forceFresh: true,
          silent: true,
        });
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [activeLocation, locationSource, loadWeatherForLocation]);

  // Keyboard shortcut `/` to open global city search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (e.key === '/' && !isInput && !isSearchOpen) {
        e.preventDefault();
        setIsSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSearchOpen]);

  const handleSelectCity = async (loc: ResolvedLocation) => {
    setLocationNotice(null);
    await loadWeatherForLocation(loc, 'manual');
  };

  const handleRefresh = async () => {
    const target = activeLocation || DEFAULT_FALLBACK_CITY;
    await loadWeatherForLocation(target, locationSource, { forceFresh: true });
  };

  const handleNavigateSection = (section: ActiveSection) => {
    setActiveSection(section);

    if (window.innerWidth >= 768) {
      if (section === 'overview') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const refMap = {
        forecast: forecastSectionRef,
        charts: chartsSectionRef,
        reports: reportsSectionRef,
        about: aboutSectionRef,
      };
      const node = refMap[section]?.current;
      if (node) {
        const y = node.getBoundingClientRect().top + window.scrollY - 72;
        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      }
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="relative min-h-screen pb-24 md:pb-12">
      {/* Live Combined Time × Weather Atmospheric Backdrop */}
      <AtmosphereBackdrop
        timePeriod={themeState.timePeriod}
        weatherKey={themeState.weatherKey}
      />

      {/* Clean Sky-Blended Top Navigation */}
      <TopNav
        activeSection={activeSection}
        onSelectSection={handleNavigateSection}
        onOpenSearch={() => setIsSearchOpen(true)}
      />

      {/* Main Responsive Content Container */}
      <main className="relative z-10 mx-auto max-w-7xl space-y-8 px-4 pt-4 sm:px-6 lg:px-8">
        {initialLoading && !weather ? (
          <WeatherSkeleton statusMessage={loadingStatus} />
        ) : fatalError && !weather ? (
          <div className="weather-card-strong mx-auto mt-10 max-w-xl space-y-4 rounded-3xl p-8 text-center">
            <h1 className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
              Unable to Load Live Weather
            </h1>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {fatalError}
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => void handleRefresh()}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-text)',
                }}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Retry Connection</span>
              </button>
              <button
                type="button"
                onClick={() => setIsSearchOpen(true)}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium cursor-pointer"
                style={{
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                <span>Search City</span>
              </button>
            </div>
          </div>
        ) : weather ? (
          <>
            {/* Transient refresh error banner when cached weather is already visible */}
            {fatalError && (
              <div
                role="alert"
                className="weather-card-strong flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs text-rose-600 dark:text-rose-200"
              >
                <span>Refresh failed: {fatalError}</span>
                <button
                  type="button"
                  onClick={() => void handleRefresh()}
                  className="font-semibold underline cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {/* OVERVIEW SECTION */}
            <div className={activeSection === 'overview' ? 'block space-y-7' : 'hidden md:block space-y-7'}>
              <HeroWeather
                weather={weather}
                themeState={themeState}
                unit={unit}
                locationSource={locationSource}
                permissionStatus={permissionStatus}
                locationNotice={locationNotice}
                isOffline={isOffline}
                isRefreshing={isRefreshing}
                isDetectingLocation={isDetectingLocation}
                nowMs={nowMs}
                onUseCurrentLocation={() => void handleDetectCurrentLocation(false)}
                onRefresh={() => void handleRefresh()}
                onToggleUnit={setUnit}
                onOpenSearch={() => setIsSearchOpen(true)}
                onOpenTheme={() => setIsThemeOpen(true)}
              />

              <MetricsAndHighlights weather={weather} unit={unit} nowMs={nowMs} />
            </div>

            {/* FORECAST SECTION */}
            <div
              ref={forecastSectionRef}
              className={activeSection === 'forecast' ? 'block' : 'hidden md:block'}
            >
              <ForecastPanels weather={weather} unit={unit} />
            </div>

            {/* WEATHER CHARTS SECTION (4 Chart.js Charts) */}
            <div
              ref={chartsSectionRef}
              className={activeSection === 'charts' ? 'block' : 'hidden md:block'}
            >
              <WeatherCharts
                weather={weather}
                unit={unit}
                themeState={themeState}
                highContrast={overrides.highContrast}
              />
            </div>

            {/* WEATHER STATION REPORTS SECTION */}
            <div
              ref={reportsSectionRef}
              className={activeSection === 'reports' ? 'block' : 'hidden md:block'}
            >
              <StationReportsSection weather={weather} themeState={themeState} />
            </div>

            {/* ABOUT & EXPRESS ARCHITECTURE SECTION */}
            <div
              ref={aboutSectionRef}
              className={activeSection === 'about' ? 'block' : 'hidden md:block'}
            >
              <AboutProjectSection />
            </div>
          </>
        ) : null}

        {/* Quiet Footer */}
        <footer className="hero-sky-text border-t border-white/20 pt-6 pb-2 text-center text-xs opacity-80 sm:flex sm:items-center sm:justify-between sm:text-left">
          <p>
            Stratos Weather · Live meteorological data powered by{' '}
            {weather?.provider?.current === 'OpenWeatherMap'
              ? weather.provider.forecast === 'Open-Meteo'
                ? 'OpenWeatherMap & Open-Meteo'
                : 'OpenWeatherMap'
              : 'Open-Meteo'}
          </p>
          <p className="mt-1 sm:mt-0">
            GPS coordinates processed in-flight · Never stored permanently
          </p>
        </footer>
      </main>

      {/* Mobile Bottom Navigation */}
      <MobileBottomNav
        activeSection={activeSection}
        onSelectSection={handleNavigateSection}
      />

      {/* Modals */}
      <SearchLocationModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onSelectCity={(loc) => void handleSelectCity(loc)}
        onDetectGps={() => void handleDetectCurrentLocation(false)}
        isDetectingGps={isDetectingLocation}
      />

      <ThemeSettingsModal
        isOpen={isThemeOpen}
        onClose={() => setIsThemeOpen(false)}
        overrides={overrides}
        onChangeOverrides={setOverrides}
        themeState={themeState}
      />
    </div>
  );
}
