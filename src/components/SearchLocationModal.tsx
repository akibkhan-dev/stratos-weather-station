import { Compass, MapPin, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { searchCitiesFromBackend } from '../lib/weatherEngine';
import type { ResolvedLocation } from '../types/weather';

interface SearchLocationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectCity: (location: ResolvedLocation) => void;
  onDetectGps: () => void;
  isDetectingGps: boolean;
}

const POPULAR_STATIONS: ResolvedLocation[] = [
  { name: 'Tokyo', admin1: 'Tokyo', country: 'Japan', latitude: 35.6762, longitude: 139.6503 },
  { name: 'New York', admin1: 'New York', country: 'United States', latitude: 40.7128, longitude: -74.006 },
  { name: 'Reykjavik', admin1: 'Capital Region', country: 'Iceland', latitude: 64.1466, longitude: -21.9426 },
  { name: 'Sydney', admin1: 'New South Wales', country: 'Australia', latitude: -33.8688, longitude: 151.2093 },
  { name: 'Mumbai', admin1: 'Maharashtra', country: 'India', latitude: 19.076, longitude: 72.8777 },
  { name: 'Zurich', admin1: 'Zurich', country: 'Switzerland', latitude: 47.3769, longitude: 8.5417 },
];

export function SearchLocationModal({
  isOpen,
  onClose,
  onSelectCity,
  onDetectGps,
  isDetectingGps,
}: SearchLocationModalProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ResolvedLocation[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 60);
    } else {
      setQuery('');
      setResults([]);
      setError(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setError(null);
      setLoading(false);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const matches = await searchCitiesFromBackend(trimmed);
        setResults(matches);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to search cities.');
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 320);

    return () => clearTimeout(timer);
  }, [query, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="search-city-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="weather-card-strong w-full max-w-lg rounded-t-3xl p-5 shadow-2xl sm:rounded-2xl sm:p-6">
        {/* Mobile grab affordance */}
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-current opacity-20 sm:hidden" />

        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 id="search-city-title" className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
            Search Global Location
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg cursor-pointer transition-opacity hover:opacity-80"
            style={{ color: 'var(--text-secondary)' }}
            aria-label="Close search dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Search Input */}
        <div className="relative mb-4">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type city, town, or region (e.g. Oslo, Cairo, Seattle)..."
            className="w-full min-h-[46px] rounded-xl border pl-10 pr-4 text-sm outline-none transition-colors"
            style={{
              backgroundColor: 'var(--surface-input)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        {/* Use Current GPS Button */}
        <button
          type="button"
          onClick={() => {
            onDetectGps();
            onClose();
          }}
          disabled={isDetectingGps}
          className="mb-4 flex w-full min-h-[44px] items-center justify-between rounded-xl border px-4 py-2.5 text-left text-sm font-medium cursor-pointer transition-colors"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--accent-soft)',
            color: 'var(--text-primary)',
          }}
        >
          <span className="flex items-center gap-2.5">
            <Compass className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} />
            <span>Detect My Current GPS Location</span>
          </span>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Browser Geolocation
          </span>
        </button>

        {/* Live Results */}
        <div className="max-h-72 overflow-y-auto">
          {loading && (
            <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              Searching Open-Meteo geocoding directory…
            </p>
          )}

          {error && (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-600 dark:text-rose-300">
              {error}
            </p>
          )}

          {!loading && !error && query.trim().length >= 2 && results.length === 0 && (
            <p className="py-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              No locations matched “{query.trim()}”. Try another spelling or nearby city.
            </p>
          )}

          {!loading && results.length > 0 && (
            <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {results.map((loc, idx) => (
                <li key={`${loc.latitude}-${loc.longitude}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCity(loc);
                      onClose();
                    }}
                    className="flex w-full min-h-[52px] items-center justify-between gap-3 px-2 py-2.5 text-left cursor-pointer rounded-lg transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {loc.name}
                      </p>
                      <p className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                        {[loc.admin1, loc.country].filter(Boolean).join(', ')}
                      </p>
                    </div>
                    <span className="font-mono-tabular text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>
                      {loc.latitude.toFixed(2)}°, {loc.longitude.toFixed(2)}°
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {/* Quick Global Stations when search box is empty */}
          {query.trim().length < 2 && (
            <div>
              <p className="mb-2 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Quick Global Reference Cities (live Open-Meteo weather)
              </p>
              <div className="grid grid-cols-2 gap-2">
                {POPULAR_STATIONS.map((station) => (
                  <button
                    key={station.name}
                    type="button"
                    onClick={() => {
                      onSelectCity(station);
                      onClose();
                    }}
                    className="flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium cursor-pointer transition-colors hover:opacity-85"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--surface-elevated)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <MapPin className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                    <span className="truncate">
                      {station.name}, {station.country}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
