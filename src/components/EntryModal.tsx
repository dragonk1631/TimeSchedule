import { AlertTriangle, Building2, ChevronDown, ChevronUp, Clock, Plus, Trash2, Users, X } from 'lucide-react';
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
  getClientVoucherTotalHours,
  minutesToTimeString,
  parseTimeToMinutes,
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
  onDelete?: (entryId: string) => void;
  onClose: () => void;
}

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

  // 현재 탭/이용자 필터와 일치하는 기존 일정을 우선 바로 표시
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
  onDelete,
  onClose,
}: EntryModalProps) {
  const firstActiveClient = clients.find((c) => c.active) ?? clients[0];
  const clientsById: Record<string, Client> = {};
  for (const c of clients) clientsById[c.id] = c;

  const hasExtraAgencies = settings.agencies.length > 1;
  const hasCoworkers = settings.coworkers.length > 0;

  // 기존 등록된 일정이 있으면 별도 목록에서 누르지 않고 바로 폼에 표시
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

  const sameDayEntries = allEntries
    .filter((e) => e.date === date)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const candidate = {
    clientId,
    date,
    startTime,
    endTime,
    breakMinutes,
    workerRole,
    agencyId,
  };
  const breakdown = calculateEntryBreakdown(candidate, settings);
  const validation = validatePlanEntry(candidate, allEntries, settings, activeEditEntry?.id);
  const selectedAgency = getAgencyForEntry(agencyId, settings);

  const selectedClient = clientsById[clientId];
  const yearMonth = date.slice(0, 7);
  const clientMonthEntries = allEntries.filter(
    (e) => e.clientId === clientId && e.date.startsWith(yearMonth) && e.id !== activeEditEntry?.id,
  );
  const clientMonthSummary = summarizeEntries(clientMonthEntries, settings);
  const clientVoucherTotal = selectedClient ? getClientVoucherTotalHours(selectedClient) : 0;
  const clientUsedAfterHours =
    (clientMonthSummary.totalWeightedWorkMinutes + breakdown.weightedWorkMinutes) / 60;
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
    if (!clientId || !validation.validTime) return;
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

        {/* 같은 날 여러 일정이 있거나 추가 등록이 필요할 때만 표시되는 1줄 전환 바 */}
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

        {/* 타 지원사가 실제로 등록된 경우에만 전환 토글 노출 */}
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
              onClick={() => setWorkerRole('other')}
            >
              <Users size={14} /> 타 활동지원사
            </button>
          </div>
        )}

        {/* 타기관이 실제로 등록된 경우에만 기관 선택 노출 */}
        {workerRole === 'self' && hasExtraAgencies && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {settings.agencies.map((ag) => (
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
                {ag.name}
              </button>
            ))}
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

        {/* 시작 시각 / 종료 시각 / 휴게 */}
        <div className="grid-3">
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
        </div>

        {/* 실시간 계산 요약 */}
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
                  잔여{' '}
                  <strong style={{ color: clientRemainingAfterHours < 0 ? 'var(--danger)' : 'var(--primary)' }}>
                    {clientRemainingAfterHours.toFixed(1)}h
                  </strong>
                </span>
              )}
            </div>
          )}
        </div>

        {!validation.validTime && (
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

        {(validation.exceedsAgencyDailyLimit || validation.exceedsAgencyWeeklyLimit) && (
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
            disabled={!validation.validTime || !clientId}
          >
            {activeEditEntry ? '수정 저장' : '시간 등록'}
          </button>
        </div>
      </form>
    </div>
  );
}
