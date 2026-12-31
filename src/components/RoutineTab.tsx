import {
  Building2,
  CheckCircle2,
  Edit3,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type {
  ActivityCategory,
  AppSettings,
  Client,
  PlanEntry,
  WeeklyRoutine,
} from '../types/plan.ts';
import {
  ACTIVITY_CATEGORY_LABELS,
  ACTIVITY_CATEGORY_SHORT,
  ACTIVITY_PRESET_TAGS,
} from '../types/plan.ts';
import { createId } from '../storage/usePlanStore.ts';
import {
  WEEKDAY_NAMES_KO,
  formatHours,
  generateOptimalMonthlyPlan,
  generateRoutinePreview,
  getAgencyForEntry,
  getClientVoucherTotalHours,
  summarizeEntries,
  type OptimalPlanResult,
  type RoutineGenerationPreview,
  type RoutineLimitMode,
} from '../utils/calculations.ts';
import { getCoworkerDisplayName } from '../utils/export.ts';

interface RoutineTabProps {
  yearMonth: string;
  selectedClientId: string;
  clients: Client[];
  routines: WeeklyRoutine[];
  entries: PlanEntry[];
  settings: AppSettings;
  onSaveRoutine: (routine: WeeklyRoutine) => void;
  onDeleteRoutine: (routineId: string) => void;
  onApplyEntries: (entries: PlanEntry[]) => void;
  onClearRoutineEntriesInMonth: (yearMonth: string, clientId?: string) => void;
  onGoToClients: () => void;
}

type RoutineSubTab = 'optimal' | 'weekly';

export function RoutineTab({
  yearMonth,
  selectedClientId,
  clients,
  routines,
  entries,
  settings,
  onSaveRoutine,
  onDeleteRoutine,
  onApplyEntries,
  onClearRoutineEntriesInMonth,
  onGoToClients,
}: RoutineTabProps) {
  const [subTab, setSubTab] = useState<RoutineSubTab>('optimal');
  const [editing, setEditing] = useState<WeeklyRoutine | null>(null);
  const [limitMode, setLimitMode] = useState<RoutineLimitMode>('skip');
  const [preview, setPreview] = useState<RoutineGenerationPreview | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // 바우처 기반 최적 시간표 자동 배정 상태
  const [optClientId, setOptClientId] = useState<string>(
    selectedClientId !== 'ALL'
      ? selectedClientId
      : (clients.find((c) => c.active) ?? clients[0])?.id ?? '',
  );
  const [optStartTime, setOptStartTime] = useState('09:00');
  const [optDailyHours, setOptDailyHours] = useState<number>(settings.agencies.length > 1 ? 10 : 8);
  const [optWeekdays, setOptWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [optSkipHolidays, setOptSkipHolidays] = useState(true);
  const [optCrossBreak, setOptCrossBreak] = useState<number>(60);
  const [optSharePct, setOptSharePct] = useState<number>(50); // 첫 번째 기관 배분 비율 (0~100%)
  const [optPreview, setOptPreview] = useState<OptimalPlanResult | null>(null);

  const hasExtraAgencies = settings.agencies.length > 1;
  const hasCoworkers = settings.coworkers.length > 0;

  const orderedWeekdays =
    settings.weekStartsOn === 0 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];

  const clientsById: Record<string, Client> = {};
  for (const c of clients) clientsById[c.id] = c;

  const activeOptClient =
    clientsById[optClientId] ?? clients.find((c) => c.active) ?? clients[0] ?? null;

  const clientMonthEntries = activeOptClient
    ? entries.filter((e) => e.date.startsWith(yearMonth) && e.clientId === activeOptClient.id)
    : [];
  const clientSummary = summarizeEntries(clientMonthEntries, settings);
  const voucherTotalMinutes = activeOptClient
    ? Math.round(getClientVoucherTotalHours(activeOptClient) * 60)
    : 0;
  const remainingTargetMinutes = Math.max(
    0,
    voucherTotalMinutes - clientSummary.otherWeightedWorkMinutes - clientSummary.selfWeightedWorkMinutes,
  );

  const agencyA = settings.agencies[0];
  const agencyB = settings.agencies[1] ?? null;

  const targetAMinutes = agencyB
    ? Math.round((remainingTargetMinutes * optSharePct) / 100 / 30) * 30
    : remainingTargetMinutes;
  const targetBMinutes = agencyB ? Math.max(0, remainingTargetMinutes - targetAMinutes) : 0;

  const visibleRoutines =
    selectedClientId === 'ALL'
      ? routines
      : routines.filter((r) => r.clientId === selectedClientId);

  const openCreate = () => {
    const defaultClient =
      selectedClientId !== 'ALL'
        ? selectedClientId
        : (clients.find((c) => c.active) ?? clients[0])?.id ?? '';
    const clientObj = clientsById[defaultClient];

    setEditing({
      id: createId('routine'),
      clientId: defaultClient,
      title: '',
      weekdays: [1, 2, 3, 4, 5],
      startTime: '09:00',
      endTime: '13:00',
      breakMinutes: 0,
      category: 'physical',
      activityDetails: '',
      tags: [],
      skipHolidays: true,
      workerRole: 'self',
      agencyId: clientObj?.defaultAgencyId ?? settings.agencies[0]?.id ?? 'agency-1',
      coworkerId: settings.coworkers[0]?.id,
      coworkerName: settings.coworkers[0]?.name,
      active: true,
    });
  };

  const handleRunOptimalPreview = () => {
    if (!activeOptClient || remainingTargetMinutes < 60 || optWeekdays.length === 0) return;
    const targets = agencyB
      ? [
          { agencyId: agencyA.id, targetWeightedMinutes: targetAMinutes },
          { agencyId: agencyB.id, targetWeightedMinutes: targetBMinutes },
        ].filter((t) => t.targetWeightedMinutes > 0)
      : [{ agencyId: agencyA.id, targetWeightedMinutes: remainingTargetMinutes }];

    const result = generateOptimalMonthlyPlan(
      activeOptClient,
      yearMonth,
      entries,
      settings,
      targets,
      {
        startTime: optStartTime,
        dailyTotalHours: optDailyHours,
        weekdays: optWeekdays,
        skipHolidays: optSkipHolidays,
        crossBreakMinutes: optCrossBreak,
      },
    );
    setOptPreview(result);
    setFeedback(null);
  };

  const handleApplyOptimal = () => {
    if (!optPreview || optPreview.proposedEntries.length === 0) return;
    onApplyEntries(optPreview.proposedEntries);
    setFeedback(
      `${activeOptClient?.name ?? ''}님 ${yearMonth} 최적 시간표 ${optPreview.usedDays}일치 (${formatHours(optPreview.totalWeightedMinutes)}h)를 달력에 반영했습니다.`,
    );
    setOptPreview(null);
  };

  const handleRunPreview = () => {
    const res = generateRoutinePreview(routines, yearMonth, entries, settings, {
      limitMode,
      clientIdFilter: selectedClientId === 'ALL' ? undefined : selectedClientId,
    });
    setPreview(res);
    setFeedback(null);
  };

  const handleApplyPreview = () => {
    if (!preview || preview.proposedEntries.length === 0) return;
    onApplyEntries(preview.proposedEntries);
    setFeedback(
      `${yearMonth} 달력에 ${preview.proposedEntries.length}건 (${formatHours(preview.totalMinutes)}h)을 반영했습니다.`,
    );
    setPreview(null);
  };

  const handleSaveRoutine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.clientId || editing.weekdays.length === 0) return;
    const clientName = clientsById[editing.clientId]?.name ?? '이용자';
    const cw = settings.coworkers.find((c) => c.id === editing.coworkerId);
    onSaveRoutine({
      ...editing,
      title: editing.title.trim() || `${clientName} 반복 일정`,
      activityDetails: editing.activityDetails.trim(),
      coworkerId: editing.workerRole === 'other' ? cw?.id : undefined,
      coworkerName: editing.workerRole === 'other' ? cw?.name : undefined,
    });
    setEditing(null);
    setPreview(null);
  };

  if (clients.length === 0) {
    return (
      <div className="tab-pane" style={{ justifyContent: 'center' }}>
        <div className="card" style={{ textAlign: 'center', padding: '28px 16px' }}>
          <p style={{ margin: '0 0 12px', color: 'var(--text-muted)' }}>
            루틴 자동 배정을 사용하려면 먼저 이용자를 등록해야 합니다.
          </p>
          <button type="button" className="btn btn-primary" onClick={onGoToClients}>
            이용자 등록하기
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="tab-pane">
      {/* 서브탭 전환 */}
      <div className="segmented-bar">
        <button
          type="button"
          className={`seg-tab ${subTab === 'optimal' ? 'active' : ''}`}
          style={subTab === 'optimal' ? { background: '#6d28d9', borderColor: '#6d28d9' } : undefined}
          onClick={() => setSubTab('optimal')}
        >
          <Sparkles size={13} /> 바우처 최적 자동배정
        </button>
        <button
          type="button"
          className={`seg-tab ${subTab === 'weekly' ? 'active' : ''}`}
          onClick={() => setSubTab('weekly')}
        >
          <Repeat size={13} /> 요일별 루틴 ({visibleRoutines.length})
        </button>
      </div>

      {feedback && (
        <div className="alert alert-info" style={{ flexShrink: 0, padding: '6px 9px' }}>
          <CheckCircle2 size={14} />
          <span>{feedback}</span>
        </div>
      )}

      {subTab === 'optimal' && activeOptClient && (
        <div className="scroll-list">
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="grid-2">
              <div className="field-group">
                <label className="field-label">대상 이용자</label>
                <select
                  className="select"
                  value={activeOptClient.id}
                  onChange={(e) => {
                    setOptClientId(e.target.value);
                    setOptPreview(null);
                  }}
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({getClientVoucherTotalHours(c)}h)
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <label className="field-label">하루 목표 총 시간</label>
                <select
                  className="select"
                  value={optDailyHours}
                  onChange={(e) => {
                    setOptDailyHours(Number(e.target.value));
                    setOptPreview(null);
                  }}
                >
                  <option value={6}>6시간</option>
                  <option value={8}>8시간</option>
                  <option value={10}>10시간 (교차 권장)</option>
                  <option value={12}>12시간 (교차 권장)</option>
                </select>
              </div>
            </div>

            {/* 바우처 잔여 시간 요약 */}
            <div
              style={{
                background: 'var(--surface-muted)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                padding: '7px 9px',
                fontSize: 12,
                display: 'flex',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 4,
              }}
            >
              <span>
                바우처 <strong>{formatHours(voucherTotalMinutes)}h</strong>
                {clientSummary.otherWeightedWorkMinutes > 0 &&
                  ` - 타지원사 ${formatHours(clientSummary.otherWeightedWorkMinutes)}h`}
                {clientSummary.selfWeightedWorkMinutes > 0 &&
                  ` - 기존본인 ${formatHours(clientSummary.selfWeightedWorkMinutes)}h`}
              </span>
              <strong style={{ color: remainingTargetMinutes > 0 ? '#6d28d9' : 'var(--primary)' }}>
                남은 배정: {formatHours(remainingTargetMinutes)}h
              </strong>
            </div>

            {/* 기관이 2곳 이상이면 어느 기관에 얼만큼 더 줄지 배분 */}
            {agencyB && remainingTargetMinutes > 0 && (
              <div
                style={{
                  background: '#f5f3ff',
                  border: '1px solid #ddd6fe',
                  borderRadius: 8,
                  padding: '8px 9px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  fontSize: 12,
                }}
              >
                <div style={{ fontWeight: 700, color: '#4c1d95' }}>
                  어느 기관에 얼만큼 배정할까요? ({optSharePct}% : {100 - optSharePct}%)
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={optSharePct}
                  onChange={(e) => {
                    setOptSharePct(Number(e.target.value));
                    setOptPreview(null);
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                  <span style={{ color: agencyA.color }}>
                    {agencyA.shortName}: {formatHours(targetAMinutes)}h
                  </span>
                  <span style={{ color: agencyB.color }}>
                    {agencyB.shortName}: {formatHours(targetBMinutes)}h
                  </span>
                </div>
              </div>
            )}

            <div className="grid-2">
              <div className="field-group">
                <label className="field-label">시작 시각</label>
                <input
                  type="time"
                  className="input"
                  value={optStartTime}
                  onChange={(e) => {
                    setOptStartTime(e.target.value);
                    setOptPreview(null);
                  }}
                />
              </div>
              {agencyB ? (
                <div className="field-group">
                  <label className="field-label">교차 휴식시간</label>
                  <select
                    className="select"
                    value={optCrossBreak}
                    onChange={(e) => {
                      setOptCrossBreak(Number(e.target.value));
                      setOptPreview(null);
                    }}
                  >
                    <option value={30}>30분</option>
                    <option value={60}>60분 (권장)</option>
                  </select>
                </div>
              ) : (
                <div className="field-group" style={{ justifyContent: 'flex-end' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, minHeight: 34 }}>
                    <input
                      type="checkbox"
                      checked={optSkipHolidays}
                      onChange={(e) => setOptSkipHolidays(e.target.checked)}
                    />
                    법정공휴일 제외
                  </label>
                </div>
              )}
            </div>

            <div className="field-group">
              <label className="field-label">배정 가능 요일</label>
              <div className="weekday-picker">
                {orderedWeekdays.map((wd) => {
                  const selected = optWeekdays.includes(wd);
                  return (
                    <button
                      key={wd}
                      type="button"
                      className={`weekday-btn ${selected ? 'selected' : ''}`}
                      onClick={() => {
                        setOptWeekdays((prev) =>
                          selected ? prev.filter((d) => d !== wd) : [...prev, wd],
                        );
                        setOptPreview(null);
                      }}
                    >
                      {WEEKDAY_NAMES_KO[wd]}
                    </button>
                  );
                })}
              </div>
            </div>

            {agencyB && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                <input
                  type="checkbox"
                  checked={optSkipHolidays}
                  onChange={(e) => setOptSkipHolidays(e.target.checked)}
                />
                법정공휴일 자동 제외 (일요일 선택 시 1.5배 4h 상한 반영)
              </label>
            )}

            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1, background: '#6d28d9', borderColor: '#6d28d9' }}
                disabled={remainingTargetMinutes < 60 || optWeekdays.length === 0}
                onClick={handleRunOptimalPreview}
              >
                <Sparkles size={15} /> 최적 시간표 자동 생성
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  if (window.confirm(`${yearMonth}의 자동 생성 일정을 모두 비울까요?`)) {
                    onClearRoutineEntriesInMonth(yearMonth, activeOptClient.id);
                    setOptPreview(null);
                    setFeedback('자동 생성 일정을 비웠습니다.');
                  }
                }}
              >
                비우기
              </button>
            </div>
          </div>
        </div>
      )}

      {subTab === 'weekly' && (
        <>
          <div className="card" style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 7 }}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <h2 className="card-title">
                <Wand2 size={16} /> {yearMonth.replace('-', '년 ')}월 루틴 채우기
              </h2>
              <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
                <Plus size={14} /> 루틴 추가
              </button>
            </div>

            <select
              className="select"
              value={limitMode}
              onChange={(e) => {
                setLimitMode(e.target.value as RoutineLimitMode);
                setPreview(null);
              }}
            >
              <option value="skip">한도 준수 — 일 8h·주 40h 넘으면 건너뛰기</option>
              <option value="clamp">남은 시간 맞춤 — 남은 한도에 맞춰 종료시각 단축</option>
              <option value="allow">한도 무시하고 모두 채우기</option>
            </select>

            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ flex: 1 }}
                onClick={handleRunPreview}
                disabled={visibleRoutines.filter((r) => r.active).length === 0}
              >
                <Wand2 size={14} /> 미리보기
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  if (window.confirm(`${yearMonth}의 루틴 자동 생성 일정만 삭제할까요?`)) {
                    onClearRoutineEntriesInMonth(
                      yearMonth,
                      selectedClientId === 'ALL' ? undefined : selectedClientId,
                    );
                    setPreview(null);
                    setFeedback('이번 달 루틴 자동 일정을 비웠습니다.');
                  }
                }}
              >
                비우기
              </button>
            </div>
          </div>

          <div className="scroll-list">
            {visibleRoutines.length === 0 ? (
              <div
                className="card"
                style={{ textAlign: 'center', padding: '24px 12px', color: 'var(--text-subtle)', fontSize: 13 }}
              >
                <Repeat size={20} style={{ marginBottom: 6, opacity: 0.6 }} />
                <div>등록된 요일별 반복 루틴이 없습니다.</div>
              </div>
            ) : (
              visibleRoutines.map((r) => {
                const client = clientsById[r.clientId];
                const isOther = r.workerRole === 'other';
                const agency = getAgencyForEntry(r.agencyId, settings);
                const dayLabels = orderedWeekdays
                  .filter((d) => r.weekdays.includes(d))
                  .map((d) => WEEKDAY_NAMES_KO[d])
                  .join('·');

                return (
                  <div
                    key={r.id}
                    className="card"
                    style={{
                      borderLeft: `4px solid ${isOther ? '#64748b' : agency.color}`,
                      opacity: r.active ? 1 : 0.55,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ fontSize: 14 }}>{r.title}</strong>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {client?.name ?? '-'} · [{dayLabels}] {r.startTime}~{r.endTime}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onSaveRoutine({ ...r, active: !r.active })}
                        >
                          {r.active ? '켜짐' : '꺼짐'}
                        </button>
                        <button type="button" className="btn btn-sm" onClick={() => setEditing(r)}>
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => onDeleteRoutine(r.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                      {(hasExtraAgencies || isOther) && (
                        <span className={`badge ${isOther ? '' : 'badge-primary'}`}>
                          {isOther ? `타:${getCoworkerDisplayName(r, settings)}` : agency.shortName}
                        </span>
                      )}
                      <span className="badge">{ACTIVITY_CATEGORY_SHORT[r.category]}</span>
                      {r.skipHolidays && <span className="badge badge-primary">공휴일 제외</span>}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* 최적 시간표 미리보기 모달 */}
      {optPreview && (
        <div className="modal-backdrop" onClick={() => setOptPreview(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>최적 시간표 미리보기</h3>
              <button type="button" className="btn btn-sm" onClick={() => setOptPreview(null)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>
              총 {optPreview.usedDays}일 · {optPreview.proposedEntries.length}건 배정 (환산{' '}
              {formatHours(optPreview.totalWeightedMinutes)}h / 실근로{' '}
              {formatHours(optPreview.totalWorkMinutes)}h)
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
              {settings.agencies
                .filter((ag) => optPreview.allocatedByAgency[ag.id])
                .map((ag) => {
                  const alloc = optPreview.allocatedByAgency[ag.id];
                  const rem = optPreview.remainingByAgency[ag.id] ?? 0;
                  return (
                    <div
                      key={ag.id}
                      style={{
                        border: '1px solid var(--border)',
                        borderLeft: `4px solid ${ag.color}`,
                        borderRadius: 8,
                        padding: '6px 9px',
                      }}
                    >
                      <strong>{ag.name}</strong>: 배정 {formatHours(alloc.weightedMinutes)}h (실근로{' '}
                      {formatHours(alloc.workMinutes)}h)
                      {rem > 0 && (
                        <span style={{ color: 'var(--warn)', marginLeft: 6 }}>
                          · 미배정 {formatHours(rem)}h
                        </span>
                      )}
                    </div>
                  );
                })}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1, background: '#6d28d9', borderColor: '#6d28d9' }}
                disabled={optPreview.proposedEntries.length === 0}
                onClick={handleApplyOptimal}
              >
                달력에 확정 반영하기
              </button>
              <button type="button" className="btn" onClick={() => setOptPreview(null)}>
                취소
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 요일별 루틴 미리보기 모달 */}
      {preview && (
        <div className="modal-backdrop" onClick={() => setPreview(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>자동 배정 미리보기</h3>
              <button type="button" className="btn btn-sm" onClick={() => setPreview(null)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ fontSize: 14, fontWeight: 700 }}>
              총 {preview.proposedEntries.length}건 ({formatHours(preview.totalMinutes)}시간) 추가 예정
              {preview.adjustedCount > 0 ? ` · 시간조정 ${preview.adjustedCount}건` : ''}
            </div>
            {preview.skipped.length > 0 && (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                <strong>제외된 날짜 ({preview.skipped.length}건):</strong>
                <ul style={{ margin: '4px 0 0', paddingLeft: 18, maxHeight: 180, overflowY: 'auto' }}>
                  {preview.skipped.map((s, idx) => (
                    <li key={`${s.date}-${idx}`}>
                      {s.date.slice(5)} ({s.routineTitle}) — {s.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                disabled={preview.proposedEntries.length === 0}
                onClick={handleApplyPreview}
              >
                달력에 확정 반영하기
              </button>
              <button type="button" className="btn" onClick={() => setPreview(null)}>
                취소
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 루틴 추가/수정 모달 */}
      {editing && (
        <div className="modal-backdrop" onClick={() => setEditing(null)}>
          <form
            className="modal-sheet"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveRoutine}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>반복 루틴 설정</h3>
              <button type="button" className="btn btn-sm" onClick={() => setEditing(null)}>
                <X size={16} />
              </button>
            </div>

            {hasCoworkers && (
              <div className="grid-2">
                <button
                  type="button"
                  className={`btn btn-sm ${editing.workerRole !== 'other' ? 'btn-primary' : ''}`}
                  onClick={() => setEditing({ ...editing, workerRole: 'self' })}
                >
                  <Building2 size={14} /> 내 루틴
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${editing.workerRole === 'other' ? 'btn-primary' : ''}`}
                  onClick={() =>
                    setEditing({
                      ...editing,
                      workerRole: 'other',
                      coworkerId: editing.coworkerId ?? settings.coworkers[0]?.id,
                    })
                  }
                >
                  <Users size={14} /> 타 지원사 루틴
                </button>
              </div>
            )}

            {editing.workerRole !== 'other' && hasExtraAgencies && (
              <div className="field-group">
                <label className="field-label">근무 소속 기관</label>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {settings.agencies.map((ag) => (
                    <button
                      key={ag.id}
                      type="button"
                      className={`chip-pill ${editing.agencyId === ag.id ? 'active' : ''}`}
                      style={
                        editing.agencyId === ag.id
                          ? { background: ag.color, borderColor: ag.color }
                          : undefined
                      }
                      onClick={() => setEditing({ ...editing, agencyId: ag.id })}
                    >
                      {ag.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {editing.workerRole === 'other' && hasCoworkers && (
              <div className="field-group">
                <label className="field-label">타 활동지원사 선택</label>
                <select
                  className="select"
                  value={editing.coworkerId ?? settings.coworkers[0]?.id ?? ''}
                  onChange={(e) => setEditing({ ...editing, coworkerId: e.target.value })}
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
                  value={editing.clientId}
                  onChange={(e) => setEditing({ ...editing, clientId: e.target.value })}
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <label className="field-label">루틴 이름</label>
                <input
                  className="input"
                  placeholder="예: 오전 일상지원"
                  value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                />
              </div>
            </div>

            <div className="field-group">
              <label className="field-label">반복 요일 *</label>
              <div className="weekday-picker">
                {orderedWeekdays.map((wd) => {
                  const selected = editing.weekdays.includes(wd);
                  return (
                    <button
                      key={wd}
                      type="button"
                      className={`weekday-btn ${selected ? 'selected' : ''}`}
                      onClick={() =>
                        setEditing({
                          ...editing,
                          weekdays: selected
                            ? editing.weekdays.filter((d) => d !== wd)
                            : [...editing.weekdays, wd],
                        })
                      }
                    >
                      {WEEKDAY_NAMES_KO[wd]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid-3">
              <div className="field-group">
                <label className="field-label">시작 시각</label>
                <input
                  type="time"
                  className="input"
                  value={editing.startTime}
                  onChange={(e) => setEditing({ ...editing, startTime: e.target.value })}
                />
              </div>
              <div className="field-group">
                <label className="field-label">종료 시각</label>
                <input
                  type="time"
                  className="input"
                  value={editing.endTime}
                  onChange={(e) => setEditing({ ...editing, endTime: e.target.value })}
                />
              </div>
              <div className="field-group">
                <label className="field-label">휴게(분)</label>
                <select
                  className="select"
                  value={editing.breakMinutes}
                  onChange={(e) => setEditing({ ...editing, breakMinutes: Number(e.target.value) })}
                >
                  <option value={0}>0분</option>
                  <option value={30}>30분</option>
                  <option value={60}>60분</option>
                </select>
              </div>
            </div>

            <div className="field-group">
              <label className="field-label">활동 유형</label>
              <div className="grid-2">
                {(Object.keys(ACTIVITY_CATEGORY_LABELS) as ActivityCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`btn btn-sm ${editing.category === cat ? 'btn-primary' : ''}`}
                    onClick={() => setEditing({ ...editing, category: cat })}
                  >
                    {ACTIVITY_CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>
              <div className="tag-cloud" style={{ marginTop: 4 }}>
                {ACTIVITY_PRESET_TAGS[editing.category].map((tag) => {
                  const selected = editing.tags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      className={`tag-chip ${selected ? 'selected' : ''}`}
                      onClick={() =>
                        setEditing({
                          ...editing,
                          tags: selected
                            ? editing.tags.filter((t) => t !== tag)
                            : [...editing.tags, tag],
                        })
                      }
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="field-group">
              <label className="field-label">세부 활동내용</label>
              <input
                className="input"
                placeholder="예: 식사 도움 및 실내 청소"
                value={editing.activityDetails}
                onChange={(e) => setEditing({ ...editing, activityDetails: e.target.value })}
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
              <input
                type="checkbox"
                checked={editing.skipHolidays}
                onChange={(e) => setEditing({ ...editing, skipHolidays: e.target.checked })}
              />
              일요일 및 법정공휴일에는 자동 제외
            </label>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={editing.weekdays.length === 0}
            >
              루틴 저장하기
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
