/**
 * Stratos Weather Station — Lightweight Atmospheric Animation Blueprints
 * Generates deterministic, low-overhead CSS particle descriptors for rain,
 * snow, clouds, stars, and fog while strictly respecting prefers-reduced-motion.
 */

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function getAtmosphereSceneConfig(timePeriod, weatherKey, reducedMotion = false) {
  const allowMotion = !reducedMotion && !prefersReducedMotion();

  return {
    allowMotion,
    showSunGlow:
      timePeriod !== 'night' &&
      ['clear', 'partly-cloudy'].includes(weatherKey),
    showStars:
      timePeriod === 'night' &&
      ['clear', 'partly-cloudy'].includes(weatherKey),
    showClouds: ['partly-cloudy', 'cloudy', 'overcast', 'rain', 'drizzle', 'thunderstorm'].includes(
      weatherKey
    ),
    cloudDensity:
      weatherKey === 'overcast' || weatherKey === 'thunderstorm'
        ? 5
        : weatherKey === 'cloudy' || weatherKey === 'rain'
          ? 4
          : 2,
    rainIntensity:
      weatherKey === 'thunderstorm'
        ? 34
        : weatherKey === 'rain'
          ? 28
          : weatherKey === 'drizzle'
            ? 16
            : 0,
    snowCount: weatherKey === 'snow' ? 24 : 0,
    showFog: weatherKey === 'fog',
    showLightning: weatherKey === 'thunderstorm' && allowMotion,
  };
}

/**
 * Deterministic pseudo-random generator so particles never jump on re-render.
 */
export function buildDeterministicParticles(count, seedOffset = 1) {
  const items = [];
  for (let i = 0; i < count; i++) {
    const a = ((i * 37 + seedOffset * 13) % 100) / 100;
    const b = ((i * 53 + seedOffset * 29) % 100) / 100;
    const c = ((i * 71 + seedOffset * 7) % 100) / 100;
    items.push({
      id: i,
      leftPct: Number((a * 100).toFixed(1)),
      topPct: Number((b * 100).toFixed(1)),
      delaySec: Number((c * 5).toFixed(2)),
      durationSec: Number((1.1 + a * 1.4).toFixed(2)),
      scale: Number((0.65 + b * 0.7).toFixed(2)),
    });
  }
  return items;
}
