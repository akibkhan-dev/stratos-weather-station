import { BarChart3, CalendarDays, ClipboardList, CloudSun, Info } from 'lucide-react';
import type { ActiveSection } from '../types/weather';

interface MobileBottomNavProps {
  activeSection: ActiveSection;
  onSelectSection: (section: ActiveSection) => void;
}

const MOBILE_TABS: Array<{
  id: ActiveSection;
  label: string;
  Icon: typeof CloudSun;
}> = [
  { id: 'overview', label: 'Overview', Icon: CloudSun },
  { id: 'forecast', label: 'Forecast', Icon: CalendarDays },
  { id: 'charts', label: 'Charts', Icon: BarChart3 },
  { id: 'reports', label: 'Reports', Icon: ClipboardList },
  { id: 'about', label: 'About', Icon: Info },
];

export function MobileBottomNav({ activeSection, onSelectSection }: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="weather-bottom-nav fixed inset-x-0 bottom-0 z-40 border-t md:hidden"
    >
      <div className="grid h-15 grid-cols-5 items-center px-1">
        {MOBILE_TABS.map(({ id, label, Icon }) => {
          const active = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectSection(id)}
              className="relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors"
              style={{
                color: active ? 'var(--accent-primary)' : 'var(--text-muted)',
              }}
              aria-current={active ? 'page' : undefined}
            >
              {active && (
                <span
                  className="absolute top-0 h-0.5 w-8 rounded-full"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                />
              )}
              <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 1.8} aria-hidden="true" />
              <span className="text-[10px] font-semibold tracking-tight">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
