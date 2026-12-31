import { Copy, Plus } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import type { AppSettings, Client, PlanEntry } from '../types/plan.ts';
import { createId } from '../storage/usePlanStore.ts';
import {
  WEEKDAY_NAMES_KO,
  buildCalendarWeeks,
  buildEntryBreakdownMap,
  formatCompactTimeRange,
  formatHours,
  formatHoursWithHoliday,
  getAgencyForEntry,
  parseTimeToMinutes,
  validatePlanEntry,
} from '../utils/calculations.ts';
import { getEntryWorkerAgencyLabel } from '../utils/export.ts';
import { addDays, getStatutoryHolidayName, getWeekday, isHolidayDate } from '../utils/holidays.ts';
import { EntryModal } from './EntryModal.tsx';

interface CalendarTabProps {
  yearMonth: string;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  selectedClientId: string;
  clients: Client[];
  entries: PlanEntry[];
  settings: AppSettings;
  onSaveEntry: (entry: PlanEntry) => void;
  onAddManyEntries: (entries: PlanEntry[]) => void;
  onDeleteEntry: (entryId: string) => void;
  onGoToClients: () => void;
}

// 'ALL' = 통합 | 'OTHER' = 타지원사만 | agency.id = 해당 기관만
export function CalendarTab({
  yearMonth,
  selectedDate,
  onSelectDate,
  selectedClientId,
  clients,
  entries,
  settings,
  onSaveEntry,
  onAddManyEntries,
  onDeleteEntry,
  onGoToClients,
}: CalendarTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<PlanEntry | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [calendarScope, setCalendarScope] = useState<string>('ALL');

  const clientsById: Record<string, Client> = {};
  for (const c of clients) clientsById[c.id] = c;

  const hasExtraAgencies = settings.agencies.length > 1;
  const hasCoworkers = settings.coworkers.length > 0;
  const showScopeTabs = hasExtraAgencies || hasCoworkers;

  const resolvedScope =
    calendarScope === 'ALL' ||
    (calendarScope === 'OTHER' && hasCoworkers) ||
    settings.agencies.some((a) => a.id === calendarScope)
      ? calendarScope
      : 'ALL';

  const activeAgencyObj = settings.agencies.find((a) => a.id === resolvedScope) ?? null;

  const scopedEntries = entries.filter((e) => {
    const matchesClient = selectedClientId === 'ALL' || e.clientId === selectedClientId;
    if (!matchesClient) return false;
    if (resolvedScope === 'ALL') return true;
    if (resolvedScope === 'OTHER') return e.workerRole === 'other';
    return e.workerRole !== 'other' && getAgencyForEntry(e.agencyId, settings).id === resolvedScope;
  });

  const weekLimitEntries =
    activeAgencyObj !== null
      ? entries.filter(
          (e) =>
            e.workerRole !== 'other' &&
            getAgencyForEntry(e.agencyId, settings).id === activeAgencyObj.id,
        )
      : entries;

  const weeks = buildCalendarWeeks(yearMonth, weekLimitEntries, settings);
  const breakdownMap = buildEntryBreakdownMap(entries, settings);
  const orderedWeekdays =
    settings.weekStartsOn === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];

  const selectedDayEntries = scopedEntries
    .filter((e) => e.date === selectedDate)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const selectedHoliday = getStatutoryHolidayName(selectedDate, settings);

  const handleCopyFromOffset = (offsetDays: number, label: string) => {
    const sourceDate = addDays(selectedDate, offsetDays);
    const sourceEntries = scopedEntries.filter((e) => e.date === sourceDate);
    if (sourceEntries.length === 0) {
      setCopyFeedback(`${label} 일정 없음`);
      return;
    }

    const simulated = [...entries];
    const copied: PlanEntry[] = [];
    let skipped = 0;

    for (const src of sourceEntries) {
      const candidate: PlanEntry = {
        ...src,
        id: createId('entry'),
        date: selectedDate,
        fromRoutineId: undefined,
      };
      const check = validatePlanEntry(candidate, simulated, settings);
      if (
        check.selfOverlaps.length > 0 ||
        check.exceedsAgencyDailyLimit ||
        check.exceedsAgencyWeeklyLimit
      ) {
        skipped += 1;
        continue;
      }
      simulated.push(candidate);
      copied.push(candidate);
    }

    if (copied.length > 0) {
      onAddManyEntries(copied);
    }
    setCopyFeedback(
      skipped > 0
        ? `${copied.length}건 복사 (${skipped}건 한도/중복 제외)`
        : `${label} ${copied.length}건 복사됨`,
    );
  };

  if (clients.length === 0) {
    return (
      <div className="tab-pane" style={{ justifyContent: 'center' }}>
        <div className="card" style={{ textAlign: 'center', padding: '28px 16px' }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>담당 이용자를 먼저 등록해 주세요</h2>
          <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--text-muted)' }}>
            이용자를 등록하면 달력에서 날짜를 눌러 바로 시간을 입력할 수 있습니다.
          </p>
          <button type="button" className="btn btn-primary" onClick={onGoToClients}>
            이용자 등록하러 가기
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="tab-pane">
      {showScopeTabs && (
        <div className="segmented-bar" role="tablist" aria-label="달력 보기 구분">
          <button
            type="button"
            className={`seg-tab ${resolvedScope === 'ALL' ? 'active' : ''}`}
            onClick={() => setCalendarScope('ALL')}
          >
            통합
          </button>
          {settings.agencies.map((ag) => (
            <button
              key={ag.id}
              type="button"
              className={`seg-tab ${resolvedScope === ag.id ? 'active' : ''}`}
              style={
                resolvedScope === ag.id
                  ? { background: ag.color, borderColor: ag.color }
                  : undefined
              }
              onClick={() => setCalendarScope(ag.id)}
            >
              {ag.shortName}
            </button>
          ))}
          {hasCoworkers && (
            <button
              type="button"
              className={`seg-tab ${resolvedScope === 'OTHER' ? 'active' : ''}`}
              style={
                resolvedScope === 'OTHER'
                  ? { background: '#475569', borderColor: '#475569' }
                  : undefined
              }
              onClick={() => setCalendarScope('OTHER')}
            >
              타지원사
            </button>
          )}
        </div>
      )}

      {/* 화면 높이에 딱 맞게 줄어드는 고정 월별 달력 */}
      <div className="card calendar-card">
        <div
          className="calendar-grid"
          style={{ '--week-rows': weeks.length } as CSSProperties}
        >
          {orderedWeekdays.map((wd) => (
            <div
              key={wd}
              className={`cal-head ${wd === 0 ? 'sun' : wd === 6 ? 'sat' : ''}`}
            >
              {WEEKDAY_NAMES_KO[wd]}
            </div>
          ))}
          <div className="cal-head" style={{ color: 'var(--primary)' }}>
            주간
          </div>

          {weeks.map((week) => {
            const weekSelfWeightedMins = week.selfWeightedWorkMinutes;
            const weekOtherWeightedMins = week.otherWeightedWorkMinutes;
            const weekCombinedWeightedMins = weekSelfWeightedMins + weekOtherWeightedMins;

            const weekDisplayLabel =
              resolvedScope === 'OTHER'
                ? `${formatHours(weekOtherWeightedMins)}h`
                : activeAgencyObj
                  ? `${formatHours(weekSelfWeightedMins)}h`
                  : `${formatHours(weekCombinedWeightedMins)}h`;

            // 전체(통합) 달력에서는 두 기관 합산이 주 40시간을 넘어도 에러 표시하지 않음.
            // 개별 기관 탭에서만 해당 기관의 주간 한도 초과 여부를 표시.
            const weekOverClass =
              activeAgencyObj === null
                ? ''
                : week.hasAnyAgencyOver
                  ? 'over'
                  : week.hasAnyAgencyNearFull
                    ? 'full'
                    : '';

            return (
              <div key={week.weekStart} style={{ display: 'contents' }}>
                {week.days.map((dateStr, idx) => {
                  if (!dateStr) {
                    return <div key={`${week.weekStart}-empty-${idx}`} className="cal-day empty" />;
                  }

                  const dayNum = Number(dateStr.slice(8, 10));
                  const wd = getWeekday(dateStr);
                  const holidayName = getStatutoryHolidayName(dateStr, settings);
                  const isHoliday = isHolidayDate(dateStr, settings);
                  const dayEntries = scopedEntries
                    .filter((e) => e.date === dateStr)
                    .sort((a, b) => a.startTime.localeCompare(b.startTime));

                  const selfEntries = dayEntries.filter((e) => e.workerRole !== 'other');
                  const otherEntries = dayEntries.filter((e) => e.workerRole === 'other');

                  const daySelfBreakdowns = selfEntries.map((e) => breakdownMap[e.id]);
                  const dayOtherBreakdowns = otherEntries.map((e) => breakdownMap[e.id]);

                  const daySelfMins = daySelfBreakdowns.reduce((s, b) => s + (b?.workMinutes ?? 0), 0);
                  const daySelfWeightedMins = daySelfBreakdowns.reduce(
                    (s, b) => s + (b?.weightedWorkMinutes ?? 0),
                    0,
                  );
                  const dayOtherMins = dayOtherBreakdowns.reduce((s, b) => s + (b?.workMinutes ?? 0), 0);
                  const dayOtherWeightedMins = dayOtherBreakdowns.reduce(
                    (s, b) => s + (b?.weightedWorkMinutes ?? 0),
                    0,
                  );

                  const isOverDaily =
                    activeAgencyObj === null
                      ? false
                      : entries
                          .filter(
                            (e) =>
                              e.date === dateStr &&
                              e.workerRole !== 'other' &&
                              getAgencyForEntry(e.agencyId, settings).id === activeAgencyObj.id,
                          )
                          .reduce(
                            (s, e) => s + (breakdownMap[e.id]?.workMinutes ?? 0),
                            0,
                          ) >
                        activeAgencyObj.dailyLimitHours * 60;

                  const isSelected = dateStr === selectedDate;
                  const uniqueClientIds = Array.from(new Set(dayEntries.map((e) => e.clientId)));
                  const bgClass = isHoliday || wd === 0 ? 'sun-bg' : wd === 6 ? 'sat-bg' : '';

                  // 타지원사 탭이거나, 통합 탭에서 타지원사 일정만 있는 날도 동일한 상단 중앙 총시간 + 중앙 대형 시각으로 표시
                  const showOtherAsPrimary =
                    resolvedScope === 'OTHER' || (daySelfMins === 0 && dayOtherMins > 0);
                  const primaryMins = showOtherAsPrimary ? dayOtherMins : daySelfMins;
                  const primaryWeightedMins = showOtherAsPrimary
                    ? dayOtherWeightedMins
                    : daySelfWeightedMins;

                  // 두 기관 이상 등 복수 일정이 있는 날: 가장 먼저 시작한 시작시각 ~ 가장 늦게 끝나는 종료시각 표시
                  const displayEntries = showOtherAsPrimary ? otherEntries : selfEntries;
                  const earliestStart =
                    displayEntries.length > 0
                      ? displayEntries.reduce(
                          (min, e) =>
                            parseTimeToMinutes(e.startTime) < parseTimeToMinutes(min.startTime)
                              ? e
                              : min,
                          displayEntries[0],
                        ).startTime
                      : '';
                  const latestEnd =
                    displayEntries.length > 0
                      ? displayEntries.reduce((max, e) => {
                          const curStart = parseTimeToMinutes(e.startTime);
                          let curEnd = parseTimeToMinutes(e.endTime);
                          if (curEnd <= curStart) curEnd += 1440;
                          const maxStart = parseTimeToMinutes(max.startTime);
                          let maxEnd = parseTimeToMinutes(max.endTime);
                          if (maxEnd <= maxStart) maxEnd += 1440;
                          return curEnd > maxEnd ? e : max;
                        }, displayEntries[0]).endTime
                      : '';

                  const hasEntryClass =
                    daySelfMins > 0
                      ? 'has-self'
                      : dayOtherMins > 0
                        ? 'has-other'
                        : '';
                  const hasHolidayBonus = isHoliday && primaryWeightedMins !== primaryMins;

                  return (
                    <button
                      key={dateStr}
                      type="button"
                      className={`cal-day ${bgClass} ${hasEntryClass} ${isSelected ? 'selected' : ''} ${isOverDaily ? 'over-limit' : ''}`}
                      onClick={() => {
                        onSelectDate(dateStr);
                        setCopyFeedback(null);
                        setEditingEntry(null);
                        setModalOpen(true);
                      }}
                    >
                      {/* 상단: 날짜 + 공휴일명 */}
                      <div className="cal-day-top">
                        <span
                          className={`cal-day-num ${holidayName || wd === 0 ? 'holiday' : wd === 6 ? 'sat' : ''}`}
                        >
                          {dayNum}
                        </span>
                        {holidayName && <span className="cal-holiday-dot">{holidayName}</span>}
                      </div>

                      {/* 상단 중앙: 총 시간 (본인/타지원사 동일 위치, 일·공휴일 1.5배 괄호 잘림 방지) */}
                      {primaryMins > 0 && (
                        <div className="cal-hours-wrap">
                          <span
                            className={`cal-hours-pill ${
                              isOverDaily
                                ? 'over'
                                : hasHolidayBonus
                                  ? 'holiday-weighted'
                                  : showOtherAsPrimary
                                    ? 'other'
                                    : ''
                            }`}
                          >
                            {showOtherAsPrimary && resolvedScope === 'ALL' ? '타' : ''}
                            {formatHours(primaryMins)}h
                            {hasHolidayBonus && (
                              <span className="bonus-paren">
                                ({formatHours(primaryWeightedMins)})
                              </span>
                            )}
                          </span>
                        </div>
                      )}

                      {/* 중앙: 통합은 최초 시작~최종 종료 2줄 대형 표시, 개별 기관은 잘림 없는 축약 파트별 시간 표시 */}
                      {displayEntries.length > 0 ? (
                        activeAgencyObj && displayEntries.length > 1 ? (
                          <div className="cal-parts-list">
                            {displayEntries
                              .slice()
                              .sort((a, b) => a.startTime.localeCompare(b.startTime))
                              .slice(0, 3)
                              .map((part) => (
                                <span key={part.id} className="cal-part-line">
                                  {formatCompactTimeRange(part.startTime, part.endTime)}
                                </span>
                              ))}
                          </div>
                        ) : (
                          <div className="cal-times-block">
                            <span className="cal-time-start">{earliestStart}</span>
                            <span className="cal-time-end">{latestEnd}</span>
                          </div>
                        )
                      ) : (
                        <div className="cal-times-block" />
                      )}

                      {/* 하단 좌측: 통합 탭에서 본인+타지원사 모두 있는 날의 보조 타지원사 배지 */}
                      {((!showOtherAsPrimary && dayOtherMins > 0) || uniqueClientIds.length > 1) && (
                        <div className="cal-day-bottom">
                          {!showOtherAsPrimary && dayOtherMins > 0 ? (
                            <span className="cal-hours-pill other">
                              타{formatHoursWithHoliday(dayOtherMins, dayOtherWeightedMins, isHoliday)}
                            </span>
                          ) : (
                            uniqueClientIds.slice(0, 3).map((cid) => (
                              <span
                                key={cid}
                                className="color-dot"
                                style={{
                                  width: 4,
                                  height: 4,
                                  background: clientsById[cid]?.color ?? '#0f766e',
                                }}
                              />
                            ))
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}

                <div
                  className={`cal-week-total ${weekOverClass}`}
                  title={`실근로 ${formatHours(week.selfWorkMinutes + week.otherWorkMinutes)}h / 1.5배 적용 ${formatHours(weekCombinedWeightedMins)}h`}
                >
                  <span>{weekDisplayLabel}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 하단 컴팩트 1줄 선택 날짜 요약 바 */}
      <div className="card selected-day-bar">
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13 }}>
            <strong>
              {Number(selectedDate.slice(5, 7))}/{Number(selectedDate.slice(8, 10))}(
              {WEEKDAY_NAMES_KO[getWeekday(selectedDate)]})
            </strong>
            {selectedHoliday && <span className="badge badge-danger">{selectedHoliday}</span>}
            {copyFeedback && (
              <span style={{ fontSize: 11, color: 'var(--primary)', fontWeight: 600 }}>
                {copyFeedback}
              </span>
            )}
          </div>
          <div
            style={{
              fontSize: 11,
              color: 'var(--text-muted)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {selectedDayEntries.length === 0
              ? '일정 없음 · 날짜를 눌러 바로 입력'
              : selectedDayEntries
                  .map((e) => {
                    const b = breakdownMap[e.id];
                    return `${clientsById[e.clientId]?.name ?? '-'} ${e.startTime}~${e.endTime} ${formatHoursWithHoliday(b.workMinutes, b.weightedWorkMinutes, b.isHoliday)}(${getEntryWorkerAgencyLabel(e, settings)})`;
                  })
                  .join(' / ')}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => handleCopyFromOffset(-1, '어제')}
            title="어제 일정 복사"
          >
            <Copy size={13} /> 어제복사
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setEditingEntry(null);
              setModalOpen(true);
            }}
          >
            <Plus size={14} /> 입력
          </button>
        </div>
      </div>

      {modalOpen && (
        <EntryModal
          initialDate={selectedDate}
          editingEntry={editingEntry}
          defaultClientId={selectedClientId === 'ALL' ? undefined : selectedClientId}
          defaultAgencyId={activeAgencyObj?.id}
          defaultWorkerRole={resolvedScope === 'OTHER' ? 'other' : 'self'}
          clients={clients}
          allEntries={entries}
          settings={settings}
          onSave={onSaveEntry}
          onSaveMany={onAddManyEntries}
          onDelete={onDeleteEntry}
          onClose={() => setModalOpen(false)}
        />
      )}
    </div>
  );
}
