import assert from 'node:assert/strict';
import test from 'node:test';
import type { AppSettings, PlanEntry, WeeklyRoutine } from '../types/plan.ts';
import {
  buildEntryBreakdownMap,
  calculateEntryBreakdown,
  calculateRequiredBreakMinutes,
  formatCompactTimeRange,
  formatHoursWithHoliday,
  generateOptimalMonthlyPlan,
  generateRoutinePreview,
  getWeekRange,
  splitTimeAcrossAgencies,
  splitTimeInterleavedAcrossAgencies,
  summarizeEntries,
  validatePlanEntry,
} from './calculations.ts';
import { getStatutoryHolidayName, isHolidayDate } from './holidays.ts';

const baseSettings: AppSettings = {
  workerName: '김지원',
  agencyName: '행복센터',
  agencies: [
    { id: 'agency-1', name: '행복센터', shortName: '행복', dailyLimitHours: 8, weeklyLimitHours: 40, color: '#0f766e' },
    { id: 'agency-2', name: '희망센터', shortName: '희망', dailyLimitHours: 8, weeklyLimitHours: 40, color: '#2563eb' },
    { id: 'agency-3', name: '나눔센터', shortName: '나눔', dailyLimitHours: 8, weeklyLimitHours: 40, color: '#9333ea' },
  ],
  coworkers: [{ id: 'cw-1', name: '최지원사' }],
  baseHourlyWage: 16620,
  nightMultiplier: 1.5,
  holidayMultiplier: 1.5,
  saturdayIsHoliday: false,
  dailyLimitHours: 8,
  weeklyLimitHours: 40,
  weekStartsOn: 0,
  autoBreakRule: 'none',
  customHolidays: {},
  excludedHolidays: [],
};

test('주간·심야 시간 분할 및 휴게시간 차감 계산', () => {
  const dayShift = calculateEntryBreakdown(
    { date: '2026-12-07', startTime: '09:00', endTime: '18:00', breakMinutes: 60 },
    baseSettings,
  );
  assert.equal(dayShift.workMinutes, 480);
  assert.equal(dayShift.dayWorkMinutes, 480);
  assert.equal(dayShift.nightWorkMinutes, 0);
  assert.equal(dayShift.isHoliday, false);

  const nightShift = calculateEntryBreakdown(
    { date: '2026-12-07', startTime: '20:00', endTime: '01:00', breakMinutes: 0 },
    baseSettings,
  );
  assert.equal(nightShift.workMinutes, 300);
  assert.equal(nightShift.dayWorkMinutes, 120);
  assert.equal(nightShift.nightWorkMinutes, 180);

  // 타 지원사 일정은 본인 예상 급여가 0원으로 처리됨
  const otherWorkerShift = calculateEntryBreakdown(
    { date: '2026-12-07', startTime: '09:00', endTime: '13:00', breakMinutes: 0, workerRole: 'other' },
    baseSettings,
  );
  assert.equal(otherWorkerShift.workMinutes, 240);
  assert.equal(otherWorkerShift.estimatedPay, 0);
});

test('2026년 대한민국 법정공휴일 및 대체공휴일 판별', () => {
  assert.equal(getStatutoryHolidayName('2026-02-17', baseSettings), '설날');
  assert.equal(getStatutoryHolidayName('2026-03-02', baseSettings), '대체공휴일(삼일절)');
  assert.equal(getStatutoryHolidayName('2026-06-03', baseSettings), '전국동시지방선거');
  assert.equal(getStatutoryHolidayName('2026-12-25', baseSettings), '성탄절');
  assert.equal(isHolidayDate('2026-12-25', baseSettings), true);
  assert.equal(isHolidayDate('2026-12-06', baseSettings), true);
  assert.equal(isHolidayDate('2026-12-05', baseSettings), false);
});

test('다중 기관(3개 기관) 분리 시 기관별 일 8h·주 40h 독립 계산 및 타 지원사 분리 검증', () => {
  const existing: PlanEntry[] = [
    // 일요일 시작 주간(2026-12-06~12-12): agency-1에서 월~금 매일 8h = 40h
    ...['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map((date, idx) => ({
      id: `a1-${idx}`,
      clientId: 'c1',
      date,
      startTime: '08:00',
      endTime: '16:00',
      breakMinutes: 0,
      category: 'physical' as const,
      activityDetails: '',
      tags: [],
      note: '',
      workerRole: 'self' as const,
      agencyId: 'agency-1',
    })),
    // 같은 날(12-07) 타 지원사가 18:00~21:00 근무 (본인 한도 영향 없음)
    {
      id: 'other-1',
      clientId: 'c1',
      date: '2026-12-07',
      startTime: '18:00',
      endTime: '21:00',
      breakMinutes: 0,
      category: 'physical',
      activityDetails: '',
      tags: [],
      note: '',
      workerRole: 'other',
      agencyId: 'agency-1',
      coworkerName: '최지원사',
    },
  ];

  // 일요일 시작 주간 범위 확인
  const sunRange = getWeekRange('2026-12-05', 0);
  assert.equal(sunRange.weekStart, '2026-11-29');
  assert.equal(sunRange.weekEnd, '2026-12-05');

  // 12-07에 agency-1로 추가하면 일 8h 및 주 40h 초과!
  const sameAgencyCheck = validatePlanEntry(
    {
      clientId: 'c1',
      date: '2026-12-07',
      startTime: '16:00',
      endTime: '18:00',
      breakMinutes: 0,
      workerRole: 'self',
      agencyId: 'agency-1',
    },
    existing,
    baseSettings,
  );
  assert.equal(sameAgencyCheck.exceedsAgencyDailyLimit, true);
  assert.equal(sameAgencyCheck.exceedsAgencyWeeklyLimit, true);

  // 같은 날(12-07) agency-2로 16:00~18:00 추가 시 agency-2 한도는 2/8h 이므로 통과 + 본인 시간 중복도 없음!
  const secondAgencyCheck = validatePlanEntry(
    {
      clientId: 'c1',
      date: '2026-12-07',
      startTime: '16:00',
      endTime: '18:00',
      breakMinutes: 0,
      workerRole: 'self',
      agencyId: 'agency-2',
    },
    existing,
    baseSettings,
  );
  assert.equal(secondAgencyCheck.exceedsAgencyDailyLimit, false);
  assert.equal(secondAgencyCheck.exceedsAgencyWeeklyLimit, false);
  assert.equal(secondAgencyCheck.selfOverlaps.length, 0);
  assert.equal(secondAgencyCheck.totalSelfDayMinutesAfter, 600); // 본인 총 10시간 (8h+2h)

  // 단, agency-2라도 10:00~12:00처럼 본인 기존 시간과 겹치면 selfOverlaps 감지
  const overlapAcrossAgencies = validatePlanEntry(
    {
      clientId: 'c2',
      date: '2026-12-07',
      startTime: '10:00',
      endTime: '12:00',
      breakMinutes: 0,
      workerRole: 'self',
      agencyId: 'agency-2',
    },
    existing,
    baseSettings,
  );
  assert.equal(overlapAcrossAgencies.selfOverlaps.length, 1);

  // 본인 18:00~20:00 등록 시 타 지원사(18:00~21:00)와의 겹침 경고(coworkerOverlaps) 감지
  const coworkerOverlapCheck = validatePlanEntry(
    {
      clientId: 'c1',
      date: '2026-12-07',
      startTime: '18:00',
      endTime: '20:00',
      breakMinutes: 0,
      workerRole: 'self',
      agencyId: 'agency-2',
    },
    existing,
    baseSettings,
  );
  assert.equal(coworkerOverlapCheck.selfOverlaps.length, 0);
  assert.equal(coworkerOverlapCheck.coworkerOverlaps.length, 1);
});

test('주간 루틴 자동 배정 시 기관별 한도 준수 및 타 지원사 루틴 반영', () => {
  const routines: WeeklyRoutine[] = [
    {
      id: 'r1',
      clientId: 'c1',
      title: '1기관 오전·오후',
      weekdays: [1, 2, 3, 4, 5, 6], // 월~토 6일 * 8h = 48h 시도
      startTime: '08:00',
      endTime: '16:00',
      breakMinutes: 0,
      category: 'physical',
      activityDetails: '일상생활 지원',
      tags: ['식사 도움'],
      skipHolidays: true,
      workerRole: 'self',
      agencyId: 'agency-1',
      active: true,
    },
    {
      id: 'r2',
      clientId: 'c1',
      title: '2기관 연장 근무',
      weekdays: [1, 3, 5],
      startTime: '16:00',
      endTime: '19:00',
      breakMinutes: 0,
      category: 'household',
      activityDetails: '저녁 준비',
      tags: ['식사 준비'],
      skipHolidays: true,
      workerRole: 'self',
      agencyId: 'agency-2',
      active: true,
    },
  ];

  const preview = generateRoutinePreview(routines, '2026-12', [], baseSettings, {
    limitMode: 'skip',
  });

  // 12-07(월)~12-12(토) 주간: 1기관은 월~금 5일(40h)만 배정되고 토(12-12)는 1기관 주 40h 초과로 제외
  const week2Agency1 = preview.proposedEntries.filter(
    (e) => e.agencyId === 'agency-1' && e.date >= '2026-12-06' && e.date <= '2026-12-12',
  );
  assert.equal(week2Agency1.length, 5);
  assert.equal(
    preview.skipped.some((s) => s.date === '2026-12-12' && s.reason.includes('40h')),
    true,
  );

  // 같은 주간 2기관 연장(월·수·금 3시간씩)은 1기관 40h와 별개이므로 정상 배정되어야 함
  const week2Agency2 = preview.proposedEntries.filter(
    (e) => e.agencyId === 'agency-2' && e.date >= '2026-12-06' && e.date <= '2026-12-12',
  );
  assert.equal(week2Agency2.length, 3);
});

test('일요일·공휴일 1.5배 환산 시간 및 달력 시각 표기 포맷 검증', () => {
  assert.equal(formatCompactTimeRange('09:00', '13:00'), '09~13');
  assert.equal(formatCompactTimeRange('09:30', '13:30'), '9:30~13:30');

  const sunEntry: PlanEntry = {
    id: 'sun-1',
    clientId: 'c1',
    date: '2026-12-06', // 일요일
    startTime: '09:00',
    endTime: '13:00',
    breakMinutes: 0,
    category: 'physical',
    activityDetails: '',
    tags: [],
    note: '',
    workerRole: 'self',
    agencyId: 'agency-1',
  };
  const sunB = calculateEntryBreakdown(sunEntry, baseSettings);
  assert.equal(sunB.isHoliday, true);
  assert.equal(sunB.workMinutes, 240);
  assert.equal(sunB.weightedWorkMinutes, 360); // 4h * 1.5 = 6h
  assert.equal(formatHoursWithHoliday(sunB.workMinutes, sunB.weightedWorkMinutes, sunB.isHoliday), '4h(6)');

  const monEntry: PlanEntry = {
    ...sunEntry,
    id: 'mon-1',
    date: '2026-12-07', // 평일 월요일
    startTime: '09:00',
    endTime: '13:00',
  };
  const monB = calculateEntryBreakdown(monEntry, baseSettings);
  assert.equal(monB.isHoliday, false);
  assert.equal(monB.weightedWorkMinutes, 240);
  assert.equal(formatHoursWithHoliday(monB.workMinutes, monB.weightedWorkMinutes, monB.isHoliday), '4h');

  const summary = summarizeEntries([sunEntry, monEntry], baseSettings);
  assert.equal(summary.totalWorkMinutes, 480); // 실근로 8h
  assert.equal(summary.totalWeightedWorkMinutes, 600); // 환산 6h + 4h = 10h
});

test('두 기관 시간 분할 배정 시 휴게·전환 시간 포함 모순 없는 연속 시간 검증', () => {
  // 09:00 ~ 19:00 (총 10시간 = 600분), A휴게 30분 + 전환휴식 30분 + B휴게 30분 = 90분 제외 → 총 실근로 510분(8.5h)
  // A기관 300분(5h) 지정 시: A 09:00~14:30 (실근로 5h), 전환 14:30~15:00, B 15:00~19:00 (실근로 3.5h)
  const res = splitTimeAcrossAgencies({
    startTime: '09:00',
    endTime: '19:00',
    firstAgencyId: 'agency-1',
    secondAgencyId: 'agency-2',
    firstWorkMinutes: 300,
    breakAMinutes: 30,
    gapMinutes: 30,
    breakBMinutes: 30,
  });

  assert.equal(res.valid, true);
  assert.equal(res.segments.length, 2);
  assert.equal(res.segments[0].startTime, '09:00');
  assert.equal(res.segments[0].endTime, '14:30');
  assert.equal(res.segments[0].workMinutes, 300);
  assert.equal(res.segments[1].startTime, '15:00');
  assert.equal(res.segments[1].endTime, '19:00');
  assert.equal(res.segments[1].workMinutes, 210);
  assert.equal(res.segments[0].requiredBreakMinutes, 30); // 5h -> 필수 30분
  assert.equal(res.segments[1].requiredBreakMinutes, 0); // 3.5h -> 0분
});

test('필수 휴게시간(4h↑ 30분 / 8h↑ 60분) 및 휴일 1.5배 최대 4시간 상한 검증', () => {
  assert.equal(calculateRequiredBreakMinutes(180), 0); // 3h
  assert.equal(calculateRequiredBreakMinutes(240), 30); // 4h
  assert.equal(calculateRequiredBreakMinutes(450), 30); // 7.5h
  assert.equal(calculateRequiredBreakMinutes(480), 60); // 8h

  // 일요일 6시간 근무: 앞 4h × 1.5 (=6h) + 나머지 2h × 1.0 (=2h) = 8h(480분)
  const sun6h: PlanEntry = {
    id: 'sun-6h',
    clientId: 'c1',
    date: '2026-12-06',
    startTime: '09:00',
    endTime: '15:30',
    breakMinutes: 30, // 실근로 6h
    category: 'physical',
    activityDetails: '',
    tags: [],
    note: '',
    workerRole: 'self',
    agencyId: 'agency-1',
  };
  const b6 = calculateEntryBreakdown(sun6h, baseSettings);
  assert.equal(b6.workMinutes, 360);
  assert.equal(b6.holidayBonusMinutes, 240); // 최대 4h 상한
  assert.equal(b6.weightedWorkMinutes, 480); // 6h(8)
  assert.equal(formatHoursWithHoliday(b6.workMinutes, b6.weightedWorkMinutes, b6.isHoliday), '6h(8)');

  // 일요일 8시간 근무: 앞 4h × 1.5 (=6h) + 나머지 4h × 1.0 (=4h) = 10h(600분)
  const sun8h: PlanEntry = {
    ...sun6h,
    id: 'sun-8h',
    startTime: '09:00',
    endTime: '18:00',
    breakMinutes: 60, // 실근로 8h
  };
  const b8 = calculateEntryBreakdown(sun8h, baseSettings);
  assert.equal(b8.workMinutes, 480);
  assert.equal(b8.requiredBreakMinutes, 60);
  assert.equal(b8.holidayBonusMinutes, 240);
  assert.equal(b8.weightedWorkMinutes, 600); // 8h(10)
  assert.equal(formatHoursWithHoliday(b8.workMinutes, b8.weightedWorkMinutes, b8.isHoliday), '8h(10)');

  // 같은 일요일에 3h + 3h (총 6h): 첫 일정 3h 전체 1.5배(=4.5h), 두번째 일정은 남은 1h만 1.5배(=3.5h) → 총 8h
  const sunA: PlanEntry = { ...sun6h, id: 's-a', startTime: '09:00', endTime: '12:00', breakMinutes: 0 };
  const sunB: PlanEntry = { ...sun6h, id: 's-b', startTime: '13:00', endTime: '16:00', breakMinutes: 0 };
  const map = buildEntryBreakdownMap([sunA, sunB], baseSettings);
  assert.equal(map['s-a'].weightedWorkMinutes, 270); // 3h -> 4.5h
  assert.equal(map['s-b'].weightedWorkMinutes, 210); // 3h -> 3.5h (1h만 가산)
  const multiSummary = summarizeEntries([sunA, sunB], baseSettings);
  assert.equal(multiSummary.totalWorkMinutes, 360);
  assert.equal(multiSummary.totalWeightedWorkMinutes, 480); // 총 8h

  // 두 기관 분할(일요일 A기관 4h + B기관 4h): 기관별 독립 4h 상한이므로 양쪽 모두 1.5배 적용 (6h + 6h = 12h)
  const sunAgency1: PlanEntry = { ...sun6h, id: 'sa1', agencyId: 'agency-1', startTime: '09:00', endTime: '13:30', breakMinutes: 30 };
  const sunAgency2: PlanEntry = { ...sun6h, id: 'sa2', agencyId: 'agency-2', startTime: '13:30', endTime: '18:00', breakMinutes: 30 };
  const splitMap = buildEntryBreakdownMap([sunAgency1, sunAgency2], baseSettings);
  assert.equal(splitMap['sa1'].weightedWorkMinutes, 360); // 4h -> 6h
  assert.equal(splitMap['sa2'].weightedWorkMinutes, 360); // 4h -> 6h
  const splitSummary = summarizeEntries([sunAgency1, sunAgency2], baseSettings);
  assert.equal(splitSummary.totalWorkMinutes, 480); // 실근로 8h
  assert.equal(splitSummary.totalWeightedWorkMinutes, 720); // 통합 환산 12h
});

test('하루 10시간 교차 분할(A1-B1-A2-B2) 무공백·무중복 배치 검증', () => {
  // 09:00~19:00 (10h), A기관 5h / B기관 5h, 교차 휴식 60분
  // A1: 09:00~13:00 (4h), B1: 13:00~14:00 (1h), A2: 14:00~15:00 (1h), B2: 15:00~19:00 (4h)
  const res = splitTimeInterleavedAcrossAgencies({
    startTime: '09:00',
    endTime: '19:00',
    firstAgencyId: 'agency-1',
    secondAgencyId: 'agency-2',
    firstWorkMinutes: 300,
    crossBreakMinutes: 60,
  });

  assert.equal(res.valid, true);
  assert.equal(res.segments.length, 4);
  assert.deepEqual(
    res.segments.map((s) => [s.agencyId, s.startTime, s.endTime, s.workMinutes]),
    [
      ['agency-1', '09:00', '13:00', 240],
      ['agency-2', '13:00', '14:00', 60],
      ['agency-1', '14:00', '15:00', 60],
      ['agency-2', '15:00', '19:00', 240],
    ],
  );
});

test('바우처 기반 최적 시간표 자동 생성 (타 지원사 제외 · 2개 기관 비율 배분)', () => {
  const client = {
    id: 'c1',
    name: '박민수',
    gradeOrMemo: '',
    voucherBasicHours: 100,
    voucherExtraHours: 0,
    carryOverHours: 0,
    color: '#0f766e',
    defaultNote: '',
    active: true,
  };
  // 타 지원사가 이미 20시간 사용 → 남는 시간 80시간을 A기관 50h / B기관 30h로 배분
  const result = generateOptimalMonthlyPlan(
    client,
    '2026-12',
    [],
    baseSettings,
    [
      { agencyId: 'agency-1', targetWeightedMinutes: 50 * 60 },
      { agencyId: 'agency-2', targetWeightedMinutes: 30 * 60 },
    ],
    {
      startTime: '09:00',
      dailyTotalHours: 10,
      weekdays: [1, 2, 3, 4, 5],
      skipHolidays: true,
      crossBreakMinutes: 60,
    },
  );

  assert.equal(result.proposedEntries.length > 0, true);
  assert.equal(result.usedDays > 0, true);
  // 배정된 총 시간이 목표(80h)에 근접하고 초과하지 않음
  assert.equal(result.totalWeightedMinutes <= 80 * 60 + 30, true);
  assert.equal(result.allocatedByAgency['agency-1'].weightedMinutes > 0, true);
  assert.equal(result.allocatedByAgency['agency-2'].weightedMinutes > 0, true);
});
