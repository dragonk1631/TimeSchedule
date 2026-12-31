import { AlertTriangle, Building2, Clock, Edit3, Plus, Trash2, Users, X } from 'lucide-react';
import { useState } from 'react';
import type { ActivityCategory, AppSettings, Client, PlanEntry, WorkerRole } from '../types/plan.ts';
import { ACTIVITY_CATEGORY_LABELS, ACTIVITY_PRESET_TAGS } from '../types/plan.ts';
import { createId } from '../storage/usePlanStore.ts';
import {
  WEEKDAY_NAMES_KO,
  calculateEntryBreakdown,
  formatCurrency,
  formatHours,
  formatHoursWithHoliday,
  getAgencyForEntry,
  getClientVoucherTotalHours,
  getSuggestedBreakMinutes,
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

const QUICK_START_TIMES = ['08:00', '09:00', '13:00', '14:00', '16:00', '18:00'] as const;

function getSmartInitialTimes(
  date: string,
  allEntries: PlanEntry[],
  editing: PlanEntry | null | undefined,
): { start: string; end: string } {
  if (editing) {
    return { start: editing.startTime, end: editing.endTime };
  }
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

  const initialClientObj =
    clientsById[editingEntry?.clientId ?? defaultClientId ?? firstActiveClient?.id ?? ''];
  const resolvedDefaultAgencyId =
    editingEntry?.agencyId ??
    defaultAgencyId ??
    initialClientObj?.defaultAgencyId ??
    settings.agencies[0]?.id ??
    'agency-1';

  const [activeEditEntry, setActiveEditEntry] = useState<PlanEntry | null>(editingEntry ?? null);
  const initialTimes = getSmartInitialTimes(initialDate, allEntries, editingEntry);

  const [workerRole, setWorkerRole] = useState<WorkerRole>(
    editingEntry?.workerRole ?? (hasCoworkers ? defaultWorkerRole ?? 'self' : 'self'),
  );
  const [agencyId, setAgencyId] = useState<string>(resolvedDefaultAgencyId);
  const [coworkerId, setCoworkerId] = useState<string>(
    editingEntry?.coworkerId ?? settings.coworkers[0]?.id ?? '',
  );

  const [clientId, setClientId] = useState(
    editingEntry?.clientId ?? defaultClientId ?? firstActiveClient?.id ?? '',
  );
  const [date, setDate] = useState(editingEntry?.date ?? initialDate);
  const [startTime, setStartTime] = useState(initialTimes.start);
  const [endTime, setEndTime] = useState(initialTimes.end);
  const [breakMinutes, setBreakMinutes] = useState<number>(editingEntry?.breakMinutes ?? 0);
  const [category, setCategory] = useState<ActivityCategory>(editingEntry?.category ?? 'physical');
  const [tags, setTags] = useState<string[]>(editingEntry?.tags ?? []);
  const [activityDetails, setActivityDetails] = useState(editingEntry?.activityDetails ?? '');
  const [note, setNote] = useState(editingEntry?.note ?? '');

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
    const smart = getSmartInitialTimes(date, allEntries, null);
    setActiveEditEntry(null);
    setWorkerRole(hasCoworkers ? defaultWorkerRole ?? 'self' : 'self');
    setCoworkerId(settings.coworkers[0]?.id ?? '');
    setStartTime(smart.start);
    setEndTime(smart.end);
    setBreakMinutes(0);
    setCategory('physical');
    setTags([]);
    setActivityDetails('');
    setNote('');
  };

  const applyQuickStart = (newStart: string) => {
    const prevSpan = Math.max(60, breakdown.spanMinutes || 240);
    const startMin = parseTimeToMinutes(newStart);
    const endMin = Math.min(1440, startMin + prevSpan);
    setStartTime(newStart);
    setEndTime(minutesToTimeString(endMin));
  };

  const applyDurationPreset = (hours: number) => {
    const startMin = parseTimeToMinutes(startTime);
    const targetWorkMins = Math.round(hours * 60);
    const autoBreak =
      settings.autoBreakRule === 'legal'
        ? getSuggestedBreakMinutes(targetWorkMins + 60, 'legal')
        : breakMinutes;
    const nextBreak = settings.autoBreakRule === 'legal' ? autoBreak : breakMinutes;
    const endMin = Math.min(1440, startMin + targetWorkMins + nextBreak);
    setBreakMinutes(nextBreak);
    setEndTime(minutesToTimeString(endMin));
  };

  const applyRemainingCapacity = () => {
    const remainingMins = Math.min(
      validation.dailyRemainingBefore,
      validation.weeklyRemainingBefore,
    );
    if (remainingMins <= 0) return;
    const startMin = parseTimeToMinutes(startTime);
    const endMin = Math.min(1440, startMin + remainingMins + breakMinutes);
    setEndTime(minutesToTimeString(endMin));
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

  const maxAllowedTodayHours = formatHours(validation.dailyRemainingBefore);
  const maxAllowedWeekHours = formatHours(validation.weeklyRemainingBefore);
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

        {/* 이 날 기존 일정 목록 */}
        {sameDayEntries.length > 0 && (
          <div
            style={{
              background: 'var(--surface-muted)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: '7px 9px',
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
              <strong style={{ color: 'var(--text-muted)' }}>
                등록된 일정 ({sameDayEntries.length}건)
              </strong>
              {activeEditEntry && (
                <button type="button" className="tag-chip selected" onClick={resetForNewEntry}>
                  <Plus size={11} style={{ verticalAlign: 'middle' }} /> 새 일정 추가
                </button>
              )}
            </div>
            {sameDayEntries.map((item) => {
              const itemClient = clientsById[item.clientId];
              const itemB = calculateEntryBreakdown(item, settings);
              const itemHoursLabel = formatHoursWithHoliday(
                itemB.workMinutes,
                itemB.weightedWorkMinutes,
                itemB.isHoliday,
              );
              const isEditingThis = activeEditEntry?.id === item.id;
              const roleBadge =
                item.workerRole === 'other'
                  ? `타:${getCoworkerDisplayName(item, settings)}`
                  : hasExtraAgencies
                    ? getAgencyForEntry(item.agencyId, settings).shortName
                    : '본인';

              return (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    padding: '4px 6px',
                    borderRadius: 6,
                    background: isEditingThis ? 'var(--primary-bg)' : 'var(--surface)',
                    border: isEditingThis ? '1px solid var(--primary)' : '1px solid var(--border)',
                  }}
                >
                  <span>
                    <span className="badge" style={{ marginRight: 5, fontSize: 10 }}>
                      {roleBadge}
                    </span>
                    <strong>{itemClient?.name ?? '-'}</strong> {item.startTime}~{item.endTime} ({itemHoursLabel})
                  </span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ minHeight: 24, padding: '2px 7px', fontSize: 11 }}
                      onClick={() => loadEntryForEdit(item)}
                    >
                      <Edit3 size={11} /> 수정
                    </button>
                    {onDelete && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        style={{ minHeight: 24, padding: '2px 7px', fontSize: 11 }}
                        onClick={() => {
                          onDelete(item.id);
                          if (isEditingThis) resetForNewEntry();
                        }}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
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
              <Building2 size={14} /> 내 일정 (본인)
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
          <div className="field-group">
            <label className="field-label">근무 소속 기관</label>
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

        <div className="field-group">
          <div className="tag-cloud">
            {QUICK_START_TIMES.map((t) => (
              <button
                key={t}
                type="button"
                className={`tag-chip ${startTime === t ? 'selected' : ''}`}
                onClick={() => applyQuickStart(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="tag-cloud" style={{ marginTop: 2 }}>
            {[2, 3, 4, 6, 8].map((h) => (
              <button
                key={h}
                type="button"
                className="tag-chip"
                onClick={() => applyDurationPreset(h)}
              >
                +{h}시간
              </button>
            ))}
            {workerRole === 'self' &&
              Math.min(validation.dailyRemainingBefore, validation.weeklyRemainingBefore) > 0 && (
                <button
                  type="button"
                  className="tag-chip selected"
                  onClick={applyRemainingCapacity}
                >
                  한도 맞춤 ({maxAllowedTodayHours}h / 주{maxAllowedWeekHours}h)
                </button>
              )}
          </div>
        </div>

        {/* 실시간 계산 카드 */}
        <div
          style={{
            background: 'var(--surface-muted)',
            border: '1px solid var(--border)',
            borderRadius: 10,
            padding: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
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
            <div style={{ color: 'var(--text-muted)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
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
                  바우처 잔여{' '}
                  <strong style={{ color: clientRemainingAfterHours < 0 ? 'var(--danger)' : 'var(--primary)' }}>
                    {clientRemainingAfterHours.toFixed(1)}h
                  </strong>
                </span>
              )}
            </div>
          )}
        </div>

        {!validation.validTime && (
          <div className="alert alert-danger">
            <AlertTriangle size={15} />
            <span>종료 시각과 휴게시간을 확인해 주세요.</span>
          </div>
        )}

        {validation.selfOverlaps.length > 0 && (
          <div className="alert alert-danger">
            <AlertTriangle size={15} />
            <span>내 다른 일정({validation.selfOverlaps.length}건)과 시간이 겹칩니다.</span>
          </div>
        )}

        {validation.coworkerOverlaps.length > 0 && (
          <div className="alert alert-warn">
            <AlertTriangle size={15} />
            <span>같은 이용자의 다른 일정과 시간이 겹칩니다. 교대 시간을 확인하세요.</span>
          </div>
        )}

        {(validation.exceedsAgencyDailyLimit || validation.exceedsAgencyWeeklyLimit) && (
          <div className="alert alert-warn">
            <AlertTriangle size={15} />
            <div>
              {validation.exceedsAgencyDailyLimit && (
                <div>
                  {selectedAgency.name} 1일 한도({selectedAgency.dailyLimitHours}h)를 초과합니다.
                </div>
              )}
              {validation.exceedsAgencyWeeklyLimit && (
                <div>
                  {selectedAgency.name} 주간 한도({selectedAgency.weeklyLimitHours}h)를 초과합니다.
                </div>
              )}
            </div>
          </div>
        )}

        <div className="field-group">
          <label className="field-label">활동 유형 및 태그</label>
          <div className="grid-2">
            {(Object.keys(ACTIVITY_CATEGORY_LABELS) as ActivityCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                className={`btn btn-sm ${category === cat ? 'btn-primary' : ''}`}
                onClick={() => setCategory(cat)}
              >
                {ACTIVITY_CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
          <div className="tag-cloud" style={{ marginTop: 4 }}>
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
        </div>

        <div className="grid-2">
          <div className="field-group">
            <label className="field-label">세부 활동내용</label>
            <input
              className="input"
              placeholder="예: 식사 준비 및 산책"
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
            {activeEditEntry ? '수정 저장' : '시간 저장'}
          </button>
        </div>
      </form>
    </div>
  );
}
