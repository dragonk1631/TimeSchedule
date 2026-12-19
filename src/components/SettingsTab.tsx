import {
  Building2,
  CalendarPlus,
  Crown,
  Download,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import type { Agency, AppDataState, AppSettings, Coworker } from '../types/plan.ts';
import { AGENCY_COLORS } from '../types/plan.ts';
import { createId, createInitialEmptyState, createSampleState } from '../storage/usePlanStore.ts';
import { downloadTextFile, parseBackupJson, serializeBackupJson } from '../utils/export.ts';
import { AccountPanel } from './AccountPanel.tsx';

interface SettingsTabProps {
  state: AppDataState;
  yearMonth: string;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onReplaceAllState: (next: AppDataState) => void;
}

type SettingsSubTab = 'agency' | 'coworker' | 'wage' | 'account' | 'backup';

export function SettingsTab({
  state,
  yearMonth,
  onUpdateSettings,
  onReplaceAllState,
}: SettingsTabProps) {
  const { checkLimit } = useAuth();
  const { settings } = state;
  const [subTab, setSubTab] = useState<SettingsSubTab>('agency');
  const [newAgencyName, setNewAgencyName] = useState('');
  const [newCoworkerName, setNewCoworkerName] = useState('');
  const [holidayDate, setHolidayDate] = useState(`${yearMonth}-01`);
  const [holidayName, setHolidayName] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const primaryAgency = settings.agencies[0];
  const extraAgencies = settings.agencies.slice(1);

  const updateAgency = (agencyId: string, patch: Partial<Agency>) => {
    onUpdateSettings({
      agencies: settings.agencies.map((a) => (a.id === agencyId ? { ...a, ...patch } : a)),
    });
  };

  const handleAddExtraAgency = () => {
    const cleanName = newAgencyName.trim();
    if (!cleanName) return;
    const limit = checkLimit('maxAgencies', settings.agencies.length);
    if (!limit.allowed) {
      setMessage(limit.reason);
      return;
    }
    const idx = settings.agencies.length;
    const newAgency: Agency = {
      id: createId('agency'),
      name: cleanName,
      shortName: cleanName.slice(0, 4),
      dailyLimitHours: 8,
      weeklyLimitHours: 40,
      color: AGENCY_COLORS[idx % AGENCY_COLORS.length],
    };
    onUpdateSettings({ agencies: [...settings.agencies, newAgency] });
    setNewAgencyName('');
    setMessage(`타기관 '${cleanName}'을(를) 등록했습니다. 달력 상단에 전용 탭이 추가됩니다.`);
  };

  const removeExtraAgency = (agencyId: string) => {
    const usedCount = state.entries.filter(
      (e) => e.workerRole !== 'other' && e.agencyId === agencyId,
    ).length;
    if (
      usedCount > 0 &&
      !window.confirm(`이 기관에 등록된 일정 ${usedCount}건이 있습니다. 삭제하면 주기관으로 이동됩니다. 계속할까요?`)
    ) {
      return;
    }
    const nextAgencies = settings.agencies.filter((a) => a.id !== agencyId);
    const fallbackId = nextAgencies[0]?.id ?? 'agency-1';
    onReplaceAllState({
      ...state,
      entries: state.entries.map((e) =>
        e.agencyId === agencyId ? { ...e, agencyId: fallbackId } : e,
      ),
      routines: state.routines.map((r) =>
        r.agencyId === agencyId ? { ...r, agencyId: fallbackId } : r,
      ),
      settings: {
        ...settings,
        agencies: nextAgencies,
      },
    });
  };

  const handleAddCoworker = () => {
    const cleanName = newCoworkerName.trim();
    if (!cleanName) return;
    const limit = checkLimit('maxCoworkers', settings.coworkers.length);
    if (!limit.allowed) {
      setMessage(limit.reason);
      return;
    }
    const nextCoworker: Coworker = {
      id: createId('cw'),
      name: cleanName,
    };
    onUpdateSettings({ coworkers: [...settings.coworkers, nextCoworker] });
    setNewCoworkerName('');
    setMessage(`타 활동지원사 '${cleanName}'을(를) 등록했습니다.`);
  };

  const updateCoworkerName = (coworkerId: string, name: string) => {
    onUpdateSettings({
      coworkers: settings.coworkers.map((c) => (c.id === coworkerId ? { ...c, name } : c)),
    });
  };

  const removeCoworker = (coworkerId: string) => {
    const usedCount = state.entries.filter(
      (e) => e.workerRole === 'other' && e.coworkerId === coworkerId,
    ).length;
    if (
      usedCount > 0 &&
      !window.confirm(`이 지원사로 등록된 일정 ${usedCount}건도 함께 삭제됩니다. 계속할까요?`)
    ) {
      return;
    }
    onReplaceAllState({
      ...state,
      entries: state.entries.filter((e) => e.coworkerId !== coworkerId),
      routines: state.routines.filter((r) => r.coworkerId !== coworkerId),
      settings: {
        ...settings,
        coworkers: settings.coworkers.filter((c) => c.id !== coworkerId),
      },
    });
  };

  const handleAddCustomHoliday = () => {
    if (!holidayDate || !holidayName.trim()) return;
    onUpdateSettings({
      customHolidays: {
        ...settings.customHolidays,
        [holidayDate]: holidayName.trim(),
      },
    });
    setHolidayName('');
  };

  const handleRemoveCustomHoliday = (date: string) => {
    const next = { ...settings.customHolidays };
    delete next[date];
    onUpdateSettings({ customHolidays: next });
  };

  const handleBackupDownload = () => {
    const json = serializeBackupJson(state);
    downloadTextFile(`활동지원플랜_백업_${yearMonth}.json`, json, 'application/json;charset=utf-8');
    setMessage('전체 데이터 백업 파일(JSON)을 저장했습니다.');
  };

  const handleBackupUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const restored = parseBackupJson(text);
      onReplaceAllState(restored);
      setMessage('백업 데이터를 성공적으로 복원했습니다.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '파일을 읽는 중 오류가 발생했습니다.');
    } finally {
      e.target.value = '';
    }
  };

  const customHolidayEntries = Object.entries(settings.customHolidays).sort(([a], [b]) =>
    a.localeCompare(b),
  );

  return (
    <div className="tab-pane">
      {/* 고정 상단 서브탭 */}
      <div className="segmented-bar">
        <button
          type="button"
          className={`seg-tab ${subTab === 'agency' ? 'active' : ''}`}
          onClick={() => setSubTab('agency')}
        >
          <Building2 size={13} /> 기관·기본
        </button>
        <button
          type="button"
          className={`seg-tab ${subTab === 'coworker' ? 'active' : ''}`}
          onClick={() => setSubTab('coworker')}
        >
          <Users size={13} /> 타지원사 ({settings.coworkers.length})
        </button>
        <button
          type="button"
          className={`seg-tab ${subTab === 'wage' ? 'active' : ''}`}
          onClick={() => setSubTab('wage')}
        >
          <Settings size={13} /> 급여
        </button>
        <button
          type="button"
          className={`seg-tab ${subTab === 'account' ? 'active' : ''}`}
          onClick={() => setSubTab('account')}
        >
          <Crown size={13} /> 계정·플랜
        </button>
        <button
          type="button"
          className={`seg-tab ${subTab === 'backup' ? 'active' : ''}`}
          onClick={() => setSubTab('backup')}
        >
          <Download size={13} /> 백업
        </button>
      </div>

      {message && (
        <div className="alert alert-info" style={{ flexShrink: 0, justifyContent: 'space-between' }}>
          <span>{message}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            style={{ border: 'none', background: 'transparent', fontWeight: 700 }}
          >
            ×
          </button>
        </div>
      )}

      <div className="scroll-list">
        {subTab === 'agency' && (
          <>
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h2 className="card-title">활동지원사 및 주 소속 기관</h2>
              <div className="grid-2">
                <div className="field-group">
                  <label className="field-label">내 성명</label>
                  <input
                    className="input"
                    placeholder="예: 김지원"
                    value={settings.workerName}
                    onChange={(e) => onUpdateSettings({ workerName: e.target.value })}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">주간 시작 요일</label>
                  <select
                    className="select"
                    value={settings.weekStartsOn}
                    onChange={(e) =>
                      onUpdateSettings({ weekStartsOn: Number(e.target.value) === 0 ? 0 : 1 })
                    }
                  >
                    <option value={0}>일요일 ~ 토요일 (기본)</option>
                    <option value={1}>월요일 ~ 일요일</option>
                  </select>
                </div>
              </div>

              {primaryAgency && (
                <div
                  style={{
                    border: '1px solid var(--border)',
                    borderLeft: `4px solid ${primaryAgency.color}`,
                    borderRadius: 8,
                    padding: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div className="grid-2">
                    <div className="field-group">
                      <label className="field-label">주 소속 기관명</label>
                      <input
                        className="input"
                        value={primaryAgency.name}
                        onChange={(e) => updateAgency(primaryAgency.id, { name: e.target.value })}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">약칭 (달력 탭용)</label>
                      <input
                        className="input"
                        value={primaryAgency.shortName}
                        onChange={(e) =>
                          updateAgency(primaryAgency.id, { shortName: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  <div className="grid-2">
                    <div className="field-group">
                      <label className="field-label">1일 한도(h)</label>
                      <input
                        type="number"
                        min={1}
                        max={24}
                        step="0.5"
                        className="input"
                        value={primaryAgency.dailyLimitHours}
                        onChange={(e) =>
                          updateAgency(primaryAgency.id, {
                            dailyLimitHours: Math.max(1, Number(e.target.value) || 8),
                          })
                        }
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">1주 한도(h)</label>
                      <input
                        type="number"
                        min={1}
                        max={68}
                        className="input"
                        value={primaryAgency.weeklyLimitHours}
                        onChange={(e) =>
                          updateAgency(primaryAgency.id, {
                            weeklyLimitHours: Math.max(1, Number(e.target.value) || 40),
                          })
                        }
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h2 className="card-title">타기관 병행 등록 (선택)</h2>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                다른 기관을 병행 근무하는 분만 타기관을 등록하세요. 등록된 기관만 달력 탭과 일정 입력에 표시됩니다.
              </p>

              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  className="input"
                  placeholder="타기관명 입력 (예: 희망센터)"
                  value={newAgencyName}
                  onChange={(e) => setNewAgencyName(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ flexShrink: 0 }}
                  onClick={handleAddExtraAgency}
                >
                  <Plus size={14} /> 타기관 등록
                </button>
              </div>

              {extraAgencies.map((ag) => (
                <div
                  key={ag.id}
                  style={{
                    border: '1px solid var(--border)',
                    borderLeft: `4px solid ${ag.color}`,
                    borderRadius: 8,
                    padding: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 12 }}>타기관</strong>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      style={{ minHeight: 24, padding: '2px 7px', fontSize: 11 }}
                      onClick={() => removeExtraAgency(ag.id)}
                    >
                      <Trash2 size={11} /> 삭제
                    </button>
                  </div>
                  <div className="grid-2">
                    <div className="field-group">
                      <label className="field-label">기관명 (변경 가능)</label>
                      <input
                        className="input"
                        value={ag.name}
                        onChange={(e) => updateAgency(ag.id, { name: e.target.value })}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">약칭 (달력 탭용)</label>
                      <input
                        className="input"
                        value={ag.shortName}
                        onChange={(e) => updateAgency(ag.id, { shortName: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="grid-2">
                    <div className="field-group">
                      <label className="field-label">1일 한도(h)</label>
                      <input
                        type="number"
                        min={1}
                        max={24}
                        step="0.5"
                        className="input"
                        value={ag.dailyLimitHours}
                        onChange={(e) =>
                          updateAgency(ag.id, {
                            dailyLimitHours: Math.max(1, Number(e.target.value) || 8),
                          })
                        }
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">1주 한도(h)</label>
                      <input
                        type="number"
                        min={1}
                        max={68}
                        className="input"
                        value={ag.weeklyLimitHours}
                        onChange={(e) =>
                          updateAgency(ag.id, {
                            weeklyLimitHours: Math.max(1, Number(e.target.value) || 40),
                          })
                        }
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {subTab === 'coworker' && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2 className="card-title">타 활동지원사 등록 (선택)</h2>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
              이용자 바우처를 다른 활동지원사와 함께 나누어 쓰는 경우에만 등록하세요. 등록된 지원사가 있을 때만 일정 입력과 달력에 타지원사 표시가 나타납니다.
            </p>

            <div style={{ display: 'flex', gap: 6 }}>
              <input
                className="input"
                placeholder="타 활동지원사 이름 (예: 최지원사)"
                value={newCoworkerName}
                onChange={(e) => setNewCoworkerName(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ flexShrink: 0 }}
                onClick={handleAddCoworker}
              >
                <Plus size={14} /> 등록
              </button>
            </div>

            {settings.coworkers.length === 0 ? (
              <div
                style={{
                  textAlign: 'center',
                  padding: '20px 10px',
                  background: 'var(--surface-muted)',
                  borderRadius: 8,
                  fontSize: 12,
                  color: 'var(--text-subtle)',
                }}
              >
                등록된 타 활동지원사가 없습니다.
              </div>
            ) : (
              settings.coworkers.map((cw) => (
                <div
                  key={cw.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 8px',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                  }}
                >
                  <input
                    className="input"
                    value={cw.name}
                    onChange={(e) => updateCoworkerName(cw.id, e.target.value)}
                    aria-label="타 활동지원사 이름"
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    style={{ flexShrink: 0 }}
                    onClick={() => removeCoworker(cw.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {subTab === 'wage' && (
          <>
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h2 className="card-title">시급 · 휴게 · 가산 기준</h2>
              <div className="grid-3">
                <div className="field-group">
                  <label className="field-label">기본 시급(원)</label>
                  <input
                    type="number"
                    min={0}
                    step="10"
                    className="input"
                    value={settings.baseHourlyWage}
                    onChange={(e) =>
                      onUpdateSettings({ baseHourlyWage: Math.max(0, Number(e.target.value) || 0) })
                    }
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">심야 배수</label>
                  <input
                    type="number"
                    min={1}
                    max={3}
                    step="0.1"
                    className="input"
                    value={settings.nightMultiplier}
                    onChange={(e) =>
                      onUpdateSettings({
                        nightMultiplier: Math.max(1, Number(e.target.value) || 1.5),
                      })
                    }
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">휴일 배수</label>
                  <input
                    type="number"
                    min={1}
                    max={3}
                    step="0.1"
                    className="input"
                    value={settings.holidayMultiplier}
                    onChange={(e) =>
                      onUpdateSettings({
                        holidayMultiplier: Math.max(1, Number(e.target.value) || 1.5),
                      })
                    }
                  />
                </div>
              </div>
              <div className="field-group">
                <label className="field-label">휴게시간 자동 제안</label>
                <select
                  className="select"
                  value={settings.autoBreakRule}
                  onChange={(e) =>
                    onUpdateSettings({
                      autoBreakRule: e.target.value === 'legal' ? 'legal' : 'none',
                    })
                  }
                >
                  <option value="none">직접 입력 (기본 0분)</option>
                  <option value="legal">법정 기준 제안 (4.5h↑ 30분 / 8.5h↑ 60분)</option>
                </select>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                <input
                  type="checkbox"
                  checked={settings.saturdayIsHoliday}
                  onChange={(e) => onUpdateSettings({ saturdayIsHoliday: e.target.checked })}
                />
                토요일도 휴일 가산 시간으로 계산하기
              </label>
            </div>

            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h2 className="card-title">
                <CalendarPlus size={16} /> 임시공휴일 추가
              </h2>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="date"
                  className="input"
                  style={{ width: 135, flexShrink: 0 }}
                  value={holidayDate}
                  onChange={(e) => setHolidayDate(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="명칭 (예: 임시공휴일)"
                  value={holidayName}
                  onChange={(e) => setHolidayName(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ flexShrink: 0 }}
                  onClick={handleAddCustomHoliday}
                >
                  추가
                </button>
              </div>
              {customHolidayEntries.length > 0 && (
                <div className="tag-cloud">
                  {customHolidayEntries.map(([date, name]) => (
                    <span key={date} className="badge badge-warn" style={{ gap: 5 }}>
                      {date} {name}
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomHoliday(date)}
                        style={{ border: 'none', background: 'transparent', padding: 0, color: 'inherit' }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {subTab === 'account' && <AccountPanel onMessage={setMessage} />}

        {subTab === 'backup' && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2 className="card-title">데이터 백업 · 체험 데이터</h2>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
              모든 데이터는 스마트폰 브라우저에 저장됩니다. 기기 변경 시 JSON으로 백업하세요.
            </p>
            <div className="grid-2">
              <button type="button" className="btn" onClick={handleBackupDownload}>
                <Download size={15} /> 백업 저장
              </button>
              <button type="button" className="btn" onClick={() => fileInputRef.current?.click()}>
                <Upload size={15} /> 백업 불러오기
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={handleBackupUpload}
              />
            </div>

            <div className="grid-2">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  if (window.confirm('기본(1기관) 예시 데이터를 불러올까요?')) {
                    onReplaceAllState(createSampleState(yearMonth, false));
                    setMessage('기본(1기관) 예시 데이터를 불러왔습니다.');
                  }
                }}
              >
                <Sparkles size={15} /> 1기관 예시
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  if (window.confirm('다중기관 + 타지원사 교대 예시 데이터를 불러올까요?')) {
                    onReplaceAllState(createSampleState(yearMonth, true));
                    setMessage('다중기관 + 타지원사 예시 데이터를 불러왔습니다.');
                  }
                }}
              >
                <Sparkles size={15} /> 다중기관 예시
              </button>
            </div>

            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                if (window.confirm('모든 이용자, 일정, 루틴, 타기관, 타지원사를 초기화할까요?')) {
                  onReplaceAllState(createInitialEmptyState());
                  setMessage('모든 데이터를 초기화했습니다.');
                }
              }}
            >
              <Trash2 size={15} /> 전체 초기화
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
