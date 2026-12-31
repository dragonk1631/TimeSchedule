import { toPng } from 'html-to-image';
import { Copy, FileSpreadsheet, Image as ImageIcon, Printer } from 'lucide-react';
import { useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import type { AppSettings, Client, PlanEntry } from '../types/plan.ts';
import { ACTIVITY_CATEGORY_SHORT } from '../types/plan.ts';
import {
  WEEKDAY_NAMES_KO,
  buildEntryBreakdownMap,
  formatCurrency,
  formatHours,
  formatHoursWithHoliday,
  getAgencyForEntry,
  getClientVoucherTotalHours,
  summarizeEntries,
} from '../utils/calculations.ts';
import {
  buildKakaoSummaryText,
  buildMonthlyCsv,
  downloadTextFile,
  getEntryWorkerAgencyLabel,
} from '../utils/export.ts';
import { getWeekday } from '../utils/holidays.ts';

interface ExportTabProps {
  yearMonth: string;
  selectedClientId: string;
  clients: Client[];
  entries: PlanEntry[];
  settings: AppSettings;
}

export function ExportTab({
  yearMonth,
  selectedClientId,
  clients,
  entries,
  settings,
}: ExportTabProps) {
  const { canUse } = useAuth();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [showEstimatedPay, setShowEstimatedPay] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportClientId, setExportClientId] = useState<string>(selectedClientId);
  const [exportScope, setExportScope] = useState<string>('ALL');

  const hasExtraAgencies = settings.agencies.length > 1;
  const hasCoworkers = settings.coworkers.length > 0;
  const showScopeFilter = hasExtraAgencies || hasCoworkers;

  const clientsById: Record<string, Client> = {};
  for (const c of clients) clientsById[c.id] = c;

  const activeClient = exportClientId === 'ALL' ? null : clientsById[exportClientId] ?? null;
  const selectedAgencyObj = settings.agencies.find((a) => a.id === exportScope) ?? null;

  const scopeLabel = !showScopeFilter
    ? settings.agencies[0]?.name ?? '주 소속기관'
    : exportScope === 'ALL'
      ? '전체 통합'
      : exportScope === 'SELF_ALL'
        ? '내 일정 전체'
        : selectedAgencyObj?.name ?? '선택 기관';

  const monthEntries = entries
    .filter((e) => {
      if (!e.date.startsWith(yearMonth)) return false;
      if (exportClientId !== 'ALL' && e.clientId !== exportClientId) return false;
      if (!showScopeFilter || exportScope === 'ALL') return true;
      if (exportScope === 'SELF_ALL') return e.workerRole !== 'other';
      return e.workerRole !== 'other' && getAgencyForEntry(e.agencyId, settings).id === exportScope;
    })
    .sort((a, b) =>
      a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date),
    );

  const clientAllMonthEntries = activeClient
    ? entries.filter((e) => e.date.startsWith(yearMonth) && e.clientId === activeClient.id)
    : [];
  const clientAllSummary = summarizeEntries(clientAllMonthEntries, settings);

  const summary = summarizeEntries(monthEntries, settings);
  const breakdownMap = buildEntryBreakdownMap(monthEntries, settings);
  const [year, month] = yearMonth.split('-');
  const voucherTotal = activeClient ? getClientVoucherTotalHours(activeClient) : null;
  const allPlannedHours = clientAllSummary.totalWeightedWorkMinutes / 60;

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPng = async () => {
    if (!canUse('export_png_image')) {
      setExportStatus('PNG 이미지 저장은 프로(Pro) 플랜 기능입니다.');
      return;
    }
    if (!sheetRef.current) return;
    try {
      setExportStatus('이미지를 생성하고 있습니다...');
      const dataUrl = await toPng(sheetRef.current, {
        backgroundColor: '#ffffff',
        pixelRatio: 2,
      });
      const link = document.createElement('a');
      link.download = `활동지원제공계획서_${yearMonth}_${activeClient?.name ?? '전체'}.png`;
      link.href = dataUrl;
      link.click();
      setExportStatus('이미지(PNG) 파일을 저장했습니다.');
    } catch {
      setExportStatus('이미지 저장에 실패했습니다. PDF 인쇄 기능을 이용해 주세요.');
    }
  };

  const handleDownloadCsv = () => {
    if (!canUse('export_csv_excel')) {
      setExportStatus('엑셀(CSV) 저장은 프로(Pro) 플랜 기능입니다.');
      return;
    }
    const csv = buildMonthlyCsv(
      activeClient,
      monthEntries,
      yearMonth,
      settings,
      clientsById,
      scopeLabel,
    );
    downloadTextFile(
      `활동지원제공계획서_${yearMonth}_${activeClient?.name ?? '전체'}.csv`,
      csv,
      'text/csv;charset=utf-8',
    );
    setExportStatus('엑셀(CSV) 파일을 저장했습니다.');
  };

  const handleCopyText = async () => {
    const text = buildKakaoSummaryText(
      activeClient,
      monthEntries,
      yearMonth,
      settings,
      clientsById,
      scopeLabel,
    );
    try {
      await navigator.clipboard.writeText(text);
      setExportStatus('카카오톡·문자 공유용 요약을 복사했습니다.');
    } catch {
      setExportStatus('클립보드 복사를 사용할 수 없는 브라우저입니다.');
    }
  };

  return (
    <div className="tab-pane">
      <div className="card no-print" style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 7 }}>
        <div className={showScopeFilter ? 'grid-2' : undefined}>
          <div className="field-group">
            <label className="field-label">출력 이용자</label>
            <select
              className="select"
              value={exportClientId}
              onChange={(e) => setExportClientId(e.target.value)}
            >
              <option value="ALL">전체 이용자</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          {showScopeFilter && (
            <div className="field-group">
              <label className="field-label">출력 범위</label>
              <select
                className="select"
                value={exportScope}
                onChange={(e) => setExportScope(e.target.value)}
              >
                <option value="ALL">전체 통합</option>
                <option value="SELF_ALL">내 일정만 (전체 기관)</option>
                {settings.agencies.map((ag) => (
                  <option key={ag.id} value={ag.id}>
                    {ag.name} 제출용
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={handlePrint}>
            <Printer size={14} /> PDF
          </button>
          <button type="button" className="btn btn-sm" style={{ flex: 1 }} onClick={handleDownloadPng}>
            <ImageIcon size={14} /> PNG
          </button>
          <button type="button" className="btn btn-sm" style={{ flex: 1 }} onClick={handleDownloadCsv}>
            <FileSpreadsheet size={14} /> 엑셀
          </button>
          <button type="button" className="btn btn-sm" style={{ flex: 1 }} onClick={handleCopyText}>
            <Copy size={14} /> 복사
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <input
              type="checkbox"
              checked={showEstimatedPay}
              onChange={(e) => setShowEstimatedPay(e.target.checked)}
            />
            예상 급여 표시
          </label>
          {exportStatus && <span style={{ color: 'var(--primary)', fontWeight: 600 }}>{exportStatus}</span>}
        </div>
      </div>

      {/* 표준 A4 서식 미리보기 (내부 스크롤) */}
      <div className="plan-sheet-wrapper">
        <div id="printable-plan-sheet" ref={sheetRef} className="plan-sheet">
          <h1 className="sheet-title">
            {year}년 {Number(month)}월 장애인활동지원 서비스 제공계획서
          </h1>

          <table className="sheet-table">
            <tbody>
              <tr>
                <th style={{ width: '16%' }}>제공기관</th>
                <td style={{ width: '34%' }}>{scopeLabel}</td>
                <th style={{ width: '16%' }}>활동지원사</th>
                <td style={{ width: '34%' }}>{settings.workerName || '(미입력)'}</td>
              </tr>
              <tr>
                <th>이용자 성명</th>
                <td>{activeClient ? activeClient.name : `전체 이용자 (${clients.length}명)`}</td>
                <th>근로기준</th>
                <td>
                  {selectedAgencyObj
                    ? `1일 ${selectedAgencyObj.dailyLimitHours}h / 1주 ${selectedAgencyObj.weeklyLimitHours}h`
                    : `1일 ${settings.agencies[0]?.dailyLimitHours ?? 8}h / 1주 ${settings.agencies[0]?.weeklyLimitHours ?? 40}h`}
                </td>
              </tr>
              <tr>
                <th>월 바우처 시간</th>
                <td>
                  {activeClient
                    ? `총 ${voucherTotal}h (잔여 ${(voucherTotal! - allPlannedHours).toFixed(1)}h)`
                    : '이용자 개별 선택 시 표시'}
                </td>
                <th>계획 합계</th>
                <td>
                  <strong>총 {formatHours(summary.totalWeightedWorkMinutes)}시간</strong>
                  {summary.totalWeightedWorkMinutes !== summary.totalWorkMinutes &&
                    ` (실근로 ${formatHours(summary.totalWorkMinutes)}h)`}
                  {' '}({summary.activeDays}일 · {monthEntries.length}건)
                </td>
              </tr>
              <tr>
                <th>시간 구분</th>
                <td colSpan={showEstimatedPay ? 1 : 3}>
                  주간 {formatHours(summary.dayWorkMinutes)}시간 · 심야{' '}
                  {formatHours(summary.nightWorkMinutes)}시간 · 휴일{' '}
                  {formatHours(summary.holidayWorkMinutes)}시간
                </td>
                {showEstimatedPay && (
                  <>
                    <th>본인 예상 급여</th>
                    <td>{formatCurrency(summary.estimatedPay)}</td>
                  </>
                )}
              </tr>
            </tbody>
          </table>

          <table className="sheet-table">
            <thead>
              <tr>
                <th style={{ width: '7%' }}>일자</th>
                <th style={{ width: '5%' }}>요일</th>
                {!activeClient && <th style={{ width: '10%' }}>이용자</th>}
                {showScopeFilter && <th style={{ width: '13%' }}>담당/기관</th>}
                <th style={{ width: '14%' }}>제공시간</th>
                <th style={{ width: '6%' }}>휴게</th>
                <th style={{ width: '12%' }}>실제시간</th>
                <th style={{ width: '7%' }}>유형</th>
                <th>세부 제공내용</th>
                <th style={{ width: '10%' }}>비고</th>
              </tr>
            </thead>
            <tbody>
              {monthEntries.length === 0 ? (
                <tr>
                  <td
                    colSpan={(activeClient ? 8 : 9) + (showScopeFilter ? 1 : 0)}
                    style={{ padding: '24px 8px', color: '#64748b' }}
                  >
                    선택한 조건에 해당하는 활동지원 계획이 없습니다.
                  </td>
                </tr>
              ) : (
                monthEntries.map((entry) => {
                  const b = breakdownMap[entry.id];
                  const wd = WEEKDAY_NAMES_KO[getWeekday(entry.date)];
                  const dayNum = Number(entry.date.slice(8, 10));
                  const details = [entry.tags.join(', '), entry.activityDetails]
                    .filter(Boolean)
                    .join(' · ');
                  const remarks = [b.holidayName, entry.note].filter(Boolean).join(' / ');

                  return (
                    <tr key={entry.id}>
                      <td>
                        {Number(month)}/{dayNum}
                      </td>
                      <td style={{ color: b.isHoliday ? '#e11d48' : undefined }}>{wd}</td>
                      {!activeClient && <td>{clientsById[entry.clientId]?.name ?? '-'}</td>}
                      {showScopeFilter && <td>{getEntryWorkerAgencyLabel(entry, settings)}</td>}
                      <td>
                        {entry.startTime}~{entry.endTime}
                      </td>
                      <td>{entry.breakMinutes > 0 ? `${entry.breakMinutes}분` : '-'}</td>
                      <td>
                        <strong>
                          {formatHoursWithHoliday(
                            b.workMinutes,
                            b.weightedWorkMinutes,
                            b.isHoliday,
                          )}
                        </strong>
                        {b.nightWorkMinutes > 0
                          ? ` (${formatHours(b.dayWorkMinutes)}/${formatHours(b.nightWorkMinutes)})`
                          : ''}
                      </td>
                      <td>{ACTIVITY_CATEGORY_SHORT[entry.category]}</td>
                      <td className="left">{details || '-'}</td>
                      <td className="left">{remarks || '-'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr>
                <th colSpan={(activeClient ? 4 : 5) + (showScopeFilter ? 1 : 0)}>합 계</th>
                <th>{formatHours(summary.totalWeightedWorkMinutes)}시간</th>
                <th colSpan={3} className="left">
                  실근로 {formatHours(summary.totalWorkMinutes)}h · 주간{' '}
                  {formatHours(summary.dayWorkMinutes)}h / 심야{' '}
                  {formatHours(summary.nightWorkMinutes)}h / 휴일{' '}
                  {formatHours(summary.holidayWorkMinutes)}h
                </th>
              </tr>
            </tfoot>
          </table>

          <div style={{ fontSize: 11, color: '#475569', marginTop: 6 }}>
            * 본 제공계획서는 월간 서비스 일정 계획용 표준 서식이며, 실제 제공시간은 바우처 단말기(스마트폰) 결제 내역 기준으로 정산됩니다.
          </div>

          <div className="sheet-signatures">
            <div className="signature-box">
              <span>이용자 (또는 보호자) 확인 :</span>
              <strong>{activeClient?.name ?? '                '} (서명/인)</strong>
            </div>
            <div className="signature-box">
              <span>활동지원사 작성 :</span>
              <strong>{settings.workerName || '                '} (서명/인)</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
