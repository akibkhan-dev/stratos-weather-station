/**
 * Stratos Weather Station — Geolocation & City Search Module
 * Handles browser GPS detection, reverse geocoding via Express backend,
 * manual Open-Meteo city search, and privacy-respecting fallback handling.
 */

export const DEFAULT_FALLBACK_CITY = {
  name: 'London',
  admin1: 'England',
  country: 'United Kingdom',
  latitude: 51.5072,
  longitude: -0.1276,
};

/**
 * Checks browser Geolocation permission status when supported.
 */
export async function queryGeolocationPermission() {
  if (!('geolocation' in navigator)) {
    return 'unsupported';
  }
  if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
    return 'prompt';
  }
  try {
    const status = await navigator.permissions.query({ name: 'geolocation' });
    return status.state; // 'granted' | 'prompt' | 'denied'
  } catch {
    return 'prompt';
  }
}

/**
 * Requests the user's real GPS coordinates from the browser Geolocation API
 * and resolves them to a readable city/country via Express `/api/reverse-geocode`.
 * Never stores precise coordinates permanently.
 */
export function detectCurrentLocation(timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject({
        code: 'UNSUPPORTED',
        message: 'Geolocation is not supported by this browser. Use city search instead.',
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        try {
          const response = await fetch(
            `/api/reverse-geocode?lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}`
          );
          const payload = await response.json();
          if (response.ok && payload.ok && payload.location) {
            resolve({
              ...payload.location,
              source: 'gps',
            });
            return;
          }
        } catch {
          // Graceful fallback if reverse geocoding temporarily fails
        }

        resolve({
          name: `${latitude.toFixed(2)}°, ${longitude.toFixed(2)}°`,
          country: 'Current GPS Location',
          latitude,
          longitude,
          source: 'gps',
        });
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          reject({
            code: 'DENIED',
            message:
              'Location permission was denied. You can search for any city manually or re-enable location access.',
          });
        } else if (error.code === error.TIMEOUT) {
          reject({
            code: 'TIMEOUT',
            message: 'Location detection timed out. Please retry or search for a city manually.',
          });
        } else {
          reject({
            code: 'UNAVAILABLE',
            message: 'Unable to determine your current GPS position right now.',
          });
        }
      },
      {
        enableHighAccuracy: false,
        timeout: timeoutMs,
        maximumAge: 5 * 60 * 1000,
      }
    );
  });
}

/**
 * Searches global cities through the Express `/api/geocode` endpoint.
 */
export async function searchLocations(query) {
  const cleaned = String(query || '').trim();
  if (cleaned.length < 2) return [];

  const response = await fetch(`/api/geocode?q=${encodeURIComponent(cleaned)}&limit=6`);
  const payload = await response.json();

  if (!response.ok || !payload.ok) {
    throw new Error(payload?.error?.message || 'City search failed.');
  }

  return Array.isArray(payload.results) ? payload.results : [];
}
