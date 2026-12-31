import { Edit3, Plus, Trash2, UserCheck, Users, X } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import type { AppSettings, Client, PlanEntry } from '../types/plan.ts';
import { CLIENT_COLORS } from '../types/plan.ts';
import { createId } from '../storage/usePlanStore.ts';
import {
  formatHours,
  getAgencyForEntry,
  getClientVoucherTotalHours,
  summarizeEntries,
} from '../utils/calculations.ts';

interface ClientsTabProps {
  clients: Client[];
  entries: PlanEntry[];
  yearMonth: string;
  settings: AppSettings;
  onSaveClient: (client: Client) => void;
  onDeleteClient: (clientId: string) => void;
  onSelectClientFilter: (clientId: string) => void;
}

interface ClientDraft {
  id: string;
  name: string;
  gradeOrMemo: string;
  voucherBasicHours: string;
  voucherExtraHours: string;
  carryOverHours: string;
  color: string;
  defaultNote: string;
  defaultAgencyId: string;
  active: boolean;
}

function toDraft(client?: Client, nextColorIndex = 0, defaultAgencyId = 'agency-1'): ClientDraft {
  if (!client) {
    return {
      id: createId('client'),
      name: '',
      gradeOrMemo: '',
      voucherBasicHours: '120',
      voucherExtraHours: '0',
      carryOverHours: '0',
      color: CLIENT_COLORS[nextColorIndex % CLIENT_COLORS.length],
      defaultNote: '',
      defaultAgencyId,
      active: true,
    };
  }
  return {
    id: client.id,
    name: client.name,
    gradeOrMemo: client.gradeOrMemo,
    voucherBasicHours: String(client.voucherBasicHours),
    voucherExtraHours: String(client.voucherExtraHours),
    carryOverHours: String(client.carryOverHours),
    color: client.color,
    defaultNote: client.defaultNote,
    defaultAgencyId: client.defaultAgencyId ?? defaultAgencyId,
    active: client.active,
  };
}

export function ClientsTab({
  clients,
  entries,
  yearMonth,
  settings,
  onSaveClient,
  onDeleteClient,
  onSelectClientFilter,
}: ClientsTabProps) {
  const { checkLimit } = useAuth();
  const [editingDraft, setEditingDraft] = useState<ClientDraft | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [limitNotice, setLimitNotice] = useState<string | null>(null);

  const monthEntries = entries.filter((e) => e.date.startsWith(yearMonth));
  const fallbackAgencyId = settings.agencies[0]?.id ?? 'agency-1';
  const hasExtraAgencies = settings.agencies.length > 1;
  const hasCoworkers = settings.coworkers.length > 0;

  const openCreate = () => {
    const limit = checkLimit('maxClients', clients.length);
    if (!limit.allowed) {
      setLimitNotice(limit.reason);
      return;
    }
    setLimitNotice(null);
    setIsNew(true);
    setEditingDraft(toDraft(undefined, clients.length, fallbackAgencyId));
  };

  const openEdit = (client: Client) => {
    setIsNew(false);
    setEditingDraft(toDraft(client, 0, fallbackAgencyId));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDraft) return;
    const trimmedName = editingDraft.name.trim();
    if (!trimmedName) return;

    onSaveClient({
      id: editingDraft.id,
      name: trimmedName,
      gradeOrMemo: editingDraft.gradeOrMemo.trim(),
      voucherBasicHours: Math.max(0, Number(editingDraft.voucherBasicHours) || 0),
      voucherExtraHours: Math.max(0, Number(editingDraft.voucherExtraHours) || 0),
      carryOverHours: Math.max(0, Number(editingDraft.carryOverHours) || 0),
      color: editingDraft.color,
      defaultNote: editingDraft.defaultNote.trim(),
      defaultAgencyId: editingDraft.defaultAgencyId,
      active: editingDraft.active,
    });
    setEditingDraft(null);
  };

  return (
    <div className="tab-pane">
      <div className="card" style={{ flexShrink: 0 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">
            <Users size={16} />
            담당 이용자 ({clients.length}명)
          </h2>
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
            <Plus size={14} /> 이용자 추가
          </button>
        </div>
        {limitNotice && (
          <div className="alert alert-warn" style={{ marginTop: 8 }}>
            <span>{limitNotice}</span>
          </div>
        )}
      </div>

      <div className="scroll-list">
        {clients.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '28px 16px' }}>
            <p style={{ margin: '0 0 12px', color: 'var(--text-muted)' }}>
              등록된 이용자가 없습니다. 이용자를 먼저 추가해 주세요.
            </p>
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={16} /> 첫 이용자 등록하기
            </button>
          </div>
        ) : (
          clients.map((client) => {
            const clientEntries = monthEntries.filter((e) => e.clientId === client.id);
            const summary = summarizeEntries(clientEntries, settings);
            const selfHours = summary.selfWeightedWorkMinutes / 60;
            const otherHours = summary.otherWeightedWorkMinutes / 60;
            const totalPlannedHours = selfHours + otherHours;
            const voucherTotal = getClientVoucherTotalHours(client);
            const remaining = voucherTotal - totalPlannedHours;
            const selfPct = voucherTotal > 0 ? Math.min(100, (selfHours / voucherTotal) * 100) : 0;
            const otherPct =
              voucherTotal > 0 ? Math.min(100 - selfPct, (otherHours / voucherTotal) * 100) : 0;
            const prefAgency = getAgencyForEntry(client.defaultAgencyId, settings);
            const hasHolidayBonus = summary.totalWeightedWorkMinutes !== summary.totalWorkMinutes;

            return (
              <div key={client.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span className="color-dot" style={{ background: client.color, width: 10, height: 10 }} />
                      <strong style={{ fontSize: 15 }}>{client.name}</strong>
                      {hasExtraAgencies && <span className="badge">{prefAgency.shortName}</span>}
                      {!client.active && <span className="badge">보류</span>}
                    </div>
                    {client.gradeOrMemo && (
                      <div style={{ fontSize: 11, color: 'var(--text-subtle)' }}>
                        {client.gradeOrMemo}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onSelectClientFilter(client.id)}
                    >
                      <UserCheck size={13} /> 일정
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => openEdit(client)}>
                      <Edit3 size={13} />
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <span>
                      계획 <strong>{formatHours(summary.totalWeightedWorkMinutes)}h</strong>
                      {hasHolidayBonus && (
                        <span style={{ color: 'var(--text-subtle)', fontSize: 11 }}>
                          {' '}(실근로 {formatHours(summary.totalWorkMinutes)}h)
                        </span>
                      )}
                      {' / '}바우처 <strong>{voucherTotal}h</strong>
                    </span>
                    <span
                      style={{
                        fontWeight: 700,
                        color: remaining < 0 ? 'var(--danger)' : 'var(--primary)',
                      }}
                    >
                      {remaining >= 0
                        ? `잔여 ${remaining.toFixed(1)}h`
                        : `${voucherTotal}h 중 ${totalPlannedHours.toFixed(1)}h (+${Math.abs(remaining).toFixed(1)}h 오버)`}
                    </span>
                  </div>

                  <div className="progress-track" style={{ display: 'flex' }}>
                    <div
                      style={{
                        width: `${selfPct}%`,
                        height: '100%',
                        background: remaining < 0 ? 'var(--danger)' : 'var(--primary)',
                      }}
                    />
                    <div
                      style={{
                        width: `${otherPct}%`,
                        height: '100%',
                        background: '#64748b',
                      }}
                    />
                  </div>

                  {(hasCoworkers || summary.otherWeightedWorkMinutes > 0) && (
                    <div style={{ fontSize: 11, color: 'var(--text-subtle)', display: 'flex', gap: 10 }}>
                      <span style={{ color: 'var(--primary)', fontWeight: 600 }}>
                        ● 본인 {formatHours(summary.selfWeightedWorkMinutes)}h
                      </span>
                      <span style={{ color: '#475569', fontWeight: 600 }}>
                        ● 타지원사 {formatHours(summary.otherWeightedWorkMinutes)}h
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {editingDraft && (
        <div className="modal-backdrop" onClick={() => setEditingDraft(null)}>
          <form
            className="modal-sheet"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmit}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>{isNew ? '새 이용자 등록' : '이용자 정보 수정'}</h3>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setEditingDraft(null)}
                aria-label="닫기"
              >
                <X size={16} />
              </button>
            </div>

            <div className={hasExtraAgencies ? 'grid-2' : undefined}>
              <div className="field-group">
                <label className="field-label">이용자 성명 *</label>
                <input
                  className="input"
                  required
                  placeholder="예: 홍길동"
                  value={editingDraft.name}
                  onChange={(e) => setEditingDraft({ ...editingDraft, name: e.target.value })}
                />
              </div>
              {hasExtraAgencies && (
                <div className="field-group">
                  <label className="field-label">기본 연결 기관</label>
                  <select
                    className="select"
                    value={editingDraft.defaultAgencyId}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, defaultAgencyId: e.target.value })
                    }
                  >
                    {settings.agencies.map((ag) => (
                      <option key={ag.id} value={ag.id}>
                        {ag.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="field-group">
              <label className="field-label">장애유형 / 메모</label>
              <input
                className="input"
                placeholder="예: 지체장애 · 월 140시간"
                value={editingDraft.gradeOrMemo}
                onChange={(e) => setEditingDraft({ ...editingDraft, gradeOrMemo: e.target.value })}
              />
            </div>

            <div className="grid-3">
              <div className="field-group">
                <label className="field-label">기본급여 (h)</label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  className="input"
                  value={editingDraft.voucherBasicHours}
                  onChange={(e) =>
                    setEditingDraft({ ...editingDraft, voucherBasicHours: e.target.value })
                  }
                />
              </div>
              <div className="field-group">
                <label className="field-label">추가급여 (h)</label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  className="input"
                  value={editingDraft.voucherExtraHours}
                  onChange={(e) =>
                    setEditingDraft({ ...editingDraft, voucherExtraHours: e.target.value })
                  }
                />
              </div>
              <div className="field-group">
                <label className="field-label">이월/기타 (h)</label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  className="input"
                  value={editingDraft.carryOverHours}
                  onChange={(e) =>
                    setEditingDraft({ ...editingDraft, carryOverHours: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="field-group">
              <label className="field-label">달력 구분 색상</label>
              <div style={{ display: 'flex', gap: 10 }}>
                {CLIENT_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setEditingDraft({ ...editingDraft, color })}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 999,
                      background: color,
                      border: editingDraft.color === color ? '3px solid #0f172a' : '2px solid #fff',
                      boxShadow: '0 0 0 1px #cbd5e1',
                    }}
                    aria-label={`색상 ${color}`}
                  />
                ))}
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={editingDraft.active}
                onChange={(e) => setEditingDraft({ ...editingDraft, active: e.target.checked })}
              />
              현재 서비스 제공 중인 이용자
            </label>

            <div style={{ display: 'flex', gap: 8 }}>
              {!isNew && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    if (
                      window.confirm(
                        `${editingDraft.name} 이용자와 관련된 모든 일정·루틴이 삭제됩니다. 계속할까요?`,
                      )
                    ) {
                      onDeleteClient(editingDraft.id);
                      setEditingDraft(null);
                    }
                  }}
                >
                  <Trash2 size={15} /> 삭제
                </button>
              )}
              <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
                저장하기
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
