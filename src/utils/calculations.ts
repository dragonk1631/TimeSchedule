import type {
  Agency,
  AppSettings,
  Client,
  EntryBreakdown,
  EntryValidationResult,
  PlanEntry,
  WeeklyRoutine,
} from '../types/plan.ts';
import {
  addDays,
  getMonthDates,
  getStatutoryHolidayName,
  getWeekday,
  isHolidayDate,
} from './holidays.ts';

export const WEEKDAY_NAMES_KO = ['일', '월', '화', '수', '목', '금', '토'] as const;

export const DEFAULT_HOLIDAY_BONUS_CAP_HOURS = 4;

export function parseTimeToMinutes(timeStr: string): number {
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function minutesToTimeString(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  if (totalMinutes === 1440) return '24:00';
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatHours(minutes: number): string {
  const hours = minutes / 60;
  if (Number.isInteger(hours)) return `${hours}`;
  return Number(hours.toFixed(1)).toString();
}

export function formatHoursLabel(minutes: number): string {
  return `${formatHours(minutes)}시간`;
}

export function formatShortTime(timeStr: string): string {
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return timeStr;
  if (m === 0) return String(h).padStart(2, '0');
  return `${h}:${String(m).padStart(2, '0')}`;
}

export function formatCompactTimeRange(startTime: string, endTime: string): string {
  return `${formatShortTime(startTime)}~${formatShortTime(endTime)}`;
}

export function formatHoursWithHoliday(
  workMinutes: number,
  weightedWorkMinutes: number,
  isHoliday: boolean,
): string {
  const base = `${formatHours(workMinutes)}h`;
  if (isHoliday && weightedWorkMinutes !== workMinutes) {
    return `${base}(${formatHours(weightedWorkMinutes)})`;
  }
  return base;
}

export function formatCurrency(won: number): string {
  return `${Math.round(won).toLocaleString('ko-KR')}원`;
}

/**
 * 사양서(docs/DOMAIN_SPEC.md) 기준 필수 최소 휴게시간 계산
 * - 실근로 4시간 미만 (< 240분): 0분
 * - 실근로 4시간 이상 ~ 8시간 미만 (240 ~ 479분): 30분 필수
 * - 실근로 8시간 이상 (>= 480분): 60분(1시간) 필수
 */
export function calculateRequiredBreakMinutes(workMinutes: number): number {
  if (workMinutes >= 480) return 60;
  if (workMinutes >= 240) return 30;
  return 0;
}

/**
 * 체류시간(spanMinutes) 기준 필수 휴게시간 자동 제안
 * - 9시간 이상(540분↑, 예: 09:00~18:00 = 실근로 8h + 휴게 1h): 60분
 * - 4.5시간 이상(270분↑, 예: 09:00~13:30 = 실근로 4h + 휴게 30m): 30분
 */
export function getSuggestedBreakMinutes(
  spanMinutes: number,
  rule: AppSettings['autoBreakRule'],
): number {
  if (rule !== 'legal') return 0;
  if (spanMinutes >= 540) return 60;
  if (spanMinutes >= 270) return 30;
  return 0;
}

function getIntervalSpan(startTime: string, endTime: string): { start: number; end: number } {
  const start = parseTimeToMinutes(startTime);
  let end = parseTimeToMinutes(endTime);
  if (end <= start) {
    end += 1440;
  }
  return { start, end };
}

function overlapMinutes(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  const start = Math.max(aStart, bStart);
  const end = Math.min(aEnd, bEnd);
  return Math.max(0, end - start);
}

export function getAgencyForEntry(
  agencyId: string | undefined,
  settings: AppSettings,
): Agency {
  const found = settings.agencies.find((a) => a.id === agencyId);
  if (found) return found;
  if (settings.agencies.length > 0) return settings.agencies[0];
  return {
    id: 'agency-1',
    name: settings.agencyName || '기관 1',
    shortName: '1기관',
    dailyLimitHours: settings.dailyLimitHours || 8,
    weeklyLimitHours: settings.weeklyLimitHours || 40,
    color: '#0f766e',
  };
}

/**
 * 주간(06:00~22:00) 및 심야(22:00~06:00) 시간 분할 및 휴일 1.5배(일 최대 4시간 상한) 계산
 * @param alreadyHolidayBonusedMinutes 같은 날(동일 workerRole) 이전 일정에서 이미 1.5배 가산을 사용한 분 수
 */
export function calculateEntryBreakdown(
  entry: Pick<PlanEntry, 'date' | 'startTime' | 'endTime' | 'breakMinutes'> & {
    workerRole?: PlanEntry['workerRole'];
  },
  settings: AppSettings,
  alreadyHolidayBonusedMinutes = 0,
): EntryBreakdown {
  const { start, end } = getIntervalSpan(entry.startTime, entry.endTime);
  const spanMinutes = Math.max(0, end - start);
  const safeBreak = Math.min(Math.max(0, entry.breakMinutes || 0), spanMinutes);
  const workMinutes = spanMinutes - safeBreak;
  const requiredBreakMinutes = calculateRequiredBreakMinutes(workMinutes);

  const dayRaw =
    overlapMinutes(start, end, 360, 1320) + overlapMinutes(start, end, 1800, 2760);
  const nightRaw = Math.max(0, spanMinutes - dayRaw);

  const breakFromDay = Math.min(dayRaw, safeBreak);
  const remainingBreak = safeBreak - breakFromDay;
  const dayWorkMinutes = Math.max(0, dayRaw - breakFromDay);
  const nightWorkMinutes = Math.max(0, nightRaw - remainingBreak);

  const holidayName = getStatutoryHolidayName(entry.date, settings);
  const isHoliday = isHolidayDate(entry.date, settings);
  const holidayWorkMinutes = isHoliday ? workMinutes : 0;

  // 휴일 1.5배 가산 상한 (기본 4시간 = 240분, 최대 +2시간 추가)
  const capMinutes = Math.round(
    (settings.holidayBonusCapHours ?? DEFAULT_HOLIDAY_BONUS_CAP_HOURS) * 60,
  );
  const remainingBonusCap = Math.max(0, capMinutes - Math.max(0, alreadyHolidayBonusedMinutes));
  const holidayBonusMinutes = isHoliday ? Math.min(workMinutes, remainingBonusCap) : 0;
  const extraHolidayFactor = Math.max(0, settings.holidayMultiplier - 1);
  const weightedWorkMinutes = workMinutes + Math.round(holidayBonusMinutes * extraHolidayFactor);

  // 야간/주간 급여도 4시간 상한과 일치하도록 배분 (주간 우선 가산, 잔여분 심야 가산)
  const holidayBonusDay = Math.min(dayWorkMinutes, holidayBonusMinutes);
  const holidayBonusNight = Math.min(nightWorkMinutes, Math.max(0, holidayBonusMinutes - holidayBonusDay));

  const regularDayMinutes = dayWorkMinutes - holidayBonusDay;
  const regularNightMinutes = nightWorkMinutes - holidayBonusNight;
  const holidayDayMinutes = holidayBonusDay;
  const holidayNightMinutes = holidayBonusNight;

  const isOtherWorker = entry.workerRole === 'other';
  const wagePerMin = isOtherWorker ? 0 : settings.baseHourlyWage / 60;
  const holidayNightMultiplier =
    settings.holidayMultiplier + Math.max(0, settings.nightMultiplier - 1);

  const estimatedPay = isOtherWorker
    ? 0
    : regularDayMinutes * wagePerMin +
      regularNightMinutes * wagePerMin * settings.nightMultiplier +
      holidayDayMinutes * wagePerMin * settings.holidayMultiplier +
      holidayNightMinutes * wagePerMin * holidayNightMultiplier;

  return {
    spanMinutes,
    breakMinutes: safeBreak,
    requiredBreakMinutes,
    workMinutes,
    weightedWorkMinutes,
    holidayBonusMinutes,
    dayWorkMinutes,
    nightWorkMinutes,
    isHoliday,
    holidayName,
    holidayWorkMinutes,
    regularDayMinutes,
    regularNightMinutes,
    holidayDayMinutes,
    holidayNightMinutes,
    estimatedPay: Math.round(estimatedPay),
  };
}

/**
 * 일정 목록을 날짜·시작시각 순으로 순회하여, 같은 날 일요일·공휴일 1.5배 4시간 상한이
 * 누적 적용된 정확한 EntryBreakdown 맵을 생성합니다.
 */
export function buildEntryBreakdownMap(
  entries: PlanEntry[],
  settings: AppSettings,
): Record<string, EntryBreakdown> {
  const sorted = [...entries].sort((a, b) =>
    a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date),
  );
  const usedByDateAndRole: Record<string, number> = {};
  const map: Record<string, EntryBreakdown> = {};

  for (const entry of sorted) {
    const role = entry.workerRole ?? 'self';
    const agencyKey = role === 'other' ? entry.coworkerId ?? 'other' : getAgencyForEntry(entry.agencyId, settings).id;
    const key = `${entry.date}:${role}:${agencyKey}`;
    const alreadyUsed = usedByDateAndRole[key] ?? 0;
    const b = calculateEntryBreakdown(entry, settings, alreadyUsed);
    usedByDateAndRole[key] = alreadyUsed + b.holidayBonusMinutes;
    map[entry.id] = b;
  }

  return map;
}

export function getAlreadyHolidayBonusedMinutesForDate(
  entries: PlanEntry[],
  date: string,
  workerRole: PlanEntry['workerRole'],
  agencyId: string | undefined,
  settings: AppSettings,
  ignoreEntryId?: string,
): number {
  const targetRole = workerRole ?? 'self';
  const targetAgencyId = getAgencyForEntry(agencyId, settings).id;
  const sameDay = entries.filter((e) => {
    if (e.date !== date || e.id === ignoreEntryId) return false;
    if ((e.workerRole ?? 'self') !== targetRole) return false;
    if (targetRole === 'self') {
      return getAgencyForEntry(e.agencyId, settings).id === targetAgencyId;
    }
    return true;
  });
  const map = buildEntryBreakdownMap(sameDay, settings);
  return sameDay.reduce((sum, e) => sum + (map[e.id]?.holidayBonusMinutes ?? 0), 0);
}

export function getWeekRange(dateStr: string, weekStartsOn: 0 | 1): {
  weekStart: string;
  weekEnd: string;
} {
  const weekday = getWeekday(dateStr);
  const diff = (weekday - weekStartsOn + 7) % 7;
  const weekStart = addDays(dateStr, -diff);
  const weekEnd = addDays(weekStart, 6);
  return { weekStart, weekEnd };
}

export function entriesOverlap(
  a: Pick<PlanEntry, 'date' | 'startTime' | 'endTime'>,
  b: Pick<PlanEntry, 'date' | 'startTime' | 'endTime'>,
): boolean {
  if (a.date !== b.date) return false;
  const spanA = getIntervalSpan(a.startTime, a.endTime);
  const spanB = getIntervalSpan(b.startTime, b.endTime);
  return overlapMinutes(spanA.start, spanA.end, spanB.start, spanB.end) > 0;
}

/**
 * 기관별 1일 8시간 · 1주 40시간 한도 및 본인/타지원사 시간 중복 검증
 */
export function validatePlanEntry(
  candidate: Pick<
    PlanEntry,
    'clientId' | 'date' | 'startTime' | 'endTime' | 'breakMinutes' | 'workerRole' | 'agencyId'
  >,
  allEntries: PlanEntry[],
  settings: AppSettings,
  ignoreEntryId?: string,
): EntryValidationResult {
  const breakdown = calculateEntryBreakdown(candidate, settings);
  const validTime = breakdown.workMinutes > 0 && breakdown.spanMinutes <= 1440;

  const agency = getAgencyForEntry(candidate.agencyId, settings);
  const agencyDailyLimitMinutes = Math.round(
    (agency.dailyLimitHours || settings.dailyLimitHours || 8) * 60,
  );
  const agencyWeeklyLimitMinutes = Math.round(
    (agency.weeklyLimitHours || settings.weeklyLimitHours || 40) * 60,
  );

  const otherEntries = allEntries.filter((e) => e.id !== ignoreEntryId);
  const sameDayEntries = otherEntries.filter((e) => e.date === candidate.date);
  const isSelf = candidate.workerRole !== 'other';

  const selfOverlaps = isSelf
    ? sameDayEntries.filter((e) => e.workerRole !== 'other' && entriesOverlap(candidate, e))
    : [];

  const coworkerOverlaps = sameDayEntries.filter((e) => {
    if (e.clientId !== candidate.clientId) return false;
    if (isSelf) {
      return e.workerRole === 'other' && entriesOverlap(candidate, e);
    }
    return entriesOverlap(candidate, e);
  });

  const sumWork = (list: PlanEntry[]) =>
    list.reduce((sum, e) => sum + calculateEntryBreakdown(e, settings).workMinutes, 0);

  const selfDayAll = sameDayEntries.filter((e) => e.workerRole !== 'other');
  const selfDayAgency = selfDayAll.filter(
    (e) => getAgencyForEntry(e.agencyId, settings).id === agency.id,
  );

  const agencyDayMinutesBefore = sumWork(selfDayAgency);
  const agencyDayMinutesAfter = isSelf
    ? agencyDayMinutesBefore + breakdown.workMinutes
    : agencyDayMinutesBefore;

  const totalSelfDayMinutesAfter = sumWork(selfDayAll) + (isSelf ? breakdown.workMinutes : 0);

  const { weekStart, weekEnd } = getWeekRange(candidate.date, settings.weekStartsOn);
  const selfWeekAll = otherEntries.filter(
    (e) => e.workerRole !== 'other' && e.date >= weekStart && e.date <= weekEnd,
  );
  const selfWeekAgency = selfWeekAll.filter(
    (e) => getAgencyForEntry(e.agencyId, settings).id === agency.id,
  );

  const agencyWeekMinutesBefore = sumWork(selfWeekAgency);
  const agencyWeekMinutesAfter = isSelf
    ? agencyWeekMinutesBefore + breakdown.workMinutes
    : agencyWeekMinutesBefore;

  const totalSelfWeekMinutesAfter = sumWork(selfWeekAll) + (isSelf ? breakdown.workMinutes : 0);

  const exceedsAgencyDailyLimit = isSelf && agencyDayMinutesAfter > agencyDailyLimitMinutes;
  const exceedsAgencyWeeklyLimit = isSelf && agencyWeekMinutesAfter > agencyWeeklyLimitMinutes;

  return {
    validTime,
    selfOverlaps,
    coworkerOverlaps,
    agencyDayMinutesBefore,
    agencyDayMinutesAfter,
    agencyDailyLimitMinutes,
    exceedsAgencyDailyLimit,
    dailyRemainingBefore: Math.max(0, agencyDailyLimitMinutes - agencyDayMinutesBefore),
    weekStart,
    weekEnd,
    agencyWeekMinutesBefore,
    agencyWeekMinutesAfter,
    agencyWeeklyLimitMinutes,
    exceedsAgencyWeeklyLimit,
    weeklyRemainingBefore: Math.max(0, agencyWeeklyLimitMinutes - agencyWeekMinutesBefore),
    totalSelfDayMinutesAfter,
    totalSelfWeekMinutesAfter,
  };
}

export interface MonthSummary {
  totalWorkMinutes: number;
  totalWeightedWorkMinutes: number;
  selfWorkMinutes: number;
  selfWeightedWorkMinutes: number;
  otherWorkMinutes: number;
  otherWeightedWorkMinutes: number;
  dayWorkMinutes: number;
  nightWorkMinutes: number;
  holidayWorkMinutes: number;
  estimatedPay: number;
  entryCount: number;
  activeDays: number;
}

export function summarizeEntries(entries: PlanEntry[], settings: AppSettings): MonthSummary {
  const breakdownMap = buildEntryBreakdownMap(entries, settings);
  const daySet = new Set<string>();
  let totalWorkMinutes = 0;
  let totalWeightedWorkMinutes = 0;
  let selfWorkMinutes = 0;
  let selfWeightedWorkMinutes = 0;
  let otherWorkMinutes = 0;
  let otherWeightedWorkMinutes = 0;
  let dayWorkMinutes = 0;
  let nightWorkMinutes = 0;
  let holidayWorkMinutes = 0;
  let estimatedPay = 0;

  for (const entry of entries) {
    const b = breakdownMap[entry.id];
    totalWorkMinutes += b.workMinutes;
    totalWeightedWorkMinutes += b.weightedWorkMinutes;
    if (entry.workerRole === 'other') {
      otherWorkMinutes += b.workMinutes;
      otherWeightedWorkMinutes += b.weightedWorkMinutes;
    } else {
      selfWorkMinutes += b.workMinutes;
      selfWeightedWorkMinutes += b.weightedWorkMinutes;
    }
    dayWorkMinutes += b.dayWorkMinutes;
    nightWorkMinutes += b.nightWorkMinutes;
    holidayWorkMinutes += b.holidayWorkMinutes;
    estimatedPay += b.estimatedPay;
    if (b.workMinutes > 0) {
      daySet.add(entry.date);
    }
  }

  return {
    totalWorkMinutes,
    totalWeightedWorkMinutes,
    selfWorkMinutes,
    selfWeightedWorkMinutes,
    otherWorkMinutes,
    otherWeightedWorkMinutes,
    dayWorkMinutes,
    nightWorkMinutes,
    holidayWorkMinutes,
    estimatedPay,
    entryCount: entries.length,
    activeDays: daySet.size,
  };
}

export function getClientVoucherTotalHours(client: Client): number {
  return (
    (client.voucherBasicHours || 0) +
    (client.voucherExtraHours || 0) +
    (client.carryOverHours || 0)
  );
}

export interface AgencyWeekUsage {
  agency: Agency;
  workMinutes: number;
  limitMinutes: number;
  isOver: boolean;
}

export interface CalendarWeekRow {
  weekStart: string;
  weekEnd: string;
  selfWorkMinutes: number;
  selfWeightedWorkMinutes: number;
  otherWorkMinutes: number;
  otherWeightedWorkMinutes: number;
  agencyUsages: AgencyWeekUsage[];
  hasAnyAgencyOver: boolean;
  hasAnyAgencyNearFull: boolean;
  days: (string | null)[];
}

export function buildCalendarWeeks(
  yearMonth: string,
  allEntries: PlanEntry[],
  settings: AppSettings,
): CalendarWeekRow[] {
  const [year, month] = yearMonth.split('-').map(Number);
  const dates = getMonthDates(yearMonth);
  const firstWeekday = getWeekday(dates[0]);
  const leadingEmpty = (firstWeekday - settings.weekStartsOn + 7) % 7;

  const cells: (string | null)[] = [];
  for (let i = 0; i < leadingEmpty; i += 1) {
    cells.push(null);
  }
  for (const d of dates) {
    cells.push(d);
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  const breakdownMap = buildEntryBreakdownMap(allEntries, settings);

  const rows: CalendarWeekRow[] = [];
  for (let i = 0; i < cells.length; i += 7) {
    const days = cells.slice(i, i + 7);
    const firstNonNull =
      days.find((d): d is string => d !== null) ??
      `${year}-${String(month).padStart(2, '0')}-01`;
    const { weekStart, weekEnd } = getWeekRange(firstNonNull, settings.weekStartsOn);
    const weekEntries = allEntries.filter((e) => e.date >= weekStart && e.date <= weekEnd);

    let selfWorkMinutes = 0;
    let selfWeightedWorkMinutes = 0;
    let otherWorkMinutes = 0;
    let otherWeightedWorkMinutes = 0;
    const byAgency: Record<string, number> = {};

    for (const e of weekEntries) {
      const b = breakdownMap[e.id];
      if (e.workerRole === 'other') {
        otherWorkMinutes += b.workMinutes;
        otherWeightedWorkMinutes += b.weightedWorkMinutes;
      } else {
        selfWorkMinutes += b.workMinutes;
        selfWeightedWorkMinutes += b.weightedWorkMinutes;
        const ag = getAgencyForEntry(e.agencyId, settings);
        byAgency[ag.id] = (byAgency[ag.id] ?? 0) + b.workMinutes;
      }
    }

    const agencyUsages: AgencyWeekUsage[] = settings.agencies.map((agency) => {
      const workMinutes = byAgency[agency.id] ?? 0;
      const limitMinutes = Math.round(agency.weeklyLimitHours * 60);
      return {
        agency,
        workMinutes,
        limitMinutes,
        isOver: workMinutes > limitMinutes,
      };
    });

    const hasAnyAgencyOver = agencyUsages.some((u) => u.isOver);
    const hasAnyAgencyNearFull =
      !hasAnyAgencyOver &&
      agencyUsages.some((u) => u.limitMinutes > 0 && u.workMinutes >= u.limitMinutes * 0.9);

    rows.push({
      weekStart,
      weekEnd,
      selfWorkMinutes,
      selfWeightedWorkMinutes,
      otherWorkMinutes,
      otherWeightedWorkMinutes,
      agencyUsages,
      hasAnyAgencyOver,
      hasAnyAgencyNearFull,
      days,
    });
  }

  return rows;
}

export type RoutineLimitMode = 'skip' | 'clamp' | 'allow';

export interface RoutineSkipInfo {
  date: string;
  routineTitle: string;
  reason: string;
}

export interface RoutineGenerationPreview {
  proposedEntries: PlanEntry[];
  skipped: RoutineSkipInfo[];
  adjustedCount: number;
  totalMinutes: number;
}

export function generateRoutinePreview(
  routines: WeeklyRoutine[],
  yearMonth: string,
  existingEntries: PlanEntry[],
  settings: AppSettings,
  options: {
    limitMode: RoutineLimitMode;
    clientIdFilter?: string;
  },
): RoutineGenerationPreview {
  const activeRoutines = routines.filter(
    (r) =>
      r.active &&
      r.weekdays.length > 0 &&
      (!options.clientIdFilter || r.clientId === options.clientIdFilter),
  );

  const monthDates = getMonthDates(yearMonth);
  const simulatedEntries = [...existingEntries];
  const proposedEntries: PlanEntry[] = [];
  const skipped: RoutineSkipInfo[] = [];
  let adjustedCount = 0;
  let totalMinutes = 0;

  for (const date of monthDates) {
    const weekday = getWeekday(date);
    const holidayName = getStatutoryHolidayName(date, settings);

    for (const routine of activeRoutines) {
      if (!routine.weekdays.includes(weekday)) continue;

      if (routine.skipHolidays && (holidayName !== null || weekday === 0)) {
        skipped.push({
          date,
          routineTitle: routine.title,
          reason: holidayName ? `공휴일 제외(${holidayName})` : '일요일 제외',
        });
        continue;
      }

      const agency = getAgencyForEntry(routine.agencyId, settings);
      let candidate: PlanEntry = {
        id: `routine-${routine.id}-${date}`,
        clientId: routine.clientId,
        date,
        startTime: routine.startTime,
        endTime: routine.endTime,
        breakMinutes: routine.breakMinutes,
        category: routine.category,
        activityDetails: routine.activityDetails,
        tags: [...routine.tags],
        note: '',
        workerRole: routine.workerRole ?? 'self',
        agencyId: agency.id,
        coworkerId: routine.coworkerId,
        coworkerName: routine.coworkerName,
        fromRoutineId: routine.id,
      };

      const validation = validatePlanEntry(candidate, simulatedEntries, settings);

      if (!validation.validTime) {
        skipped.push({
          date,
          routineTitle: routine.title,
          reason: '유효하지 않은 시간 설정',
        });
        continue;
      }

      if (validation.selfOverlaps.length > 0) {
        skipped.push({
          date,
          routineTitle: routine.title,
          reason: '본인 기존 일정과 시간 중복',
        });
        continue;
      }

      if (candidate.workerRole === 'other' && validation.coworkerOverlaps.length > 0) {
        skipped.push({
          date,
          routineTitle: routine.title,
          reason: '같은 이용자의 기존 일정과 시간 중복',
        });
        continue;
      }

      if (
        candidate.workerRole !== 'other' &&
        options.limitMode !== 'allow' &&
        (validation.exceedsAgencyDailyLimit || validation.exceedsAgencyWeeklyLimit)
      ) {
        const availableMinutes = Math.min(
          validation.dailyRemainingBefore,
          validation.weeklyRemainingBefore,
        );

        if (options.limitMode === 'skip' || availableMinutes < 30) {
          const reasonParts: string[] = [];
          if (validation.exceedsAgencyDailyLimit) {
            reasonParts.push(`${agency.shortName} 일 ${agency.dailyLimitHours}h 초과`);
          }
          if (validation.exceedsAgencyWeeklyLimit) {
            reasonParts.push(`${agency.shortName} 주 ${agency.weeklyLimitHours}h 초과`);
          }
          skipped.push({
            date,
            routineTitle: routine.title,
            reason: reasonParts.join(' · '),
          });
          continue;
        }

        const startMin = parseTimeToMinutes(candidate.startTime);
        const adjustedBreak = Math.max(
          candidate.breakMinutes,
          calculateRequiredBreakMinutes(availableMinutes),
        );
        const newEndMin = startMin + availableMinutes + adjustedBreak;
        if (newEndMin > 1440) {
          skipped.push({
            date,
            routineTitle: routine.title,
            reason: '자정 이후 시간 조정 불가',
          });
          continue;
        }

        candidate = {
          ...candidate,
          endTime: minutesToTimeString(newEndMin),
          breakMinutes: adjustedBreak,
          note: `${agency.shortName} 한도 맞춤 조정`,
        };
        const recheck = validatePlanEntry(candidate, simulatedEntries, settings);
        if (recheck.selfOverlaps.length > 0) {
          skipped.push({
            date,
            routineTitle: routine.title,
            reason: '조정된 시간이 본인 일정과 중복',
          });
          continue;
        }
        adjustedCount += 1;
      }

      const b = calculateEntryBreakdown(candidate, settings);
      totalMinutes += b.workMinutes;
      simulatedEntries.push(candidate);
      proposedEntries.push(candidate);
    }
  }

  return {
    proposedEntries,
    skipped,
    adjustedCount,
    totalMinutes,
  };
}

export interface AgencySplitSegment {
  agencyId: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  requiredBreakMinutes: number;
  workMinutes: number;
}

export interface AgencySplitResult {
  valid: boolean;
  error?: string;
  segments: AgencySplitSegment[];
}

/**
 * 전체 일정(startTime ~ endTime)을 A기관(시작) → B기관(종료)으로 모순 없이 분할합니다.
 * - A기관 실근로시간(firstWorkMinutes) + A기관 휴게(breakA)
 * - 전환 휴식(gapMinutes)
 * - B기관 실근로시간(secondWork) + B기관 휴게(breakB)
 * - 각 기관별 필수 최소 휴게시간(4h↑ 30분 / 8h↑ 60분)을 반환합니다.
 */
export function splitTimeAcrossAgencies(params: {
  startTime: string;
  endTime: string;
  firstAgencyId: string;
  secondAgencyId: string;
  firstWorkMinutes: number;
  breakAMinutes: number;
  gapMinutes: number;
  breakBMinutes: number;
}): AgencySplitResult {
  const { start, end } = getIntervalSpan(params.startTime, params.endTime);
  const totalSpan = Math.max(0, end - start);
  const breakA = Math.max(0, params.breakAMinutes || 0);
  const gap = Math.max(0, params.gapMinutes || 0);
  const breakB = Math.max(0, params.breakBMinutes || 0);

  const totalAvailableWork = totalSpan - breakA - gap - breakB;
  if (totalAvailableWork < 60) {
    return {
      valid: false,
      error: '휴게/전환 시간을 제외한 총 실근로시간이 최소 1시간 이상이어야 합니다.',
      segments: [],
    };
  }

  const minWork = 30;
  const clampedFirstWork = Math.min(
    Math.max(minWork, Math.round(params.firstWorkMinutes)),
    totalAvailableWork - minWork,
  );
  const secondWork = totalAvailableWork - clampedFirstWork;

  const firstEnd = start + clampedFirstWork + breakA;
  const secondStart = firstEnd + gap;
  const secondEnd = secondStart + secondWork + breakB;

  if (secondEnd > 1440) {
    return {
      valid: false,
      error: '분할된 종료 시각이 자정(24:00)을 넘습니다.',
      segments: [],
    };
  }

  return {
    valid: true,
    segments: [
      {
        agencyId: params.firstAgencyId,
        startTime: minutesToTimeString(start),
        endTime: minutesToTimeString(firstEnd),
        breakMinutes: breakA,
        requiredBreakMinutes: calculateRequiredBreakMinutes(clampedFirstWork),
        workMinutes: clampedFirstWork,
      },
      {
        agencyId: params.secondAgencyId,
        startTime: minutesToTimeString(secondStart),
        endTime: minutesToTimeString(secondEnd),
        breakMinutes: breakB,
        requiredBreakMinutes: calculateRequiredBreakMinutes(secondWork),
        workMinutes: secondWork,
      },
    ],
  };
}

/**
 * 교차 분할 배정 (A1 → B1 → A2 → B2)
 * 한 기관이 휴식하는 시간 동안 다른 기관 근무를 배치해 공백 없이 연속 근무하면서
 * 각 기관별 필수 휴게시간을 충족하도록 자동 분할합니다.
 * 예: 09:00~19:00 (10h, A 5h / B 5h, 교차휴식 60분)
 *   - A1: 09:00~13:00 (4h)
 *   - B1: 13:00~14:00 (1h)  ← A기관 휴식 1h
 *   - A2: 14:00~15:00 (1h)  ← B기관 휴식 1h
 *   - B2: 15:00~19:00 (4h)
 */
export function splitTimeInterleavedAcrossAgencies(params: {
  startTime: string;
  endTime: string;
  firstAgencyId: string;
  secondAgencyId: string;
  firstWorkMinutes: number;
  crossBreakMinutes: number;
}): AgencySplitResult {
  const { start, end } = getIntervalSpan(params.startTime, params.endTime);
  const totalSpan = Math.max(0, end - start);

  if (totalSpan < 120) {
    return {
      valid: false,
      error: '교차 분할은 최소 2시간 이상의 연속 일정에서만 가능합니다.',
      segments: [],
    };
  }
  if (end > 1440) {
    return {
      valid: false,
      error: '종료 시각이 자정(24:00)을 넘습니다.',
      segments: [],
    };
  }

  const desiredCross = Math.max(30, Math.round(params.crossBreakMinutes || 60));
  const minAgencyWork = 60;
  const clampedFirstWork = Math.min(
    Math.max(minAgencyWork, Math.round(params.firstWorkMinutes)),
    totalSpan - minAgencyWork,
  );
  const secondWork = totalSpan - clampedFirstWork;

  const reqBreakA = calculateRequiredBreakMinutes(clampedFirstWork);
  const reqBreakB = calculateRequiredBreakMinutes(secondWork);

  // B1 길이가 A기관의 휴식시간이 되고, A2 길이가 B기관의 휴식시간이 됨
  const b1 = Math.min(secondWork - 30, Math.max(desiredCross, reqBreakA));
  const a2 = Math.min(clampedFirstWork - 30, Math.max(desiredCross, reqBreakB));

  if (b1 < reqBreakA || a2 < reqBreakB || b1 <= 0 || a2 <= 0) {
    return {
      valid: false,
      error: '각 기관의 최소 근무시간이 부족해 필수 휴게 교차 배치가 어렵습니다. 순차 분할을 이용하거나 시간을 조정해 주세요.',
      segments: [],
    };
  }

  const a1 = clampedFirstWork - a2;
  const b2 = secondWork - b1;

  if (a1 < 30 || b2 < 30) {
    return {
      valid: false,
      error: '분할된 파트 중 30분 미만 구간이 생깁니다. 교차 휴식시간이나 배분 비율을 조정해 주세요.',
      segments: [],
    };
  }

  const t0 = start;
  const t1 = t0 + a1;
  const t2 = t1 + b1;
  const t3 = t2 + a2;
  const t4 = t3 + b2;

  return {
    valid: true,
    segments: [
      {
        agencyId: params.firstAgencyId,
        startTime: minutesToTimeString(t0),
        endTime: minutesToTimeString(t1),
        breakMinutes: 0,
        requiredBreakMinutes: 0,
        workMinutes: a1,
      },
      {
        agencyId: params.secondAgencyId,
        startTime: minutesToTimeString(t1),
        endTime: minutesToTimeString(t2),
        breakMinutes: 0,
        requiredBreakMinutes: 0,
        workMinutes: b1,
      },
      {
        agencyId: params.firstAgencyId,
        startTime: minutesToTimeString(t2),
        endTime: minutesToTimeString(t3),
        breakMinutes: 0,
        requiredBreakMinutes: 0,
        workMinutes: a2,
      },
      {
        agencyId: params.secondAgencyId,
        startTime: minutesToTimeString(t3),
        endTime: minutesToTimeString(t4),
        breakMinutes: 0,
        requiredBreakMinutes: 0,
        workMinutes: b2,
      },
    ],
  };
}

export interface OptimalAgencyTarget {
  agencyId: string;
  targetWeightedMinutes: number; // 이 기관에 추가로 채우고 싶은 목표 환산시간(분)
}

export interface OptimalPlanOptions {
  startTime: string; // 하루 시작 시각 (예: '09:00')
  dailyTotalHours: number; // 하루 목표 총 체류시간 (예: 8 또는 10)
  weekdays: number[]; // 배정 가능 요일 (0=일 .. 6=토)
  skipHolidays: boolean; // 법정공휴일 제외 여부
  crossBreakMinutes: number; // 교차 분할 시 휴식시간 (30 또는 60)
}

export interface OptimalPlanResult {
  proposedEntries: PlanEntry[];
  allocatedByAgency: Record<string, { workMinutes: number; weightedMinutes: number }>;
  remainingByAgency: Record<string, number>;
  totalWorkMinutes: number;
  totalWeightedMinutes: number;
  usedDays: number;
  skippedReasons: string[];
}

/**
 * 이용자의 월 바우처 잔여 시간(타 지원사 시간 제외)을 기관별 목표 비율에 맞춰
 * 사양서(기관별 일 8h·주 40h, 필수 휴게 4h↑30분/8h↑60분, 교차 분할 A1-B1-A2-B2, 휴일 1.5배 4h 상한)에 따라
 * 자동으로 최적 시간표를 생성합니다.
 */
export function generateOptimalMonthlyPlan(
  client: Client,
  yearMonth: string,
  existingEntries: PlanEntry[],
  settings: AppSettings,
  agencyTargets: OptimalAgencyTarget[],
  options: OptimalPlanOptions,
): OptimalPlanResult {
  const monthDates = getMonthDates(yearMonth);
  const simulatedEntries = [...existingEntries];
  const proposedEntries: PlanEntry[] = [];
  const usedDaySet = new Set<string>();
  const skippedReasons: string[] = [];

  const remaining: Record<string, number> = {};
  const allocatedByAgency: Record<string, { workMinutes: number; weightedMinutes: number }> = {};

  for (const t of agencyTargets) {
    remaining[t.agencyId] = Math.max(0, Math.round(t.targetWeightedMinutes));
    allocatedByAgency[t.agencyId] = { workMinutes: 0, weightedMinutes: 0 };
  }

  const startMin = parseTimeToMinutes(options.startTime);
  const dailySpanTarget = Math.max(120, Math.round(options.dailyTotalHours * 60));

  for (const date of monthDates) {
    const activeTargets = agencyTargets.filter((t) => remaining[t.agencyId] >= 30);
    if (activeTargets.length === 0) break;

    const weekday = getWeekday(date);
    if (!options.weekdays.includes(weekday)) continue;

    const holidayName = getStatutoryHolidayName(date, settings);
    if (options.skipHolidays && holidayName !== null) {
      skippedReasons.push(`${date.slice(5)} 공휴일(${holidayName}) 제외`);
      continue;
    }

    // 이 날 이미 일정이 있으면 건너뜀 (기존 계획 보존)
    if (simulatedEntries.some((e) => e.date === date && e.workerRole !== 'other')) {
      continue;
    }

    const isHoliday = isHolidayDate(date, settings);
    const estimateWeighted = (workMins: number): number => {
      if (!isHoliday) return workMins;
      const cap = Math.round((settings.holidayBonusCapHours ?? DEFAULT_HOLIDAY_BONUS_CAP_HOURS) * 60);
      const bonus = Math.min(workMins, cap);
      return workMins + Math.round(bonus * Math.max(0, settings.holidayMultiplier - 1));
    };

    // 2개 이상 기관이 남아있으면 교차 분할(A1-B1-A2-B2) 시도
    if (activeTargets.length >= 2) {
      const aTarget = activeTargets[0];
      const bTarget = activeTargets[1];
      const agencyA = getAgencyForEntry(aTarget.agencyId, settings);
      const agencyB = getAgencyForEntry(bTarget.agencyId, settings);

      // 각 기관의 오늘 남은 주간·일 한도 확인
      const probeA = validatePlanEntry(
        {
          clientId: client.id,
          date,
          startTime: options.startTime,
          endTime: minutesToTimeString(Math.min(1440, startMin + 60)),
          breakMinutes: 0,
          workerRole: 'self',
          agencyId: agencyA.id,
        },
        simulatedEntries,
        settings,
      );
      const probeB = validatePlanEntry(
        {
          clientId: client.id,
          date,
          startTime: options.startTime,
          endTime: minutesToTimeString(Math.min(1440, startMin + 60)),
          breakMinutes: 0,
          workerRole: 'self',
          agencyId: agencyB.id,
        },
        simulatedEntries,
        settings,
      );

      const maxWorkA = Math.min(
        probeA.dailyRemainingBefore,
        probeA.weeklyRemainingBefore,
        Math.round(isHoliday ? remaining[aTarget.agencyId] / 1.1 : remaining[aTarget.agencyId]),
      );
      const maxWorkB = Math.min(
        probeB.dailyRemainingBefore,
        probeB.weeklyRemainingBefore,
        Math.round(isHoliday ? remaining[bTarget.agencyId] / 1.1 : remaining[bTarget.agencyId]),
      );

      const totalDayWork = Math.min(dailySpanTarget, maxWorkA + maxWorkB);
      if (maxWorkA >= 60 && maxWorkB >= 60 && totalDayWork >= 180) {
        // 남은 목표 비율로 A/B 배분
        const ratioA =
          remaining[aTarget.agencyId] /
          (remaining[aTarget.agencyId] + remaining[bTarget.agencyId]);
        let workA = Math.round((totalDayWork * ratioA) / 30) * 30;
        workA = Math.min(Math.max(60, workA), maxWorkA, totalDayWork - 60);
        const workB = Math.min(maxWorkB, totalDayWork - workA);
        const actualTotal = workA + workB;
        const endMin = startMin + actualTotal;

        if (endMin <= 1440) {
          const splitRes = splitTimeInterleavedAcrossAgencies({
            startTime: minutesToTimeString(startMin),
            endTime: minutesToTimeString(endMin),
            firstAgencyId: agencyA.id,
            secondAgencyId: agencyB.id,
            firstWorkMinutes: workA,
            crossBreakMinutes: options.crossBreakMinutes,
          });

          if (splitRes.valid) {
            const dayEntries: PlanEntry[] = splitRes.segments.map((seg, idx) => ({
              id: `auto-opt-${date}-${idx}-${seg.agencyId}`,
              clientId: client.id,
              date,
              startTime: seg.startTime,
              endTime: seg.endTime,
              breakMinutes: seg.breakMinutes,
              category: 'physical',
              activityDetails: '최적 자동배정',
              tags: [],
              note: `자동교차(${getAgencyForEntry(seg.agencyId, settings).shortName})`,
              workerRole: 'self',
              agencyId: seg.agencyId,
              fromRoutineId: 'optimal-auto',
            }));

            const bdMap = buildEntryBreakdownMap(dayEntries, settings);
            for (const ent of dayEntries) {
              const bd = bdMap[ent.id];
              simulatedEntries.push(ent);
              proposedEntries.push(ent);
              allocatedByAgency[ent.agencyId].workMinutes += bd.workMinutes;
              allocatedByAgency[ent.agencyId].weightedMinutes += bd.weightedWorkMinutes;
              remaining[ent.agencyId] = Math.max(0, remaining[ent.agencyId] - bd.weightedWorkMinutes);
            }
            usedDaySet.add(date);
            continue;
          }
        }
      }
    }

    // 단일 기관 배정 (또는 한쪽 기관만 목표가 남은 날)
    for (const target of activeTargets) {
      const ag = getAgencyForEntry(target.agencyId, settings);
      const probe = validatePlanEntry(
        {
          clientId: client.id,
          date,
          startTime: options.startTime,
          endTime: minutesToTimeString(Math.min(1440, startMin + 60)),
          breakMinutes: 0,
          workerRole: 'self',
          agencyId: ag.id,
        },
        simulatedEntries,
        settings,
      );

      const maxByLimit = Math.min(probe.dailyRemainingBefore, probe.weeklyRemainingBefore);
      if (maxByLimit < 60) continue;

      let workMins = Math.min(maxByLimit, dailySpanTarget);
      // 목표 환산시간을 초과하지 않도록 30분 단위 하향 조정
      while (workMins > 60 && estimateWeighted(workMins) > remaining[target.agencyId] + 15) {
        workMins -= 30;
      }
      workMins = Math.floor(workMins / 30) * 30;
      if (workMins < 60) continue;

      const reqBreak = calculateRequiredBreakMinutes(workMins);
      const endMin = startMin + workMins + reqBreak;
      if (endMin > 1440) continue;

      const entry: PlanEntry = {
        id: `auto-opt-${date}-${ag.id}`,
        clientId: client.id,
        date,
        startTime: minutesToTimeString(startMin),
        endTime: minutesToTimeString(endMin),
        breakMinutes: reqBreak,
        category: 'physical',
        activityDetails: '최적 자동배정',
        tags: [],
        note: `자동배정(${ag.shortName})`,
        workerRole: 'self',
        agencyId: ag.id,
        fromRoutineId: 'optimal-auto',
      };

      const check = validatePlanEntry(entry, simulatedEntries, settings);
      if (check.selfOverlaps.length > 0) continue;

      const bd = calculateEntryBreakdown(entry, settings);
      simulatedEntries.push(entry);
      proposedEntries.push(entry);
      allocatedByAgency[ag.id].workMinutes += bd.workMinutes;
      allocatedByAgency[ag.id].weightedMinutes += bd.weightedWorkMinutes;
      remaining[ag.id] = Math.max(0, remaining[ag.id] - bd.weightedWorkMinutes);
      usedDaySet.add(date);
      break;
    }
  }

  let totalWorkMinutes = 0;
  let totalWeightedMinutes = 0;
  for (const agId of Object.keys(allocatedByAgency)) {
    totalWorkMinutes += allocatedByAgency[agId].workMinutes;
    totalWeightedMinutes += allocatedByAgency[agId].weightedMinutes;
  }

  return {
    proposedEntries,
    allocatedByAgency,
    remainingByAgency: remaining,
    totalWorkMinutes,
    totalWeightedMinutes,
    usedDays: usedDaySet.size,
    skippedReasons,
  };
}


