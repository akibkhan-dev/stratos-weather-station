import { Compass } from 'lucide-react';

interface WeatherSkeletonProps {
  statusMessage: string;
}

export function WeatherSkeleton({ statusMessage }: WeatherSkeletonProps) {
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      {/* Live Location / Fetch Progress Banner */}
      <div className="weather-card flex items-center gap-3 rounded-2xl px-5 py-4">
        <Compass className="h-5 w-5 animate-spin shrink-0" style={{ color: 'var(--accent-primary)' }} />
        <div>
          <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            {statusMessage}
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Resolving live coordinates and retrieving real-time Open-Meteo telemetry
          </p>
        </div>
      </div>

      {/* Hero Skeleton */}
      <div className="weather-card rounded-3xl p-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="h-4 w-48 animate-pulse rounded-lg bg-current opacity-15" />
            <div className="h-10 w-72 animate-pulse rounded-xl bg-current opacity-15" />
            <div className="h-24 w-44 animate-pulse rounded-2xl bg-current opacity-15" />
          </div>
          <div className="space-y-4 lg:col-span-5">
            <div className="ml-auto h-32 w-32 animate-pulse rounded-full bg-current opacity-15" />
            <div className="grid grid-cols-2 gap-4 pt-4">
              <div className="h-12 animate-pulse rounded-xl bg-current opacity-10" />
              <div className="h-12 animate-pulse rounded-xl bg-current opacity-10" />
            </div>
          </div>
        </div>
      </div>

      {/* Metrics Grid Skeleton */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="weather-card h-28 animate-pulse rounded-2xl p-5" />
        ))}
      </div>
    </div>
  );
}
