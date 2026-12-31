export type ActivityCategory = 'physical' | 'household' | 'social' | 'other';

export type WorkerRole = 'self' | 'other';

export const ACTIVITY_CATEGORY_LABELS: Record<ActivityCategory, string> = {
  physical: '신체활동지원',
  household: '가사활동지원',
  social: '사회활동지원',
  other: '기타지원',
};

export const ACTIVITY_CATEGORY_SHORT: Record<ActivityCategory, string> = {
  physical: '신체',
  household: '가사',
  social: '사회',
  other: '기타',
};

export const ACTIVITY_PRESET_TAGS: Record<ActivityCategory, string[]> = {
  physical: ['식사 도움', '세면·목욕 보조', '체위변경·이동', '화장실 이용 보조', '복약 지원'],
  household: ['식사 준비', '청소·정리정돈', '세탁', '생필품 구매', '설거지'],
  social: ['병원 동행', '관공서·은행 동행', '산책·외출 동행', '등하교·출퇴근 지원', '여가활동 지원'],
  other: ['의사소통 보조', '정서지원·말벗', '안전확인', '기타 지원'],
};

export const CLIENT_COLORS = [
  '#0f766e',
  '#2563eb',
  '#d97706',
  '#7c3aed',
  '#db2777',
  '#059669',
];

export const AGENCY_COLORS = [
  '#0f766e',
  '#2563eb',
  '#9333ea',
  '#d97706',
];

export interface Agency {
  id: string;
  name: string;
  shortName: string;
  dailyLimitHours: number;
  weeklyLimitHours: number;
  color: string;
}

export interface Coworker {
  id: string;
  name: string;
  memo?: string;
}

export interface Client {
  id: string;
  name: string;
  gradeOrMemo: string;
  voucherBasicHours: number;
  voucherExtraHours: number;
  carryOverHours: number;
  color: string;
  defaultNote: string;
  defaultAgencyId?: string;
  active: boolean;
}

export interface PlanEntry {
  id: string;
  clientId: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  breakMinutes: number;
  category: ActivityCategory;
  activityDetails: string;
  tags: string[];
  note: string;
  workerRole: WorkerRole; // 'self': 본인 근무, 'other': 다른 활동지원사 근무
  agencyId: string; // 본인 근무 시 소속 기관 ID
  coworkerId?: string; // 등록된 타 활동지원사 ID
  coworkerName?: string; // 레거시 호환용 타 활동지원사 성명
  fromRoutineId?: string;
}

export interface WeeklyRoutine {
  id: string;
  clientId: string;
  title: string;
  weekdays: number[]; // 0 (일) .. 6 (토)
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  breakMinutes: number;
  category: ActivityCategory;
  activityDetails: string;
  tags: string[];
  skipHolidays: boolean;
  workerRole: WorkerRole;
  agencyId: string;
  coworkerId?: string;
  coworkerName?: string;
  active: boolean;
}

export type AutoBreakRule = 'none' | 'legal';

export interface AppSettings {
  workerName: string;
  agencyName: string; // 주기관명 호환
  agencies: Agency[];
  coworkers: Coworker[];
  baseHourlyWage: number;
  nightMultiplier: number;
  holidayMultiplier: number;
  holidayBonusCapHours?: number; // 일·공휴일 1.5배 최대 적용 시간 상한 (기본 4시간)
  saturdayIsHoliday: boolean;
  dailyLimitHours: number;
  weeklyLimitHours: number;
  weekStartsOn: 0 | 1; // 0 = 일요일 시작, 1 = 월요일 시작
  autoBreakRule: AutoBreakRule;
  customHolidays: Record<string, string>;
  excludedHolidays: string[];
}

export interface AppDataState {
  clients: Client[];
  entries: PlanEntry[];
  routines: WeeklyRoutine[];
  settings: AppSettings;
}

export interface EntryBreakdown {
  spanMinutes: number;
  breakMinutes: number;
  requiredBreakMinutes: number;
  workMinutes: number;
  weightedWorkMinutes: number; // 일요일·공휴일 가산(1.5배, 일 최대 4시간 상한) 적용 시간(분)
  holidayBonusMinutes: number; // 실제 1.5배 가산이 적용된 시간(분)
  dayWorkMinutes: number;
  nightWorkMinutes: number;
  isHoliday: boolean;
  holidayName: string | null;
  holidayWorkMinutes: number;
  regularDayMinutes: number;
  regularNightMinutes: number;
  holidayDayMinutes: number;
  holidayNightMinutes: number;
  estimatedPay: number;
}

export interface EntryValidationResult {
  validTime: boolean;
  selfOverlaps: PlanEntry[];
  coworkerOverlaps: PlanEntry[];
  agencyDayMinutesBefore: number;
  agencyDayMinutesAfter: number;
  agencyDailyLimitMinutes: number;
  exceedsAgencyDailyLimit: boolean;
  dailyRemainingBefore: number;
  weekStart: string;
  weekEnd: string;
  agencyWeekMinutesBefore: number;
  agencyWeekMinutesAfter: number;
  agencyWeeklyLimitMinutes: number;
  exceedsAgencyWeeklyLimit: boolean;
  weeklyRemainingBefore: number;
  totalSelfDayMinutesAfter: number;
  totalSelfWeekMinutesAfter: number;
}
