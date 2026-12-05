import { useMemo } from 'react';
import type { TimePeriod, WeatherConditionKey } from '../types/weather';

interface AtmosphereBackdropProps {
  timePeriod: TimePeriod;
  weatherKey: WeatherConditionKey;
}

interface Particle {
  id: number;
  left: number;
  top: number;
  delay: number;
  duration: number;
  size: number;
  opacity: number;
}

function makeParticles(count: number, seed: number): Particle[] {
  const result: Particle[] = [];
  for (let i = 0; i < count; i++) {
    const a = ((i * 37 + seed * 17) % 100) / 100;
    const b = ((i * 61 + seed * 23) % 100) / 100;
    const c = ((i * 83 + seed * 11) % 100) / 100;
    result.push({
      id: i,
      left: Number((a * 104 - 2).toFixed(1)),
      top: Number((b * 68).toFixed(1)),
      delay: Number((c * 6).toFixed(2)),
      duration: Number((1.1 + a * 1.4).toFixed(2)),
      size: Number((0.7 + b * 0.85).toFixed(2)),
      opacity: Number((0.35 + c * 0.55).toFixed(2)),
    });
  }
  return result;
}

/**
 * Lightweight, compositor-only atmospheric scene backdrop reacting to
 * combined local time period and live WMO weather condition.
 */
export function AtmosphereBackdrop({ timePeriod, weatherKey }: AtmosphereBackdropProps) {
  const showSunGlow =
    timePeriod !== 'night' && (weatherKey === 'clear' || weatherKey === 'partly-cloudy');
  const showStars =
    timePeriod === 'night' && (weatherKey === 'clear' || weatherKey === 'partly-cloudy');
  const showClouds = [
    'partly-cloudy',
    'cloudy',
    'overcast',
    'drizzle',
    'rain',
    'thunderstorm',
  ].includes(weatherKey);
  const rainCount =
    weatherKey === 'thunderstorm'
      ? 34
      : weatherKey === 'rain'
        ? 28
        : weatherKey === 'drizzle'
          ? 16
          : 0;
  const snowCount = weatherKey === 'snow' ? 26 : 0;
  const showFog = weatherKey === 'fog';
  const showLightning = weatherKey === 'thunderstorm';

  const stars = useMemo(() => makeParticles(36, 3), []);
  const raindrops = useMemo(() => makeParticles(rainCount, 7), [rainCount]);
  const snowflakes = useMemo(() => makeParticles(snowCount, 13), [snowCount]);

  const cloudLayers = useMemo(() => {
    const dense = weatherKey === 'overcast' || weatherKey === 'thunderstorm';
    const medium = weatherKey === 'cloudy' || weatherKey === 'rain';
    const count = dense ? 5 : medium ? 4 : 2;
    return Array.from({ length: count }, (_, idx) => ({
      id: idx,
      top: 4 + idx * 11,
      width: 280 + idx * 95,
      height: 76 + idx * 18,
      duration: 46 + idx * 18,
      delay: -(idx * 13),
      opacity: dense ? 0.45 : medium ? 0.34 : 0.25,
    }));
  }, [weatherKey]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Solar / Dawn / Sunset Radiant Glow */}
      {showSunGlow && (
        <div
          className="anim-sun-glow absolute rounded-full blur-3xl"
          style={{
            width: '44vw',
            height: '44vw',
            maxWidth: '580px',
            maxHeight: '580px',
            right: '-6%',
            top: timePeriod === 'morning' ? '6%' : timePeriod === 'evening' ? '18%' : '-8%',
            background: 'radial-gradient(circle, var(--sky-glow) 0%, transparent 70%)',
          }}
        />
      )}

      {/* Horizon glow strip during sunrise & sunset */}
      {(timePeriod === 'morning' || timePeriod === 'evening') && weatherKey !== 'thunderstorm' && (
        <div
          className="absolute inset-x-0 bottom-0 h-[38vh] opacity-50"
          style={{
            background:
              timePeriod === 'morning'
                ? 'radial-gradient(ellipse 80% 55% at 75% 100%, rgba(255, 215, 145, 0.48), transparent 72%)'
                : 'radial-gradient(ellipse 85% 60% at 65% 100%, rgba(244, 114, 102, 0.42), transparent 72%)',
          }}
        />
      )}

      {/* Clear / Partly Cloudy Night Starfield */}
      {showStars && (
        <div className="absolute inset-0">
          {stars.map((star) => (
            <span
              key={star.id}
              className="anim-star absolute rounded-full bg-white"
              style={{
                left: `${star.left}%`,
                top: `${star.top}%`,
                width: `${star.size * 2.4}px`,
                height: `${star.size * 2.4}px`,
                animationDuration: `${2.8 + star.duration * 1.8}s`,
                animationDelay: `${star.delay}s`,
                opacity: star.opacity,
              }}
            />
          ))}
        </div>
      )}

      {/* Drifting Atmospheric Cloud Bands */}
      {showClouds && (
        <div className="absolute inset-0">
          {cloudLayers.map((cloud) => (
            <div
              key={cloud.id}
              className="anim-cloud-drift absolute rounded-full blur-2xl"
              style={{
                top: `${cloud.top}%`,
                left: '-20%',
                width: `${cloud.width}px`,
                height: `${cloud.height}px`,
                background: 'var(--cloud-tint)',
                opacity: cloud.opacity,
                animationDuration: `${cloud.duration}s`,
                animationDelay: `${cloud.delay}s`,
              }}
            />
          ))}
        </div>
      )}

      {/* Rain / Drizzle / Storm Streaks */}
      {rainCount > 0 && (
        <div className="absolute inset-0">
          {raindrops.map((drop) => (
            <span
              key={drop.id}
              className="anim-rain-drop absolute top-0 rounded-full"
              style={{
                left: `${drop.left}%`,
                width: weatherKey === 'drizzle' ? '1px' : '1.5px',
                height: weatherKey === 'drizzle' ? '20px' : `${30 + drop.size * 18}px`,
                background: 'linear-gradient(180deg, transparent 0%, var(--particle-rain) 100%)',
                animationDuration: `${weatherKey === 'drizzle' ? drop.duration * 1.15 : drop.duration * 0.62}s`,
                animationDelay: `${drop.delay * 0.45}s`,
              }}
            />
          ))}
        </div>
      )}

      {/* Snowflakes (Strictly Active Snow WMO Conditions Only) */}
      {snowCount > 0 && (
        <div className="absolute inset-0">
          {snowflakes.map((flake) => (
            <span
              key={flake.id}
              className="anim-snow-flake absolute top-0 rounded-full"
              style={{
                left: `${flake.left}%`,
                width: `${3.5 + flake.size * 4}px`,
                height: `${3.5 + flake.size * 4}px`,
                background: 'var(--particle-snow)',
                boxShadow: '0 0 6px rgba(255,255,255,0.45)',
                animationDuration: `${4.6 + flake.duration * 3.2}s`,
                animationDelay: `${flake.delay}s`,
              }}
            />
          ))}
        </div>
      )}

      {/* Fog & Low-Visibility Mist Bands */}
      {showFog && (
        <>
          <div
            className="anim-fog absolute inset-x-[-8%] top-[12%] h-[34vh] rounded-full blur-3xl"
            style={{ background: 'var(--fog-tint)' }}
          />
          <div
            className="anim-fog absolute inset-x-[-8%] bottom-[8%] h-[38vh] rounded-full blur-3xl"
            style={{ background: 'var(--fog-tint)', animationDelay: '-7s' }}
          />
        </>
      )}

      {/* Subtle Distant Thunderstorm Sheet Flash */}
      {showLightning && (
        <div
          className="anim-lightning absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 65% 20%, rgba(226, 238, 255, 0.45), transparent 62%)',
          }}
        />
      )}
    </div>
  );
}
