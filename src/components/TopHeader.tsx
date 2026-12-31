import { CalendarHeart, ChevronLeft, ChevronRight } from 'lucide-react';
import { getAppConfig } from '../config/appConfig.ts';
import type { AppSettings, Client, PlanEntry } from '../types/plan.ts';
import {
  buildCalendarWeeks,
  formatCurrency,
  formatHours,
  getClientVoucherTotalHours,
  summarizeEntries,
} from '../utils/calculations.ts';

interface TopHeaderProps {
  yearMonth: string;
  onChangeMonth: (offset: number) => void;
  clients: Client[];
  selectedClientId: string;
  onSelectClient: (clientId: string) => void;
  entries: PlanEntry[];
  settings: AppSettings;
}

export function TopHeader({
  yearMonth,
  onChangeMonth,
  clients,
  selectedClientId,
  onSelectClient,
  entries,
  settings,
}: TopHeaderProps) {
  const [year, month] = yearMonth.split('-').map(Number);
  const { isDevBuild, branch } = getAppConfig();

  const monthEntries = entries.filter(
    (e) =>
      e.date.startsWith(yearMonth) &&
      (selectedClientId === 'ALL' || e.clientId === selectedClientId),
  );
  const summary = summarizeEntries(monthEntries, settings);

  const weeks = buildCalendarWeeks(yearMonth, entries, settings);
  const overAgencyWeeks = weeks.filter((w) => w.hasAnyAgencyOver).length;

  const agencyMaxMinutes: Record<string, number> = {};
  for (const a of settings.agencies) agencyMaxMinutes[a.id] = 0;
  for (const w of weeks) {
    for (const u of w.agencyUsages) {
      agencyMaxMinutes[u.agency.id] = Math.max(
        agencyMaxMinutes[u.agency.id] ?? 0,
        u.workMinutes,
      );
    }
  }

  const selectedClient =
    selectedClientId === 'ALL' ? null : clients.find((c) => c.id === selectedClientId) ?? null;
  const voucherHours = selectedClient ? getClientVoucherTotalHours(selectedClient) : null;
  const remainingVoucher =
    voucherHours !== null ? voucherHours - summary.totalWeightedWorkMinutes / 60 : null;

  return (
    <header className="top-header">
      <div className="header-row">
        <div className="brand-title">
          <CalendarHeart size={18} />
          <span>활동지원</span>
          {isDevBuild && (
            <span
              className="badge badge-warn"
              title={`개발 브랜치 빌드 (${branch})`}
              style={{ fontSize: 9, padding: '1px 5px', lineHeight: 1.2 }}
            >
              DEV
            </span>
          )}
        </div>

        {clients.length > 0 && (
          <select
            className="header-client-select"
            value={selectedClientId}
            onChange={(e) => onSelectClient(e.target.value)}
            aria-label="이용자 필터"
          >
            <option value="ALL">전체 이용자 ({clients.length})</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}

        <div className="month-nav">
          <button type="button" onClick={() => onChangeMonth(-1)} aria-label="이전 달">
            <ChevronLeft size={16} />
          </button>
          <span className="month-label">
            {year}.{String(month).padStart(2, '0')}
          </span>
          <button type="button" onClick={() => onChangeMonth(1)} aria-label="다음 달">
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className="header-summary-strip">
        {selectedClient ? (
          <span>
            나{' '}
            <strong style={{ color: 'var(--primary)' }}>
              {formatHours(summary.selfWeightedWorkMinutes)}h
            </strong>
            {summary.otherWeightedWorkMinutes > 0 && (
              <> + 타 <strong>{formatHours(summary.otherWeightedWorkMinutes)}h</strong></>
            )}
            {' / '}
            {voucherHours}h (
            <strong
              style={{
                color:
                  remainingVoucher !== null && remainingVoucher < 0
                    ? 'var(--danger)'
                    : 'var(--primary)',
              }}
            >
              {remainingVoucher !== null && remainingVoucher < 0
                ? `${voucherHours}h중 ${formatHours(summary.totalWeightedWorkMinutes)}h (+${Math.abs(remainingVoucher).toFixed(1)}h 오버)`
                : `잔여 ${remainingVoucher?.toFixed(1)}h`}
            </strong>
            )
          </span>
        ) : (
          <span>
            월 합계{' '}
            <strong style={{ color: 'var(--primary)' }}>
              {formatHours(summary.selfWeightedWorkMinutes)}h
            </strong>
            {summary.otherWeightedWorkMinutes > 0 && (
              <> · 타 {formatHours(summary.otherWeightedWorkMinutes)}h</>
            )}
            {' · '}
            <strong>{formatCurrency(summary.estimatedPay)}</strong>
          </span>
        )}

        <span
          style={{
            fontWeight: 700,
            color: overAgencyWeeks > 0 ? 'var(--danger)' : 'var(--primary)',
          }}
        >
          {overAgencyWeeks > 0
            ? `한도초과 ${overAgencyWeeks}주`
            : settings.agencies
                .slice(0, 3)
                .map(
                  (a) =>
                    `${a.shortName} ${formatHours(agencyMaxMinutes[a.id] ?? 0)}/${a.weeklyLimitHours}`,
                )
                .join(' · ')}
        </span>
      </div>
    </header>
  );
}
