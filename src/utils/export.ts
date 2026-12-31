import type { AppDataState, AppSettings, Client, PlanEntry } from '../types/plan.ts';
import { ACTIVITY_CATEGORY_LABELS } from '../types/plan.ts';
import {
  WEEKDAY_NAMES_KO,
  buildEntryBreakdownMap,
  formatHours,
  formatHoursWithHoliday,
  getAgencyForEntry,
  getClientVoucherTotalHours,
  summarizeEntries,
} from './calculations.ts';
import { getWeekday } from './holidays.ts';

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function getCoworkerDisplayName(
  entry: Pick<PlanEntry, 'coworkerId' | 'coworkerName'>,
  settings: AppSettings,
): string {
  if (entry.coworkerId) {
    const found = settings.coworkers.find((c) => c.id === entry.coworkerId);
    if (found) return found.name;
  }
  return entry.coworkerName?.trim() || '타 지원사';
}

export function getEntryWorkerAgencyLabel(entry: PlanEntry, settings: AppSettings): string {
  if (entry.workerRole === 'other') {
    return `타:${getCoworkerDisplayName(entry, settings)}`;
  }
  const agency = getAgencyForEntry(entry.agencyId, settings);
  return settings.agencies.length > 1 ? `본인(${agency.shortName})` : '본인';
}

export function buildMonthlyCsv(
  client: Client | null,
  entries: PlanEntry[],
  yearMonth: string,
  settings: AppSettings,
  clientsById: Record<string, Client>,
  agencyLabel = '전체 기관/지원사',
): string {
  const sorted = [...entries].sort((a, b) =>
    a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date),
  );
  const summary = summarizeEntries(sorted, settings);
  const breakdownMap = buildEntryBreakdownMap(sorted, settings);

  const headerMeta = [
    ['문서명', `${yearMonth} 장애인활동지원 서비스 제공계획서`],
    ['출력범위', agencyLabel],
    ['활동지원사', settings.workerName || '-'],
    ['이용자', client ? client.name : '전체 이용자'],
    [
      '총 계획시간(휴일1.5배 반영)',
      `${formatHours(summary.totalWeightedWorkMinutes)}시간 (실근로 ${formatHours(summary.totalWorkMinutes)}h / 본인 ${formatHours(summary.selfWeightedWorkMinutes)}h / 타지원사 ${formatHours(summary.otherWeightedWorkMinutes)}h)`,
    ],
    [],
    [
      '일자',
      '요일',
      '이용자',
      '담당/기관',
      '시작시간',
      '종료시간',
      '휴게(분)',
      '실제시간(h)',
      '환산시간(h)',
      '주간(h)',
      '심야(h)',
      '휴일(h)',
      '활동유형',
      '세부 활동내용',
      '비고',
    ],
  ];

  const rows = sorted.map((entry) => {
    const b = breakdownMap[entry.id];
    const weekday = WEEKDAY_NAMES_KO[getWeekday(entry.date)];
    const clientName = clientsById[entry.clientId]?.name ?? '-';
    const details = [entry.tags.join(', '), entry.activityDetails].filter(Boolean).join(' / ');
    return [
      entry.date,
      weekday,
      clientName,
      getEntryWorkerAgencyLabel(entry, settings),
      entry.startTime,
      entry.endTime,
      entry.breakMinutes,
      formatHours(b.workMinutes),
      formatHours(b.weightedWorkMinutes),
      formatHours(b.dayWorkMinutes),
      formatHours(b.nightWorkMinutes),
      formatHours(b.holidayWorkMinutes),
      ACTIVITY_CATEGORY_LABELS[entry.category],
      details || '-',
      [b.holidayName, entry.note].filter(Boolean).join(' / '),
    ];
  });

  const csvLines = [...headerMeta, ...rows].map((row) =>
    row.map((cell) => escapeCsvCell(cell)).join(','),
  );
  return `\uFEFF${csvLines.join('\r\n')}`;
}

export function buildKakaoSummaryText(
  client: Client | null,
  entries: PlanEntry[],
  yearMonth: string,
  settings: AppSettings,
  clientsById: Record<string, Client>,
  agencyLabel = '전체',
): string {
  const [year, month] = yearMonth.split('-');
  const sorted = [...entries].sort((a, b) =>
    a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date),
  );
  const summary = summarizeEntries(sorted, settings);
  const breakdownMap = buildEntryBreakdownMap(sorted, settings);

  const lines: string[] = [
    `[${year}년 ${Number(month)}월 장애인활동지원 제공계획]`,
    `구분: ${agencyLabel} | 활동지원사: ${settings.workerName || '-'}`,
    `이용자: ${client ? client.name : '전체 이용자'}`,
  ];

  if (client) {
    const voucher = getClientVoucherTotalHours(client);
    const plannedHours = summary.totalWeightedWorkMinutes / 60;
    lines.push(
      `바우처 ${voucher}h 중 총 ${formatHours(summary.totalWeightedWorkMinutes)}h (본인 ${formatHours(summary.selfWeightedWorkMinutes)}h${summary.otherWeightedWorkMinutes > 0 ? ` + 타지원사 ${formatHours(summary.otherWeightedWorkMinutes)}h` : ''} / 잔여 ${(voucher - plannedHours).toFixed(1)}h)`,
    );
  } else {
    lines.push(
      `총 계획시간: ${formatHours(summary.totalWeightedWorkMinutes)}h (본인 ${formatHours(summary.selfWeightedWorkMinutes)}h${summary.otherWeightedWorkMinutes > 0 ? ` / 타지원사 ${formatHours(summary.otherWeightedWorkMinutes)}h` : ''})`,
    );
  }

  lines.push(
    `주간 ${formatHours(summary.dayWorkMinutes)}h / 심야 ${formatHours(summary.nightWorkMinutes)}h / 휴일 ${formatHours(summary.holidayWorkMinutes)}h`,
    '---',
  );

  for (const entry of sorted) {
    const b = breakdownMap[entry.id];
    const weekday = WEEKDAY_NAMES_KO[getWeekday(entry.date)];
    const dayNum = entry.date.slice(8, 10);
    const prefix = client ? '' : `[${clientsById[entry.clientId]?.name ?? '-'}] `;
    const roleLabel = getEntryWorkerAgencyLabel(entry, settings);
    const details = [entry.tags.join(','), entry.activityDetails].filter(Boolean).join(' · ');
    lines.push(
      `${Number(month)}/${Number(dayNum)}(${weekday}) ${prefix}[${roleLabel}] ${entry.startTime}~${entry.endTime} (${formatHoursWithHoliday(b.workMinutes, b.weightedWorkMinutes, b.isHoliday)}) - ${ACTIVITY_CATEGORY_LABELS[entry.category]}${details ? `: ${details}` : ''}`,
    );
  }

  return lines.join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function serializeBackupJson(data: AppDataState): string {
  return JSON.stringify(
    {
      version: 3,
      exportedAt: new Date().toISOString(),
      data,
    },
    null,
    2,
  );
}

export function parseBackupJson(raw: string): AppDataState {
  const parsed = JSON.parse(raw) as { data?: AppDataState } | AppDataState;
  const candidate = 'data' in parsed && parsed.data ? parsed.data : (parsed as AppDataState);
  if (
    !candidate ||
    !Array.isArray(candidate.clients) ||
    !Array.isArray(candidate.entries) ||
    !Array.isArray(candidate.routines) ||
    !candidate.settings
  ) {
    throw new Error('올바른 활동지원 플랜 백업 파일이 아닙니다.');
  }
  return candidate;
}
