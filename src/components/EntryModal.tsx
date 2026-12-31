import {
  AlertTriangle,
  ArrowRight,
  Building2,
  ChevronDown,
  ChevronUp,
  Clock,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { ActivityCategory, AppSettings, Client, PlanEntry, WorkerRole } from '../types/plan.ts';
import { ACTIVITY_CATEGORY_LABELS, ACTIVITY_PRESET_TAGS } from '../types/plan.ts';
import { createId } from '../storage/usePlanStore.ts';
import {
  WEEKDAY_NAMES_KO,
  calculateEntryBreakdown,
  formatCompactTimeRange,
  formatCurrency,
  formatHours,
  formatHoursWithHoliday,
  getAgencyForEntry,
  getAlreadyHolidayBonusedMinutesForDate,
  getClientVoucherTotalHours,
  minutesToTimeString,
  parseTimeToMinutes,
  splitTimeAcrossAgencies,
  splitTimeInterleavedAcrossAgencies,
  summarizeEntries,
  validatePlanEntry,
} from '../utils/calculations.ts';
import { getCoworkerDisplayName } from '../utils/export.ts';
import { getWeekday } from '../utils/holidays.ts';

interface EntryModalProps {
  initialDate: string;
  editingEntry?: PlanEntry | null;
  defaultClientId?: string;
  defaultAgencyId?: string;
  defaultWorkerRole?: WorkerRole;
  clients: Client[];
  allEntries: PlanEntry[];
  settings: AppSettings;
  onSave: (entry: PlanEntry) => void;
  onSaveMany?: (entries: PlanEntry[]) => void;
  onDelete?: (entryId: string) => void;
  onClose: () => void;
}

type SplitMode = 'auto_limit' | 'half' | 'custom';
type SplitStyle = 'interleaved' | 'sequential';

function getSmartInitialTimes(date: string, allEntries: PlanEntry[]): { start: string; end: string } {
  const sameDay = allEntries
    .filter((e) => e.date === date)
    .sort((a, b) => a.endTime.localeCompare(b.endTime));
  if (sameDay.length === 0) {
    return { start: '09:00', end: '13:00' };
  }
  const lastEnd = sameDay[sameDay.length - 1].endTime;
  const lastEndMin = parseTimeToMinutes(lastEnd);
  if (lastEndMin >= 1140) {
    return { start: '09:00', end: '13:00' };
  }
  const nextEndMin = Math.min(1440, lastEndMin + 240);
  return {
    start: lastEnd,
    end: minutesToTimeString(nextEndMin),
  };
}

function pickInitialEntry(
  initialDate: string,
  allEntries: PlanEntry[],
  explicitEditing: PlanEntry | null | undefined,
  defaultClientId: string | undefined,
  defaultAgencyId: string | undefined,
  defaultWorkerRole: WorkerRole | undefined,
  settings: AppSettings,
): PlanEntry | null {
  if (explicitEditing) return explicitEditing;

  const sameDay = allEntries
    .filter((e) => e.date === initialDate)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  if (sameDay.length === 0) return null;

  const filtered = sameDay.filter((e) => {
    if (defaultClientId && e.clientId !== defaultClientId) return false;
    if (defaultWorkerRole === 'other') return e.workerRole === 'other';
    if (defaultAgencyId) {
      return e.workerRole !== 'other' && getAgencyForEntry(e.agencyId, settings).id === defaultAgencyId;
    }
    return true;
  });

  return filtered[0] ?? sameDay[0];
}

export function EntryModal({
  initialDate,
  editingEntry,
  defaultClientId,
  defaultAgencyId,
  defaultWorkerRole,
  clients,
  allEntries,
  settings,
  onSave,
  onSaveMany,
  onDelete,
  onClose,
}: EntryModalProps) {
  const firstActiveClient = clients.find((c) => c.active) ?? clients[0];
  const clientsById: Record<string, Client> = {};
  for (const c of clients) clientsById[c.id] = c;

  const hasExtraAgencies = settings.agencies.length > 1;
  const hasCoworkers = settings.coworkers.length > 0;

  const initialSelectedEntry = pickInitialEntry(
    initialDate,
    allEntries,
    editingEntry,
    defaultClientId,
    defaultAgencyId,
    defaultWorkerRole,
    settings,
  );

  const initialClientObj =
    clientsById[initialSelectedEntry?.clientId ?? defaultClientId ?? firstActiveClient?.id ?? ''];
  const resolvedDefaultAgencyId =
    initialSelectedEntry?.agencyId ??
    defaultAgencyId ??
    initialClientObj?.defaultAgencyId ??
    settings.agencies[0]?.id ??
    'agency-1';

  const [activeEditEntry, setActiveEditEntry] = useState<PlanEntry | null>(initialSelectedEntry);
  const initialTimes = initialSelectedEntry
    ? { start: initialSelectedEntry.startTime, end: initialSelectedEntry.endTime }
    : getSmartInitialTimes(initialDate, allEntries);

  const [workerRole, setWorkerRole] = useState<WorkerRole>(
    initialSelectedEntry?.workerRole ?? (hasCoworkers ? defaultWorkerRole ?? 'self' : 'self'),
  );
  const [agencyId, setAgencyId] = useState<string>(resolvedDefaultAgencyId);
  const [coworkerId, setCoworkerId] = useState<string>(
    initialSelectedEntry?.coworkerId ?? settings.coworkers[0]?.id ?? '',
  );

  // 기관 2곳 이상일 때 분할 배정 상태 (새 본인 일정에서만 활성화)
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splitStyle, setSplitStyle] = useState<SplitStyle>('interleaved');
  const [crossBreakMinutes, setCrossBreakMinutes] = useState<number>(60);
  const [secondAgencyId, setSecondAgencyId] = useState<string>(
    settings.agencies.find((a) => a.id !== resolvedDefaultAgencyId)?.id ??
      settings.agencies[1]?.id ??
      resolvedDefaultAgencyId,
  );
  const [splitMode, setSplitMode] = useState<SplitMode>('half');
  const [customFirstHours, setCustomFirstHours] = useState<number>(4);
  const [breakAMinutes, setBreakAMinutes] = useState<number>(0);
  const [gapMinutes, setGapMinutes] = useState<number>(0);
  const [breakBMinutes, setBreakBMinutes] = useState<number>(0);

  const [clientId, setClientId] = useState(
    initialSelectedEntry?.clientId ?? defaultClientId ?? firstActiveClient?.id ?? '',
  );
  const [date, setDate] = useState(initialSelectedEntry?.date ?? initialDate);
  const [startTime, setStartTime] = useState(initialTimes.start);
  const [endTime, setEndTime] = useState(initialTimes.end);
  const [breakMinutes, setBreakMinutes] = useState<number>(initialSelectedEntry?.breakMinutes ?? 0);
  const [category, setCategory] = useState<ActivityCategory>(
    initialSelectedEntry?.category ?? 'physical',
  );
  const [tags, setTags] = useState<string[]>(initialSelectedEntry?.tags ?? []);
  const [activityDetails, setActivityDetails] = useState(
    initialSelectedEntry?.activityDetails ?? '',
  );
  const [note, setNote] = useState(initialSelectedEntry?.note ?? '');
  const [tagsExpanded, setTagsExpanded] = useState(false);

  const canOfferSplit = !activeEditEntry && workerRole === 'self' && hasExtraAgencies;
  const isSplitActive = canOfferSplit && splitEnabled;

  const sameDayEntries = allEntries
    .filter((e) => e.date === date)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const candidate = {
    clientId,
    date,
    startTime,
    endTime,
    breakMinutes: isSplitActive ? breakAMinutes + breakBMinutes : breakMinutes,
    workerRole,
    agencyId,
  };
  const alreadyHolidayBonused = getAlreadyHolidayBonusedMinutesForDate(
    allEntries,
    date,
    workerRole,
    agencyId,
    settings,
    activeEditEntry?.id,
  );
  const breakdown = calculateEntryBreakdown(candidate, settings, alreadyHolidayBonused);
  const validation = validatePlanEntry(candidate, allEntries, settings, activeEditEntry?.id);
  const selectedAgency = getAgencyForEntry(agencyId, settings);
  const secondAgency = getAgencyForEntry(secondAgencyId, settings);
  const isBreakShort = !isSplitActive && workerRole === 'self' && breakMinutes < breakdown.requiredBreakMinutes;

  // 분할 배정 시 A기관 실근로시간 계산
  const spanTotal = (() => {
    const s = parseTimeToMinutes(startTime);
    let e = parseTimeToMinutes(endTime);
    if (e <= s) e += 1440;
    return Math.max(0, e - s);
  })();
  const availableWorkTotal =
    splitStyle === 'interleaved'
      ? spanTotal
      : Math.max(0, spanTotal - breakAMinutes - gapMinutes - breakBMinutes);
  const autoLimitFirstWork = Math.min(
    availableWorkTotal,
    Math.max(30, Math.min(validation.dailyRemainingBefore, validation.weeklyRemainingBefore)),
  );
  const targetFirstWorkMinutes =
    splitMode === 'auto_limit'
      ? autoLimitFirstWork
      : splitMode === 'half'
        ? Math.floor(availableWorkTotal / 2 / 30) * 30
        : Math.round(customFirstHours * 60);

  const splitResult = isSplitActive
    ? splitStyle === 'interleaved'
      ? splitTimeInterleavedAcrossAgencies({
          startTime,
          endTime,
          firstAgencyId: selectedAgency.id,
          secondAgencyId: secondAgency.id,
          firstWorkMinutes: targetFirstWorkMinutes,
          crossBreakMinutes,
        })
      : splitTimeAcrossAgencies({
          startTime,
          endTime,
          firstAgencyId: selectedAgency.id,
          secondAgencyId: secondAgency.id,
          firstWorkMinutes: targetFirstWorkMinutes,
          breakAMinutes,
          gapMinutes,
          breakBMinutes,
        })
    : null;

  const selectedClient = clientsById[clientId];
  const yearMonth = date.slice(0, 7);
  const clientMonthEntries = allEntries.filter(
    (e) => e.clientId === clientId && e.date.startsWith(yearMonth) && e.id !== activeEditEntry?.id,
  );
  const clientMonthSummary = summarizeEntries(clientMonthEntries, settings);
  const clientVoucherTotal = selectedClient ? getClientVoucherTotalHours(selectedClient) : 0;
  const effectiveWeightedMinutes =
    isSplitActive && splitResult?.valid
      ? splitResult.segments.reduce(
          (sum, seg) =>
            sum +
            calculateEntryBreakdown(
              {
                date,
                startTime: seg.startTime,
                endTime: seg.endTime,
                breakMinutes: seg.breakMinutes,
                workerRole: 'self',
              },
              settings,
            ).weightedWorkMinutes,
          0,
        )
      : breakdown.weightedWorkMinutes;

  const clientUsedAfterHours =
    (clientMonthSummary.totalWeightedWorkMinutes + effectiveWeightedMinutes) / 60;
  const clientRemainingAfterHours = clientVoucherTotal - clientUsedAfterHours;

  const handleClientChange = (nextClientId: string) => {
    setClientId(nextClientId);
    if (!activeEditEntry && !defaultAgencyId) {
      const nextClient = clientsById[nextClientId];
      if (nextClient?.defaultAgencyId) {
        setAgencyId(nextClient.defaultAgencyId);
      }
    }
  };

  const loadEntryForEdit = (entry: PlanEntry) => {
    setActiveEditEntry(entry);
    setSplitEnabled(false);
    setWorkerRole(entry.workerRole ?? 'self');
    setAgencyId(entry.agencyId ?? settings.agencies[0]?.id ?? 'agency-1');
    setCoworkerId(entry.coworkerId ?? settings.coworkers[0]?.id ?? '');
    setClientId(entry.clientId);
    setDate(entry.date);
    setStartTime(entry.startTime);
    setEndTime(entry.endTime);
    setBreakMinutes(entry.breakMinutes);
    setCategory(entry.category);
    setTags(entry.tags);
    setActivityDetails(entry.activityDetails);
    setNote(entry.note);
  };

  const resetForNewEntry = () => {
    const smart = getSmartInitialTimes(date, allEntries);
    setActiveEditEntry(null);
    setSplitEnabled(false);
    setWorkerRole(hasCoworkers ? defaultWorkerRole ?? 'self' : 'self');
    setAgencyId(defaultAgencyId ?? settings.agencies[0]?.id ?? 'agency-1');
    setCoworkerId(settings.coworkers[0]?.id ?? '');
    setStartTime(smart.start);
    setEndTime(smart.end);
    setBreakMinutes(0);
    setCategory('physical');
    setTags([]);
    setActivityDetails('');
    setNote('');
  };

  const toggleTag = (tag: string) => {
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId) return;

    if (isSplitActive && splitResult?.valid && onSaveMany) {
      const newEntries: PlanEntry[] = splitResult.segments.map((seg, idx) => {
        const segAgency =
          seg.agencyId === selectedAgency.id ? selectedAgency : secondAgency;
        const autoLabel =
          splitStyle === 'interleaved'
            ? `교차분할(${segAgency.shortName} ${idx < 2 ? '1차' : '2차'})`
            : idx === 0
              ? `분할시작(${selectedAgency.shortName})`
              : `분할종료(${secondAgency.shortName})`;
        return {
          id: createId('entry'),
          clientId,
          date,
          startTime: seg.startTime,
          endTime: seg.endTime,
          breakMinutes: seg.breakMinutes,
          category,
          activityDetails: activityDetails.trim(),
          tags,
          note: [note.trim(), autoLabel].filter(Boolean).join(' · '),
          workerRole: 'self',
          agencyId: seg.agencyId,
        };
      });
      onSaveMany(newEntries);
      onClose();
      return;
    }

    if (!validation.validTime) return;
    const chosenCoworker = settings.coworkers.find((c) => c.id === coworkerId);
    onSave({
      id: activeEditEntry?.id ?? createId('entry'),
      clientId,
      date,
      startTime,
      endTime,
      breakMinutes,
      category,
      activityDetails: activityDetails.trim(),
      tags,
      note: note.trim(),
      workerRole,
      agencyId: selectedAgency.id,
      coworkerId: workerRole === 'other' ? chosenCoworker?.id : undefined,
      coworkerName: workerRole === 'other' ? chosenCoworker?.name : undefined,
      fromRoutineId: activeEditEntry?.fromRoutineId,
    });
    onClose();
  };

  const dateLabel = `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일 (${WEEKDAY_NAMES_KO[getWeekday(date)]})`;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal-sheet" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>
            {activeEditEntry ? `${dateLabel} 일정 수정` : `${dateLabel} 시간 입력`}
          </h3>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="닫기">
            <X size={16} />
          </button>
        </div>

        {/* 같은 날 일정 전환 바 */}
        {sameDayEntries.length > 0 && (
          <div className="segmented-bar" aria-label="이 날 일정 전환">
            {sameDayEntries.map((item) => {
              const isActive = activeEditEntry?.id === item.id;
              const roleShort =
                item.workerRole === 'other'
                  ? `타:${getCoworkerDisplayName(item, settings)}`
                  : hasExtraAgencies
                    ? getAgencyForEntry(item.agencyId, settings).shortName
                    : '';
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`chip-pill ${isActive ? 'active' : ''}`}
                  style={{ padding: '3px 9px', fontSize: 11 }}
                  onClick={() => loadEntryForEdit(item)}
                >
                  {roleShort ? `${roleShort} ` : ''}
                  {formatCompactTimeRange(item.startTime, item.endTime)}
                </button>
              );
            })}
            <button
              type="button"
              className={`chip-pill ${!activeEditEntry ? 'active' : ''}`}
              style={{ padding: '3px 9px', fontSize: 11 }}
              onClick={resetForNewEntry}
            >
              <Plus size={11} /> 추가
            </button>
          </div>
        )}

        {/* 본인 vs 타 지원사 */}
        {hasCoworkers && (
          <div className="grid-2">
            <button
              type="button"
              className={`btn btn-sm ${workerRole === 'self' ? 'btn-primary' : ''}`}
              onClick={() => setWorkerRole('self')}
            >
              <Building2 size={14} /> 내 일정
            </button>
            <button
              type="button"
              className={`btn btn-sm ${workerRole === 'other' ? 'btn-primary' : ''}`}
              onClick={() => {
                setWorkerRole('other');
                setSplitEnabled(false);
              }}
            >
              <Users size={14} /> 타 활동지원사
            </button>
          </div>
        )}

        {/* 소속 기관 선택 / 2개 기관 분할 배정 토글 */}
        {workerRole === 'self' && hasExtraAgencies && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
              {canOfferSplit && (
                <button
                  type="button"
                  className={`chip-pill ${splitEnabled ? 'active' : ''}`}
                  style={
                    splitEnabled
                      ? { background: '#7c3aed', borderColor: '#7c3aed' }
                      : { borderColor: '#7c3aed', color: '#6d28d9' }
                  }
                  onClick={() => setSplitEnabled((prev) => !prev)}
                >
                  기관 분할
                </button>
              )}
              {!isSplitActive &&
                settings.agencies.map((ag) => (
                  <button
                    key={ag.id}
                    type="button"
                    className={`chip-pill ${selectedAgency.id === ag.id ? 'active' : ''}`}
                    style={
                      selectedAgency.id === ag.id
                        ? { background: ag.color, borderColor: ag.color }
                        : undefined
                    }
                    onClick={() => setAgencyId(ag.id)}
                  >
                    <span
                      className="color-dot"
                      style={{ background: selectedAgency.id === ag.id ? '#fff' : ag.color }}
                    />
                    {ag.shortName}
                  </button>
                ))}
            </div>

            {isSplitActive && (
              <div
                style={{
                  background: '#f5f3ff',
                  border: '1px solid #ddd6fe',
                  borderRadius: 10,
                  padding: '8px 9px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  fontSize: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <select
                    className="select"
                    value={agencyId}
                    onChange={(e) => {
                      const nextFirst = e.target.value;
                      setAgencyId(nextFirst);
                      if (nextFirst === secondAgencyId) {
                        const alt = settings.agencies.find((a) => a.id !== nextFirst);
                        if (alt) setSecondAgencyId(alt.id);
                      }
                    }}
                  >
                    {settings.agencies.map((ag) => (
                      <option key={ag.id} value={ag.id}>
                        시작: {ag.shortName}
                      </option>
                    ))}
                  </select>
                  <ArrowRight size={15} style={{ flexShrink: 0, color: '#6d28d9' }} />
                  <select
                    className="select"
                    value={secondAgencyId}
                    onChange={(e) => setSecondAgencyId(e.target.value)}
                  >
                    {settings.agencies
                      .filter((ag) => ag.id !== agencyId)
                      .map((ag) => (
                        <option key={ag.id} value={ag.id}>
                          종료: {ag.shortName}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="grid-2" style={{ gap: 5 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${splitStyle === 'interleaved' ? 'btn-primary' : ''}`}
                    style={
                      splitStyle === 'interleaved'
                        ? { background: '#7c3aed', borderColor: '#7c3aed', fontSize: 11 }
                        : { fontSize: 11 }
                    }
                    onClick={() => setSplitStyle('interleaved')}
                  >
                    교차 분할 (무공백)
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${splitStyle === 'sequential' ? 'btn-primary' : ''}`}
                    style={
                      splitStyle === 'sequential'
                        ? { background: '#7c3aed', borderColor: '#7c3aed', fontSize: 11 }
                        : { fontSize: 11 }
                    }
                    onClick={() => setSplitStyle('sequential')}
                  >
                    순차 분할 (A→B)
                  </button>
                </div>

                <div className="grid-2" style={{ gap: 5 }}>
                  <select
                    className="select"
                    value={splitMode}
                    onChange={(e) => setSplitMode(e.target.value as SplitMode)}
                  >
                    <option value="half">절반 나누기 (50:50)</option>
                    <option value="auto_limit">{selectedAgency.shortName} 한도 자동 맞춤</option>
                    <option value="custom">{selectedAgency.shortName} 시간 직접 지정</option>
                  </select>
                  {splitMode === 'custom' ? (
                    <input
                      type="number"
                      min={1}
                      step="0.5"
                      className="input"
                      value={customFirstHours}
                      onChange={(e) =>
                        setCustomFirstHours(Math.max(1, Number(e.target.value) || 1))
                      }
                      placeholder="A기관 실근로(h)"
                    />
                  ) : splitStyle === 'interleaved' ? (
                    <select
                      className="select"
                      value={crossBreakMinutes}
                      onChange={(e) => setCrossBreakMinutes(Number(e.target.value))}
                    >
                      <option value={30}>교차 휴식 30분</option>
                      <option value={60}>교차 휴식 60분</option>
                    </select>
                  ) : null}
                </div>

                {splitStyle === 'sequential' && (
                  <div className="grid-3">
                    <div className="field-group">
                      <label className="field-label" style={{ fontSize: 10 }}>
                        {selectedAgency.shortName} 휴게
                      </label>
                      <select
                        className="select"
                        style={{ padding: '4px 6px', fontSize: 11 }}
                        value={breakAMinutes}
                        onChange={(e) => setBreakAMinutes(Number(e.target.value))}
                      >
                        <option value={0}>0분</option>
                        <option value={30}>30분</option>
                        <option value={60}>60분</option>
                      </select>
                    </div>
                    <div className="field-group">
                      <label className="field-label" style={{ fontSize: 10 }}>
                        전환 휴식
                      </label>
                      <select
                        className="select"
                        style={{ padding: '4px 6px', fontSize: 11 }}
                        value={gapMinutes}
                        onChange={(e) => setGapMinutes(Number(e.target.value))}
                      >
                        <option value={0}>0분</option>
                        <option value={30}>30분</option>
                        <option value={60}>60분</option>
                      </select>
                    </div>
                    <div className="field-group">
                      <label className="field-label" style={{ fontSize: 10 }}>
                        {secondAgency.shortName} 휴게
                      </label>
                      <select
                        className="select"
                        style={{ padding: '4px 6px', fontSize: 11 }}
                        value={breakBMinutes}
                        onChange={(e) => setBreakBMinutes(Number(e.target.value))}
                      >
                        <option value={0}>0분</option>
                        <option value={30}>30분</option>
                        <option value={60}>60분</option>
                      </select>
                    </div>
                  </div>
                )}

                {splitResult?.valid ? (
                  <div style={{ fontSize: 11, color: '#4c1d95', fontWeight: 700, lineHeight: 1.45 }}>
                    {splitStyle === 'interleaved' && splitResult.segments.length === 4 ? (
                      <>
                        <div>
                          • {selectedAgency.shortName} (
                          {formatHours(
                            splitResult.segments[0].workMinutes +
                              splitResult.segments[2].workMinutes,
                          )}
                          h): {splitResult.segments[0].startTime}~{splitResult.segments[0].endTime}{' '}
                          / {splitResult.segments[2].startTime}~{splitResult.segments[2].endTime}
                        </div>
                        <div>
                          • {secondAgency.shortName} (
                          {formatHours(
                            splitResult.segments[1].workMinutes +
                              splitResult.segments[3].workMinutes,
                          )}
                          h): {splitResult.segments[1].startTime}~{splitResult.segments[1].endTime}{' '}
                          / {splitResult.segments[3].startTime}~{splitResult.segments[3].endTime}
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          ① {selectedAgency.shortName}: {splitResult.segments[0].startTime}~
                          {splitResult.segments[0].endTime} (실근로{' '}
                          {formatHours(splitResult.segments[0].workMinutes)}h
                          {breakAMinutes > 0 ? ` · 휴게 ${breakAMinutes}분` : ''})
                          {breakAMinutes < splitResult.segments[0].requiredBreakMinutes && (
                            <span style={{ color: 'var(--danger)', marginLeft: 4 }}>
                              [필수휴게 {splitResult.segments[0].requiredBreakMinutes}분]
                            </span>
                          )}
                        </div>
                        <div>
                          ② {secondAgency.shortName}: {splitResult.segments[1].startTime}~
                          {splitResult.segments[1].endTime} (실근로{' '}
                          {formatHours(splitResult.segments[1].workMinutes)}h
                          {breakBMinutes > 0 ? ` · 휴게 ${breakBMinutes}분` : ''})
                          {breakBMinutes < splitResult.segments[1].requiredBreakMinutes && (
                            <span style={{ color: 'var(--danger)', marginLeft: 4 }}>
                              [필수휴게 {splitResult.segments[1].requiredBreakMinutes}분]
                            </span>
                          )}
                        </div>
                        {(breakAMinutes < splitResult.segments[0].requiredBreakMinutes ||
                          breakBMinutes < splitResult.segments[1].requiredBreakMinutes) && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ marginTop: 4, minHeight: 24, padding: '2px 8px', fontSize: 11 }}
                            onClick={() => {
                              setBreakAMinutes(
                                Math.max(
                                  breakAMinutes,
                                  splitResult.segments[0].requiredBreakMinutes,
                                ),
                              );
                              setBreakBMinutes(
                                Math.max(
                                  breakBMinutes,
                                  splitResult.segments[1].requiredBreakMinutes,
                                ),
                              );
                            }}
                          >
                            필수 휴게 자동 적용 (4h↑ 30분 / 8h↑ 60분)
                          </button>
                        )}
                      </>
                    )}
                  </div>
                ) : (
                  <div style={{ fontSize: 11, color: 'var(--danger)', fontWeight: 600 }}>
                    {splitResult?.error}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {workerRole === 'other' && hasCoworkers && (
          <div className="field-group">
            <label className="field-label">타 활동지원사 선택</label>
            <select
              className="select"
              value={coworkerId}
              onChange={(e) => setCoworkerId(e.target.value)}
            >
              {settings.coworkers.map((cw) => (
                <option key={cw.id} value={cw.id}>
                  {cw.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid-2">
          <div className="field-group">
            <label className="field-label">이용자</label>
            <select
              className="select"
              value={clientId}
              onChange={(e) => handleClientChange(e.target.value)}
              required
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label">날짜</label>
            <input
              type="date"
              className="input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
        </div>

        {/* 시작 시각 / 종료 시각 / (단일일 때만 휴게) */}
        <div className={isSplitActive ? 'grid-2' : 'grid-3'}>
          <div className="field-group">
            <label className="field-label">시작 시각</label>
            <input
              type="time"
              className="input"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              required
            />
          </div>
          <div className="field-group">
            <label className="field-label">종료 시각</label>
            <input
              type="time"
              className="input"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              required
            />
          </div>
          {!isSplitActive && (
            <div className="field-group">
              <label className="field-label">휴게(분)</label>
              <select
                className="select"
                value={breakMinutes}
                onChange={(e) => setBreakMinutes(Number(e.target.value))}
              >
                <option value={0}>없음</option>
                <option value={30}>30분</option>
                <option value={60}>60분</option>
                <option value={90}>90분</option>
              </select>
            </div>
          )}
        </div>

        {/* 실시간 계산 요약 */}
        {!isSplitActive && (
          <div
            style={{
              background: 'var(--surface-muted)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: '7px 10px',
              display: 'flex',
              flexDirection: 'column',
              gap: 3,
              fontSize: 12,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700 }}>
                <Clock size={13} />{' '}
                {formatHoursWithHoliday(
                  breakdown.workMinutes,
                  breakdown.weightedWorkMinutes,
                  breakdown.isHoliday,
                )}
                {breakdown.isHoliday && (
                  <span className="badge badge-warn">
                    {breakdown.holidayName ?? '휴일'} {settings.holidayMultiplier}배
                    (최대 {settings.holidayBonusCapHours ?? 4}h)
                  </span>
                )}
              </span>
              <span style={{ color: 'var(--primary)', fontWeight: 700 }}>
                {workerRole === 'self'
                  ? `예상 ${formatCurrency(breakdown.estimatedPay)}`
                  : '타지원사 근무'}
              </span>
            </div>

            {workerRole === 'self' && (
              <div style={{ color: 'var(--text-muted)', display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 11 }}>
                <span>
                  {selectedAgency.shortName} 일{' '}
                  <strong style={{ color: validation.exceedsAgencyDailyLimit ? 'var(--danger)' : 'inherit' }}>
                    {formatHours(validation.agencyDayMinutesAfter)}/{selectedAgency.dailyLimitHours}h
                  </strong>
                </span>
                <span>
                  주{' '}
                  <strong style={{ color: validation.exceedsAgencyWeeklyLimit ? 'var(--danger)' : 'inherit' }}>
                    {formatHours(validation.agencyWeekMinutesAfter)}/{selectedAgency.weeklyLimitHours}h
                  </strong>
                </span>
                {selectedClient && (
                  <span>
                    {clientRemainingAfterHours >= 0 ? (
                      <>
                        잔여{' '}
                        <strong style={{ color: 'var(--primary)' }}>
                          {clientRemainingAfterHours.toFixed(1)}h
                        </strong>
                      </>
                    ) : (
                      <strong style={{ color: 'var(--danger)' }}>
                        바우처 {clientVoucherTotal}h 중 {clientUsedAfterHours.toFixed(1)}h (+
                        {Math.abs(clientRemainingAfterHours).toFixed(1)}h 오버)
                      </strong>
                    )}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {!isSplitActive && isBreakShort && (
          <div className="alert alert-warn" style={{ padding: '6px 9px', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <AlertTriangle size={14} />
              필수 휴게 <strong>{breakdown.requiredBreakMinutes}분</strong> 미달 (4h↑ 30분 / 8h↑ 60분)
            </span>
            <button
              type="button"
              className="btn btn-sm"
              style={{ minHeight: 24, padding: '2px 7px', fontSize: 11, flexShrink: 0 }}
              onClick={() => setBreakMinutes(breakdown.requiredBreakMinutes)}
            >
              자동 적용
            </button>
          </div>
        )}

        {!isSplitActive && !validation.validTime && (
          <div className="alert alert-danger" style={{ padding: '6px 9px' }}>
            <AlertTriangle size={14} />
            <span>종료 시각과 휴게시간을 확인해 주세요.</span>
          </div>
        )}

        {validation.selfOverlaps.length > 0 && (
          <div className="alert alert-danger" style={{ padding: '6px 9px' }}>
            <AlertTriangle size={14} />
            <span>내 다른 일정({validation.selfOverlaps.length}건)과 시간이 겹칩니다.</span>
          </div>
        )}

        {validation.coworkerOverlaps.length > 0 && (
          <div className="alert alert-warn" style={{ padding: '6px 9px' }}>
            <AlertTriangle size={14} />
            <span>같은 이용자의 다른 일정과 시간이 겹칩니다. 교대 시간을 확인하세요.</span>
          </div>
        )}

        {!isSplitActive && (validation.exceedsAgencyDailyLimit || validation.exceedsAgencyWeeklyLimit) && (
          <div className="alert alert-warn" style={{ padding: '6px 9px' }}>
            <AlertTriangle size={14} />
            <span>
              {validation.exceedsAgencyDailyLimit
                ? `${selectedAgency.name} 1일 한도(${selectedAgency.dailyLimitHours}h) 초과`
                : `${selectedAgency.name} 주간 한도(${selectedAgency.weeklyLimitHours}h) 초과`}
            </span>
          </div>
        )}

        {/* 활동 유형(풀다운) + 세부 태그(접기/펼치기) */}
        <div className="grid-2">
          <div className="field-group">
            <label className="field-label">활동 유형</label>
            <select
              className="select"
              value={category}
              onChange={(e) => setCategory(e.target.value as ActivityCategory)}
            >
              {(Object.keys(ACTIVITY_CATEGORY_LABELS) as ActivityCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {ACTIVITY_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label">활동 태그</label>
            <button
              type="button"
              className="btn btn-sm"
              style={{ justifyContent: 'space-between', minHeight: 34 }}
              onClick={() => setTagsExpanded((prev) => !prev)}
            >
              <span>{tags.length > 0 ? `${tags.length}개 선택됨` : '태그 선택'}</span>
              {tagsExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
          </div>
        </div>

        {tagsExpanded && (
          <div className="tag-cloud">
            {ACTIVITY_PRESET_TAGS[category].map((tag) => (
              <button
                key={tag}
                type="button"
                className={`tag-chip ${tags.includes(tag) ? 'selected' : ''}`}
                onClick={() => toggleTag(tag)}
              >
                {tag}
              </button>
            ))}
          </div>
        )}

        <div className="grid-2">
          <div className="field-group">
            <label className="field-label">세부 내용</label>
            <input
              className="input"
              placeholder="예: 식사·산책"
              value={activityDetails}
              onChange={(e) => setActivityDetails(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label className="field-label">비고</label>
            <input
              className="input"
              placeholder="예: 병원 14:00"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          {activeEditEntry && onDelete && (
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                onDelete(activeEditEntry.id);
                onClose();
              }}
            >
              <Trash2 size={15} /> 삭제
            </button>
          )}
          <button
            type="submit"
            className="btn btn-primary"
            style={{ flex: 1 }}
            disabled={isSplitActive ? !splitResult?.valid || !clientId : !validation.validTime || !clientId}
          >
            {isSplitActive
              ? splitStyle === 'interleaved'
                ? '교차 분할 저장 (4건)'
                : '분할 저장 (2건)'
              : activeEditEntry
                ? '수정 저장'
                : '시간 등록'}
          </button>
        </div>
      </form>
    </div>
  );
}
