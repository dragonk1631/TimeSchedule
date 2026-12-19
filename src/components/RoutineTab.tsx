import {
  Building2,
  CheckCircle2,
  Edit3,
  Plus,
  Repeat,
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
  generateRoutinePreview,
  getAgencyForEntry,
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
  const [editing, setEditing] = useState<WeeklyRoutine | null>(null);
  const [limitMode, setLimitMode] = useState<RoutineLimitMode>('skip');
  const [preview, setPreview] = useState<RoutineGenerationPreview | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const hasExtraAgencies = settings.agencies.length > 1;
  const hasCoworkers = settings.coworkers.length > 0;

  const orderedWeekdays =
    settings.weekStartsOn === 0 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];

  const clientsById: Record<string, Client> = {};
  for (const c of clients) clientsById[c.id] = c;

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
            반복 루틴을 만들려면 먼저 이용자를 등록해야 합니다.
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
      {/* 상단 고정 자동 배정 바 */}
      <div className="card" style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 7 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">
            <Wand2 size={16} /> {yearMonth.replace('-', '년 ')}월 자동 채우기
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
            <Wand2 size={14} /> 자동 배정 미리보기
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => {
              if (
                window.confirm(
                  `${yearMonth}의 루틴으로 자동 생성된 일정만 모두 삭제할까요?`,
                )
              ) {
                onClearRoutineEntriesInMonth(
                  yearMonth,
                  selectedClientId === 'ALL' ? undefined : selectedClientId,
                );
                setPreview(null);
                setFeedback('이번 달 루틴 자동 일정을 비웠습니다.');
              }
            }}
          >
            루틴 비우기
          </button>
        </div>

        {feedback && (
          <div className="alert alert-info" style={{ padding: '6px 8px' }}>
            <CheckCircle2 size={14} />
            <span>{feedback}</span>
          </div>
        )}
      </div>

      {/* 요일별 루틴 목록 (내부 리스트 영역) */}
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

      {/* 자동 배정 미리보기 모달 */}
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
