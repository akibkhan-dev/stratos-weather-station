import { Play, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  fetchAboutFromBackend,
  fetchHealthFromBackend,
  runExpressTestEndpoint,
} from '../lib/weatherEngine';
import type { AboutPayload, SystemHealthPayload } from '../types/weather';

export function AboutProjectSection() {
  const [about, setAbout] = useState<AboutPayload | null>(null);
  const [health, setHealth] = useState<SystemHealthPayload | null>(null);
  const [testResult, setTestResult] = useState<Record<string, unknown> | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const [aboutData, healthData] = await Promise.all([
          fetchAboutFromBackend(),
          fetchHealthFromBackend(),
        ]);
        setAbout(aboutData);
        setHealth(healthData);
      } catch {
        // Silently defer if restarting
      }
    })();
  }, []);

  const handleRunTest = async () => {
    setTesting(true);
    try {
      const res = await runExpressTestEndpoint();
      setTestResult(res);
      const freshHealth = await fetchHealthFromBackend();
      setHealth(freshHealth);
    } finally {
      setTesting(false);
    }
  };

  return (
    <section aria-label="About Stratos Weather" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div className="hero-sky-text">
          <h2 className="text-base font-semibold tracking-tight sm:text-lg">
            About Stratos Weather
          </h2>
          <p className="text-xs opacity-85">
            Node.js + Express.js backend architecture and live endpoint verification
          </p>
        </div>

        <button
          type="button"
          onClick={handleRunTest}
          disabled={testing}
          className="hero-sky-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{testing ? 'Testing /api/test…' : 'Verify Express API (/api/test)'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="weather-card space-y-4 rounded-3xl p-5 sm:p-6 lg:col-span-5">
          <div>
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              {about?.name || 'Stratos Weather'}
            </h3>
            <p className="mt-2 text-xs leading-relaxed sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
              {about?.summary ||
                'A full-stack Node.js and Express.js dynamic weather application adapting to live browser geolocation, real sunrise/sunset time periods, and Open-Meteo WMO conditions.'}
            </p>
          </div>

          <div
            className="space-y-2 border-t pt-4"
            style={{ borderColor: 'var(--border-card-inner)' }}
          >
            <p className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              <ShieldCheck className="h-4 w-4 text-emerald-500" aria-hidden="true" />
              <span>Location Privacy Guarantee</span>
            </p>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {about?.architecture.privacyCommitment ||
                'Browser GPS coordinates are processed strictly in-flight and never saved permanently or written to server logs.'}
            </p>
          </div>

          {health && (
            <dl
              className="grid grid-cols-2 gap-3 border-t pt-4 text-xs"
              style={{ borderColor: 'var(--border-card-inner)' }}
            >
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Server Status</dt>
                <dd className="mt-0.5 font-mono-tabular font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {health.status} · {health.runtime.nodeVersion}
                </dd>
              </div>
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Uptime</dt>
                <dd className="mt-0.5 font-mono-tabular font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {Math.round(health.uptimeSeconds)}s · {health.runtime.heapUsedMb} MB
                </dd>
              </div>
              {health.storage && (
                <div className="col-span-2">
                  <dt style={{ color: 'var(--text-muted)' }}>Report Persistence</dt>
                  <dd className="mt-0.5 font-mono-tabular font-medium" style={{ color: 'var(--text-primary)' }}>
                    {health.storage.mode}
                  </dd>
                </div>
              )}
            </dl>
          )}

          {testResult && (
            <div
              className="rounded-xl border p-3 font-mono-tabular text-[11px]"
              style={{
                borderColor: 'var(--border-card-inner)',
                backgroundColor: 'var(--surface-elevated)',
                color: 'var(--text-primary)',
              }}
            >
              <p className="font-semibold">
                GET /api/test → HTTP {String(testResult.httpStatus)} (X-Response-Time:{' '}
                {String(testResult.responseTimeHeader || 'measured')})
              </p>
              <pre className="mt-1.5 overflow-x-auto whitespace-pre-wrap opacity-85">
                {JSON.stringify(testResult.payload, null, 2)}
              </pre>
            </div>
          )}
        </div>

        <div className="weather-card space-y-5 rounded-3xl p-5 sm:p-6 lg:col-span-7">
          <div>
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Express.js Middleware & Modular Frontend Stack
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1.5 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  Server Middleware Pipeline
                </p>
                <ul className="space-y-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {(about?.architecture.middleware || []).map((item) => (
                    <li key={item}>· {item}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  Static ES Modules (public/js/)
                </p>
                <ul className="space-y-1 font-mono-tabular text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {(about?.architecture.frontendModules || []).map((mod) => (
                    <li key={mod}>{mod}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <div className="border-t pt-4" style={{ borderColor: 'var(--border-card-inner)' }}>
            <h3 className="mb-2.5 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              REST API Endpoints
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <tbody className="divide-y" style={{ borderColor: 'var(--border-card-inner)' }}>
                  {(about?.endpoints || []).map((ep) => (
                    <tr key={`${ep.method}-${ep.path}`}>
                      <td className="py-2 pr-3 font-mono-tabular font-semibold" style={{ color: 'var(--accent-primary)' }}>
                        {ep.method}
                      </td>
                      <td className="py-2 pr-3 font-mono-tabular" style={{ color: 'var(--text-primary)' }}>
                        {ep.path}
                      </td>
                      <td className="py-2" style={{ color: 'var(--text-secondary)' }}>
                        {ep.description}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
