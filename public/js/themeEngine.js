/**
 * Stratos Weather Station — Dynamic Time & Weather Theme Engine
 * Maps live WMO weather codes, cloud cover, and local sunrise/sunset timestamps
 * into combined atmospheric themes applied via HTML data attributes and CSS variables.
 */

export const TIME_PERIODS = ['morning', 'afternoon', 'evening', 'night'];

export const WEATHER_CONDITIONS = [
  'clear',
  'partly-cloudy',
  'cloudy',
  'overcast',
  'drizzle',
  'rain',
  'thunderstorm',
  'snow',
  'fog',
];

/**
 * Classifies an Open-Meteo WMO weather code (plus cloud cover) into one of
 * the 9 supported atmospheric weather themes. Never guesses snow from cold temperature.
 */
export function classifyWeatherCondition(weatherCode, cloudCover = 0) {
  const code = Number(weatherCode);

  if (code === 0) {
    return {
      key: 'clear',
      label: 'Clear Sky',
      summary: 'Unobstructed sky with crisp atmospheric clarity.',
    };
  }
  if (code === 1) {
    return {
      key: 'partly-cloudy',
      label: 'Mainly Clear',
      summary: 'Mostly clear skies with light scattered clouds.',
    };
  }
  if (code === 2) {
    return {
      key: 'partly-cloudy',
      label: 'Partly Cloudy',
      summary: 'Balanced sun and drifting cumulus cloud cover.',
    };
  }
  if (code === 3) {
    if (typeof cloudCover === 'number' && cloudCover >= 85) {
      return {
        key: 'overcast',
        label: 'Overcast',
        summary: 'Dense unbroken cloud deck with diffused ambient light.',
      };
    }
    return {
      key: 'cloudy',
      label: 'Cloudy',
      summary: 'Layered clouds moving steadily across the sky.',
    };
  }
  if (code === 45 || code === 48) {
    return {
      key: 'fog',
      label: code === 48 ? 'Freezing Fog' : 'Fog & Mist',
      summary: 'Low-lying mist reducing horizontal visibility.',
    };
  }
  if ([51, 53, 55, 56, 57].includes(code)) {
    return {
      key: 'drizzle',
      label: code >= 56 ? 'Freezing Drizzle' : 'Light Drizzle',
      summary: 'Fine intermittent droplets under damp skies.',
    };
  }
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
    const heavy = [65, 82].includes(code);
    return {
      key: 'rain',
      label: heavy ? 'Heavy Rain' : [80, 81, 82].includes(code) ? 'Rain Showers' : 'Rain',
      summary: heavy
        ? 'Steady rainfall with dense storm cloud cover.'
        : 'Active rainfall moving through the local area.',
    };
  }
  if ([71, 73, 75, 77, 85, 86].includes(code)) {
    return {
      key: 'snow',
      label: [75, 86].includes(code) ? 'Heavy Snow' : 'Snowfall',
      summary: 'Active snowfall with crisp winter air.',
    };
  }
  if ([95, 96, 99].includes(code)) {
    return {
      key: 'thunderstorm',
      label: code === 99 ? 'Severe Thunderstorm' : 'Thunderstorm',
      summary: 'Convective storm cells with lightning potential.',
    };
  }

  return {
    key: 'cloudy',
    label: 'Variable Clouds',
    summary: 'Changing atmospheric cloud conditions.',
  };
}

/**
 * Parses an Open-Meteo local ISO wall-clock string ("YYYY-MM-DDTHH:MM") into minutes since midnight.
 */
function extractMinutesOfDay(isoLocalString) {
  if (!isoLocalString || typeof isoLocalString !== 'string') return null;
  const timePart = isoLocalString.split('T')[1];
  if (!timePart) return null;
  const [hoursStr, minsStr] = timePart.split(':');
  const h = Number(hoursStr);
  const m = Number(minsStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

/**
 * Computes current minutes since midnight in the target location's timezone using utcOffsetSeconds.
 */
export function getLocationClockMinutes(utcOffsetSeconds = 0, nowMs = Date.now()) {
  const shifted = new Date(nowMs + utcOffsetSeconds * 1000);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

/**
 * Determines the local day period (morning, afternoon, evening, night)
 * strictly from the location's real local clock and actual sunrise/sunset timestamps.
 */
export function determineLocalDayPeriod({
  utcOffsetSeconds = 0,
  sunriseIso = null,
  sunsetIso = null,
  isDay = 1,
  nowMs = Date.now(),
}) {
  const localMins = getLocationClockMinutes(utcOffsetSeconds, nowMs);
  const sunriseMins = extractMinutesOfDay(sunriseIso);
  const sunsetMins = extractMinutesOfDay(sunsetIso);

  if (sunriseMins !== null && sunsetMins !== null) {
    const dawnStart = sunriseMins - 30;
    const morningEnd = sunriseMins + 180; // 3 hours after sunrise
    const eveningStart = sunsetMins - 90; // 1.5 hours before sunset
    const duskEnd = sunsetMins + 45; // 45 mins after sunset

    if (localMins >= dawnStart && localMins < morningEnd) return 'morning';
    if (localMins >= morningEnd && localMins < eveningStart) return 'afternoon';
    if (localMins >= eveningStart && localMins <= duskEnd) return 'evening';
    return 'night';
  }

  // Fallback when sunrise/sunset are unavailable
  if (isDay === 0) return 'night';
  if (localMins >= 300 && localMins < 660) return 'morning';
  if (localMins >= 660 && localMins < 1020) return 'afternoon';
  if (localMins >= 1020 && localMins < 1200) return 'evening';
  return 'night';
}

export function getGreetingForPeriod(period) {
  switch (period) {
    case 'morning':
      return 'Good morning';
    case 'afternoon':
      return 'Good afternoon';
    case 'evening':
      return 'Good evening';
    case 'night':
    default:
      return 'Good night';
  }
}

export function getCombinedAtmosphereName(timePeriod, weatherKey) {
  const periodLabel = timePeriod.charAt(0).toUpperCase() + timePeriod.slice(1);
  const weatherLabels = {
    clear: timePeriod === 'night' ? 'Clear' : 'Sunny',
    'partly-cloudy': 'Partly Cloudy',
    cloudy: 'Cloudy',
    overcast: 'Overcast',
    drizzle: 'Drizzly',
    rain: 'Rainy',
    thunderstorm: 'Stormy',
    snow: 'Snowy',
    fog: 'Misty',
  };
  return `${weatherLabels[weatherKey] || 'Clear'} ${periodLabel}`;
}

/**
 * Resolves the complete active theme state combining live weather + local time
 * with optional accessibility/user manual overrides.
 */
export function resolveThemeState(weatherBundle, overrides = {}) {
  const detectedPeriod = weatherBundle
    ? determineLocalDayPeriod({
        utcOffsetSeconds: weatherBundle.utcOffsetSeconds,
        sunriseIso: weatherBundle.current?.sunrise,
        sunsetIso: weatherBundle.current?.sunset,
        isDay: weatherBundle.current?.isDay,
      })
    : 'afternoon';

  const detectedWeather = weatherBundle
    ? classifyWeatherCondition(
        weatherBundle.current?.weatherCode ?? 0,
        weatherBundle.current?.cloudCover ?? 0
      )
    : classifyWeatherCondition(0, 0);

  const timePeriod =
    overrides.timePeriod && overrides.timePeriod !== 'auto'
      ? overrides.timePeriod
      : detectedPeriod;

  const weatherKey =
    overrides.weatherCondition && overrides.weatherCondition !== 'auto'
      ? overrides.weatherCondition
      : detectedWeather.key;

  const autoDark =
    timePeriod === 'night' || timePeriod === 'evening' || weatherKey === 'thunderstorm';
  const appearanceMode = overrides.appearanceMode || 'auto';
  const isDarkSurface =
    appearanceMode === 'dark' ? true : appearanceMode === 'light' ? false : autoDark;

  return {
    timePeriod,
    detectedPeriod,
    weatherKey,
    detectedWeatherKey: detectedWeather.key,
    weatherLabel: detectedWeather.label,
    weatherSummary: detectedWeather.summary,
    greeting: getGreetingForPeriod(timePeriod),
    atmosphereLabel: getCombinedAtmosphereName(timePeriod, weatherKey),
    illustrationKey: `${weatherKey}-${timePeriod === 'night' ? 'night' : 'day'}`,
    appearanceMode,
    isDarkSurface,
    isManualOverride:
      appearanceMode !== 'auto' ||
      (overrides.timePeriod && overrides.timePeriod !== 'auto') ||
      (overrides.weatherCondition && overrides.weatherCondition !== 'auto'),
  };
}

/**
 * Applies the resolved theme to the DOM root element so all CSS variables
 * and Tailwind dark variants stay synchronized.
 */
export function applyThemeToDocument(themeState, options = {}) {
  const root = document.documentElement;
  root.setAttribute('data-time', themeState.timePeriod);
  root.setAttribute('data-weather', themeState.weatherKey);
  root.setAttribute('data-appearance', themeState.appearanceMode || 'auto');
  root.setAttribute('data-high-contrast', options.highContrast ? 'true' : 'false');
  root.setAttribute('data-reduced-motion', options.reducedMotion ? 'true' : 'false');

  if (themeState.isDarkSurface) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  return themeState;
}
