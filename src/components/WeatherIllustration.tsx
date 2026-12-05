import { useId } from 'react';
import type { TimePeriod, WeatherConditionKey } from '../types/weather';

interface WeatherIllustrationProps {
  condition: WeatherConditionKey;
  isNight: boolean;
  timePeriod?: TimePeriod;
  size?: 'hero' | 'md' | 'sm';
  className?: string;
}

/**
 * Dimensional, realistic vector weather artwork tuned to both meteorological
 * condition and local lighting (sunrise warm amber, bright daylight, sunset coral, night indigo).
 */
export function WeatherIllustration({
  condition,
  isNight,
  timePeriod = 'afternoon',
  size = 'hero',
  className = '',
}: WeatherIllustrationProps) {
  const uid = useId().replace(/:/g, '');
  const dims =
    size === 'hero'
      ? 'w-36 h-36 sm:w-48 sm:h-48 lg:w-56 lg:h-56'
      : size === 'md'
        ? 'w-12 h-12'
        : 'w-9 h-9';
  const bobClass = size === 'hero' ? 'anim-hero-bob' : '';

  const sunCore = `sun-core-${uid}`;
  const sunHalo = `sun-halo-${uid}`;
  const moonGrad = `moon-${uid}`;
  const cloudLight = `cloud-l-${uid}`;
  const cloudBack = `cloud-b-${uid}`;
  const stormGrad = `storm-${uid}`;
  const dropShadow = `drop-${uid}`;

  const isWarmHour = timePeriod === 'morning' || timePeriod === 'evening';
  const cloudTopColor = isNight ? '#DCE7F8' : isWarmHour ? '#FFF8EE' : '#FFFFFF';
  const cloudBottomColor = isNight ? '#7087A8' : isWarmHour ? '#E9C5AE' : '#C7D8EB';
  const backCloudColor = isNight ? '#4A5E7E' : isWarmHour ? '#D9A78B' : '#B5CBE3';

  return (
    <svg
      viewBox="0 0 140 140"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${dims} ${bobClass} ${className} shrink-0`}
      role="img"
      aria-label={`${condition.replace('-', ' ')} ${isNight ? 'night' : 'day'} weather illustration`}
    >
      <defs>
        <radialGradient id={sunHalo} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={isWarmHour ? '#FDE047' : '#FEF08A'} stopOpacity="0.65" />
          <stop offset="55%" stopColor={isWarmHour ? '#FB923C' : '#FBBF24'} stopOpacity="0.22" />
          <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={sunCore} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FFFBEB" />
          <stop offset="48%" stopColor="#FCD34D" />
          <stop offset="100%" stopColor={isWarmHour ? '#EA580C' : '#F59E0B'} />
        </radialGradient>
        <radialGradient id={moonGrad} cx="30%" cy="25%" r="75%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="55%" stopColor="#DBEAFE" />
          <stop offset="100%" stopColor="#7DA8E3" />
        </radialGradient>
        <linearGradient id={cloudLight} x1="50%" y1="5%" x2="50%" y2="98%">
          <stop offset="0%" stopColor={cloudTopColor} />
          <stop offset="68%" stopColor={isNight ? '#A4B9D6' : '#ECF4FC'} />
          <stop offset="100%" stopColor={cloudBottomColor} />
        </linearGradient>
        <linearGradient id={cloudBack} x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor={backCloudColor} stopOpacity="0.92" />
          <stop offset="100%" stopColor={isNight ? '#2F415E' : '#8FAAC7'} stopOpacity="0.88" />
        </linearGradient>
        <linearGradient id={stormGrad} x1="45%" y1="0%" x2="55%" y2="100%">
          <stop offset="0%" stopColor="#7C8EA6" />
          <stop offset="55%" stopColor="#3B4D68" />
          <stop offset="100%" stopColor="#1B263B" />
        </linearGradient>
        <filter id={dropShadow} x="-15%" y="-15%" width="130%" height="135%">
          <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#0A192F" floodOpacity="0.22" />
        </filter>
      </defs>

      {/* CLEAR — SUNNY */}
      {condition === 'clear' && !isNight && (
        <g>
          <circle cx="70" cy="70" r="62" fill={`url(#${sunHalo})`} />
          <g className={size === 'hero' ? 'anim-sun-spin' : ''}>
            {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((angle) => (
              <line
                key={angle}
                x1="70"
                y1="14"
                x2="70"
                y2="25"
                stroke="#FDE68A"
                strokeWidth={angle % 60 === 0 ? '3.8' : '2.2'}
                strokeOpacity={angle % 60 === 0 ? '0.92' : '0.58'}
                strokeLinecap="round"
                transform={`rotate(${angle} 70 70)`}
              />
            ))}
          </g>
          <circle cx="70" cy="70" r="32" fill={`url(#${sunCore})`} filter={`url(#${dropShadow})`} />
          <ellipse cx="60" cy="58" rx="11" ry="7" fill="#FFFFFF" fillOpacity="0.34" transform="rotate(-24 60 58)" />
        </g>
      )}

      {/* CLEAR — NIGHT MOON & STARS */}
      {condition === 'clear' && isNight && (
        <g>
          <circle cx="68" cy="70" r="56" fill="#60A5FA" fillOpacity="0.14" />
          <path
            d="M84 88C66.3 88 52 73.7 52 56C52 47.4 55.4 39.6 60.9 33.8C44.5 36.4 32 50.6 32 67.8C32 86.9 47.5 102.4 66.6 102.4C82.6 102.4 96.1 91.5 100 76.8C95.7 83.6 90.2 88 84 88Z"
            fill={`url(#${moonGrad})`}
            filter={`url(#${dropShadow})`}
          />
          <circle cx="48" cy="76" r="4.5" fill="#93B7E8" fillOpacity="0.32" />
          <circle cx="60" cy="89" r="3" fill="#93B7E8" fillOpacity="0.28" />
          <circle cx="44" cy="60" r="2.2" fill="#93B7E8" fillOpacity="0.25" />
          {/* Crisp 4-point stars */}
          <path d="M98 30L100 36L106 38L100 40L98 46L96 40L90 38L96 36Z" fill="#E0F2FE" />
          <circle cx="112" cy="54" r="2.2" fill="#BAE6FD" />
          <circle cx="34" cy="34" r="2.4" fill="#E0F2FE" />
          <circle cx="106" cy="96" r="1.8" fill="#BAE6FD" fillOpacity="0.8" />
        </g>
      )}

      {/* PARTLY CLOUDY */}
      {condition === 'partly-cloudy' && (
        <g>
          {!isNight ? (
            <g>
              <circle cx="90" cy="48" r="36" fill={`url(#${sunHalo})`} />
              <circle cx="90" cy="48" r="22" fill={`url(#${sunCore})`} />
            </g>
          ) : (
            <g>
              <circle cx="92" cy="46" r="30" fill="#60A5FA" fillOpacity="0.14" />
              <path
                d="M100 58C90 58 82 50 82 40C82 35.4 83.7 31.2 86.5 28C77.7 29.6 71 37.2 71 46.5C71 56.8 79.4 65.2 89.7 65.2C98 65.2 105.1 59.6 107.4 52C105.2 55.6 102.8 58 100 58Z"
                fill={`url(#${moonGrad})`}
              />
              <circle cx="114" cy="30" r="2" fill="#E0F2FE" />
            </g>
          )}
          <path
            d="M34 102H100C111.5 102 120.5 93 120.5 81.8C120.5 71.4 112.5 62.9 102.3 61.9C99.1 49.4 87.8 40 74.3 40C58.3 40 45.3 53 45.3 69C45.3 69.9 45.3 70.8 45.4 71.6C35.8 72.7 28.4 80.8 28.4 90.6C28.4 97 30.8 102 34 102Z"
            fill={`url(#${cloudLight})`}
            filter={`url(#${dropShadow})`}
          />
          <ellipse cx="64" cy="60" rx="18" ry="10" fill="#FFFFFF" fillOpacity="0.34" />
        </g>
      )}

      {/* CLOUDY */}
      {condition === 'cloudy' && (
        <g>
          <path
            d="M46 74H104C112.6 74 119.5 67.2 119.5 58.8C119.5 51 113.5 44.6 105.8 43.8C103.4 34.4 94.9 27.5 84.7 27.5C72.7 27.5 62.9 37.3 62.9 49.3C62.9 50 62.9 50.6 63 51.3C55.8 52.1 50.2 58.2 50.2 65.6C50.2 70.4 49 74 46 74Z"
            fill={`url(#${cloudBack})`}
          />
          <path
            d="M28 104H96C107.6 104 117 94.8 117 83.4C117 72.9 108.9 64.2 98.6 63.1C95.3 50.4 83.9 41 70.2 41C54 41 40.9 54.1 40.9 70.3C40.9 71.2 40.9 72.1 41 73C31.4 74.1 24 82.3 24 92.2C24 98.8 25.8 104 28 104Z"
            fill={`url(#${cloudLight})`}
            filter={`url(#${dropShadow})`}
          />
        </g>
      )}

      {/* OVERCAST */}
      {condition === 'overcast' && (
        <g>
          <path
            d="M36 70H104C113 70 120 63 120 54.2C120 46 113.8 39.3 105.8 38.4C103.3 28.6 94.5 21.5 83.8 21.5C71.2 21.5 61 31.7 61 44.3C61 45 61 45.7 61.1 46.4C53.6 47.3 47.8 53.7 47.8 61.4C47.8 66.5 44 70 36 70Z"
            fill="#64748B"
            fillOpacity="0.78"
          />
          <path
            d="M24 104H98C109.8 104 119.4 94.6 119.4 83C119.4 72.2 111.1 63.4 100.6 62.2C97.2 49.2 85.5 39.6 71.4 39.6C54.8 39.6 41.4 53 41.4 69.6C41.4 70.5 41.4 71.4 41.5 72.3C31.6 73.5 24 81.9 24 92C24 98.7 23.4 104 24 104Z"
            fill="#94A3B8"
            filter={`url(#${dropShadow})`}
          />
        </g>
      )}

      {/* DRIZZLE */}
      {condition === 'drizzle' && (
        <g>
          <path
            d="M30 86H98C109 86 118 77.3 118 66.5C118 56.5 110.2 48.3 100.3 47.2C97.2 35.1 86.2 26 73 26C57.4 26 44.8 38.6 44.8 54.2C44.8 55 44.8 55.9 44.9 56.7C35.7 57.8 28.6 65.6 28.6 75C28.6 81.2 28.8 86 30 86Z"
            fill={`url(#${cloudLight})`}
            filter={`url(#${dropShadow})`}
          />
          {[42, 60, 78, 96].map((x, i) => (
            <line
              key={x}
              x1={x}
              y1={96 + (i % 2) * 6}
              x2={x - 4}
              y2={110 + (i % 2) * 6}
              stroke="#7DD3FC"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
          ))}
        </g>
      )}

      {/* RAIN */}
      {condition === 'rain' && (
        <g>
          <path
            d="M44 64H102C110 64 116.5 57.7 116.5 49.8C116.5 42.5 110.8 36.5 103.6 35.8C101.4 27 93.4 20.5 83.8 20.5C72.5 20.5 63.4 29.6 63.4 40.9C63.4 41.5 63.4 42.1 63.5 42.7C56.8 43.5 51.6 49.2 51.6 56.1C51.6 60.7 48.5 64 44 64Z"
            fill={`url(#${cloudBack})`}
          />
          <path
            d="M28 84H98C109.2 84 118.2 75.2 118.2 64.4C118.2 54.3 110.4 46 100.4 45C97.2 32.8 86.1 23.8 72.8 23.8C57.1 23.8 44.4 36.5 44.4 52.2C44.4 53 44.4 53.9 44.5 54.7C35.2 55.8 28 63.6 28 73.1C28 79.4 27.6 84 28 84Z"
            fill={isNight ? `url(#${stormGrad})` : `url(#${cloudLight})`}
            filter={`url(#${dropShadow})`}
          />
          {[40, 56, 72, 88, 102].map((x, idx) => (
            <line
              key={x}
              x1={x}
              y1={93 + (idx % 2) * 5}
              x2={x - 7}
              y2={115 + (idx % 2) * 5}
              stroke="#38BDF8"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
          ))}
        </g>
      )}

      {/* THUNDERSTORM */}
      {condition === 'thunderstorm' && (
        <g>
          <path
            d="M26 82H100C111.2 82 120.2 73.2 120.2 62.4C120.2 52.3 112.4 44 102.4 43C99.2 30.8 88.1 21.8 74.8 21.8C59.1 21.8 46.4 34.5 46.4 50.2C46.4 51 46.4 51.9 46.5 52.7C37.2 53.8 30 61.6 30 71.1C30 77.4 26 82 26 82Z"
            fill={`url(#${stormGrad})`}
            filter={`url(#${dropShadow})`}
          />
          {/* Electric golden lightning bolt */}
          <path
            d="M74 74L58 100H70L63 125L88 93H75L82 74H74Z"
            fill="#FBBF24"
            stroke="#FEF3C7"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <line x1="42" y1="92" x2="36" y2="108" stroke="#60A5FA" strokeWidth="3.8" strokeLinecap="round" />
          <line x1="100" y1="92" x2="94" y2="108" stroke="#60A5FA" strokeWidth="3.8" strokeLinecap="round" />
        </g>
      )}

      {/* SNOW */}
      {condition === 'snow' && (
        <g>
          <path
            d="M28 84H98C109.2 84 118.2 75.2 118.2 64.4C118.2 54.3 110.4 46 100.4 45C97.2 32.8 86.1 23.8 72.8 23.8C57.1 23.8 44.4 36.5 44.4 52.2C44.4 53 44.4 53.9 44.5 54.7C35.2 55.8 28 63.6 28 73.1C28 79.4 27.6 84 28 84Z"
            fill={`url(#${cloudLight})`}
            filter={`url(#${dropShadow})`}
          />
          {[
            { cx: 44, cy: 100 },
            { cx: 68, cy: 106 },
            { cx: 92, cy: 99 },
            { cx: 56, cy: 120 },
            { cx: 82, cy: 119 },
          ].map((pt, i) => (
            <g key={i} stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round">
              <line x1={pt.cx - 5} y1={pt.cy} x2={pt.cx + 5} y2={pt.cy} />
              <line x1={pt.cx} y1={pt.cy - 5} x2={pt.cx} y2={pt.cy + 5} />
              <line x1={pt.cx - 3.5} y1={pt.cy - 3.5} x2={pt.cx + 3.5} y2={pt.cy + 3.5} />
              <line x1={pt.cx + 3.5} y1={pt.cy - 3.5} x2={pt.cx - 3.5} y2={pt.cy + 3.5} />
            </g>
          ))}
        </g>
      )}

      {/* FOG / MIST */}
      {condition === 'fog' && (
        <g>
          <path
            d="M34 72H96C106 72 114 64.2 114 54.6C114 45.6 107 38.2 98.2 37.3C95.4 26.4 85.4 18.4 73.6 18.4C59.5 18.4 48.2 29.7 48.2 43.8C48.2 44.6 48.2 45.3 48.3 46C40 47 33.6 54 33.6 62.5C33.6 68 34 72 34 72Z"
            fill={`url(#${cloudLight})`}
            fillOpacity="0.88"
            filter={`url(#${dropShadow})`}
          />
          <line x1="22" y1="86" x2="118" y2="86" stroke="#F1F5F9" strokeWidth="6" strokeLinecap="round" strokeOpacity="0.92" />
          <line x1="34" y1="100" x2="108" y2="100" stroke="#E2E8F0" strokeWidth="6" strokeLinecap="round" strokeOpacity="0.78" />
          <line x1="26" y1="114" x2="94" y2="114" stroke="#CBD5E1" strokeWidth="5.5" strokeLinecap="round" strokeOpacity="0.64" />
        </g>
      )}
    </svg>
  );
}
