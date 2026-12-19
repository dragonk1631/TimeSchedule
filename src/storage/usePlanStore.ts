import { useEffect, useState } from 'react';
import type {
  Agency,
  AppDataState,
  AppSettings,
  Client,
  Coworker,
  PlanEntry,
  WeeklyRoutine,
} from '../types/plan.ts';
import { AGENCY_COLORS, CLIENT_COLORS } from '../types/plan.ts';

const STORAGE_KEY = 'activity-support-planner:v1';
const WEEK_SUN_MIGRATION_KEY = 'activity-support-planner:migrated-sun-v1';
const OPTIN_MIGRATION_KEY = 'activity-support-planner:optin-v2';

export function createPrimaryAgency(primaryName = ''): Agency[] {
  return [
    {
      id: 'agency-1',
      name: primaryName || '주 소속기관',
      shortName: primaryName ? primaryName.slice(0, 4) : '주기관',
      dailyLimitHours: 8,
      weeklyLimitHours: 40,
      color: AGENCY_COLORS[0],
    },
  ];
}

export const DEFAULT_SETTINGS: AppSettings = {
  workerName: '',
  agencyName: '',
  agencies: createPrimaryAgency(),
  coworkers: [],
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

export function createInitialEmptyState(): AppDataState {
  return {
    clients: [],
    entries: [],
    routines: [],
    settings: DEFAULT_SETTINGS,
  };
}

export function createSampleState(yearMonth: string, includeMultiAgency = false): AppDataState {
  const clientAId = 'sample-client-1';
  const clientBId = 'sample-client-2';

  const agencies: Agency[] = includeMultiAgency
    ? [
        {
          id: 'agency-1',
          name: '행복활동지원센터',
          shortName: '행복',
          dailyLimitHours: 8,
          weeklyLimitHours: 40,
          color: AGENCY_COLORS[0],
        },
        {
          id: 'agency-2',
          name: '희망돌봄센터',
          shortName: '희망',
          dailyLimitHours: 8,
          weeklyLimitHours: 40,
          color: AGENCY_COLORS[1],
        },
      ]
    : [
        {
          id: 'agency-1',
          name: '행복활동지원센터',
          shortName: '행복',
          dailyLimitHours: 8,
          weeklyLimitHours: 40,
          color: AGENCY_COLORS[0],
        },
      ];

  const coworkers: Coworker[] = includeMultiAgency
    ? [{ id: 'coworker-1', name: '최지원사', memo: '저녁·주말 교대' }]
    : [];

  const clients: Client[] = [
    {
      id: clientAId,
      name: '박민수',
      gradeOrMemo: includeMultiAgency
        ? '최중증 · 월 200시간 (타지원사 교대)'
        : '지체장애 · 월 140시간',
      voucherBasicHours: 140,
      voucherExtraHours: includeMultiAgency ? 60 : 0,
      carryOverHours: 0,
      color: CLIENT_COLORS[0],
      defaultNote: '오전 식사 도움 및 병원 동행',
      defaultAgencyId: 'agency-1',
      active: true,
    },
    {
      id: clientBId,
      name: '이영희',
      gradeOrMemo: '시각장애 · 월 80시간',
      voucherBasicHours: 80,
      voucherExtraHours: 0,
      carryOverHours: 0,
      color: CLIENT_COLORS[1],
      defaultNote: '화·목 오후 가사 및 장보기',
      defaultAgencyId: 'agency-1',
      active: true,
    },
  ];

  const routines: WeeklyRoutine[] = [
    {
      id: 'sample-routine-1',
      clientId: clientAId,
      title: '박민수님 오전 일상지원',
      weekdays: [1, 2, 3, 4, 5],
      startTime: '09:00',
      endTime: '13:00',
      breakMinutes: 0,
      category: 'physical',
      activityDetails: '아침·점심 식사 도움 및 실내 이동 보조',
      tags: ['식사 도움', '세면·목욕 보조'],
      skipHolidays: true,
      workerRole: 'self',
      agencyId: 'agency-1',
      active: true,
    },
  ];

  if (includeMultiAgency) {
    routines.push(
      {
        id: 'sample-routine-2',
        clientId: clientAId,
        title: '박민수님 연장 (희망센터)',
        weekdays: [1, 3, 5],
        startTime: '14:00',
        endTime: '18:00',
        breakMinutes: 0,
        category: 'household',
        activityDetails: '저녁 식사 준비 및 실내 정리',
        tags: ['식사 준비', '청소·정리정돈'],
        skipHolidays: true,
        workerRole: 'self',
        agencyId: 'agency-2',
        active: true,
      },
      {
        id: 'sample-routine-3',
        clientId: clientAId,
        title: '박민수님 주말 (최지원사)',
        weekdays: [0, 6],
        startTime: '10:00',
        endTime: '16:00',
        breakMinutes: 0,
        category: 'social',
        activityDetails: '주말 산책 및 여가 지원',
        tags: ['산책·외출 동행'],
        skipHolidays: false,
        workerRole: 'other',
        agencyId: 'agency-1',
        coworkerId: 'coworker-1',
        coworkerName: '최지원사',
        active: true,
      },
    );
  }

  const entries: PlanEntry[] = [
    {
      id: 'sample-entry-1',
      clientId: clientAId,
      date: `${yearMonth}-07`,
      startTime: '09:00',
      endTime: '13:00',
      breakMinutes: 0,
      category: 'physical',
      activityDetails: '식사 도움 및 병원 동행',
      tags: ['식사 도움', '병원 동행'],
      note: '',
      workerRole: 'self',
      agencyId: 'agency-1',
    },
    {
      id: 'sample-entry-2',
      clientId: clientBId,
      date: `${yearMonth}-08`,
      startTime: '14:00',
      endTime: '18:00',
      breakMinutes: 0,
      category: 'social',
      activityDetails: '마트 장보기 동행 및 청소',
      tags: ['생필품 구매', '청소·정리정돈'],
      note: '',
      workerRole: 'self',
      agencyId: 'agency-1',
    },
  ];

  if (includeMultiAgency) {
    entries.push(
      {
        id: 'sample-entry-3',
        clientId: clientAId,
        date: `${yearMonth}-07`,
        startTime: '14:00',
        endTime: '18:00',
        breakMinutes: 0,
        category: 'household',
        activityDetails: '저녁 식사 준비 및 세탁',
        tags: ['식사 준비', '세탁'],
        note: '타기관 연장',
        workerRole: 'self',
        agencyId: 'agency-2',
      },
      {
        id: 'sample-entry-4',
        clientId: clientAId,
        date: `${yearMonth}-07`,
        startTime: '18:00',
        endTime: '21:00',
        breakMinutes: 0,
        category: 'physical',
        activityDetails: '취침 준비 및 안전확인',
        tags: ['복약 지원'],
        note: '',
        workerRole: 'other',
        agencyId: 'agency-1',
        coworkerId: 'coworker-1',
        coworkerName: '최지원사',
      },
    );
  }

  return {
    clients,
    entries,
    routines,
    settings: {
      ...DEFAULT_SETTINGS,
      workerName: '김지원',
      agencyName: '행복활동지원센터',
      agencies,
      coworkers,
    },
  };
}

function normalizeState(rawState: Partial<AppDataState>): AppDataState {
  const rawSettings: Partial<AppSettings> = rawState.settings ?? {};
  let agencies =
    Array.isArray(rawSettings.agencies) && rawSettings.agencies.length > 0
      ? rawSettings.agencies
      : createPrimaryAgency(rawSettings.agencyName ?? '');

  const rawEntries = Array.isArray(rawState.entries) ? rawState.entries : [];
  const rawRoutines = Array.isArray(rawState.routines) ? rawState.routines : [];

  // 기존 기본 생성된 미사용 '2기관 (보조)', '3기관 (보조)' 정리 (실제로 등록해 사용하는 경우만 유지)
  if (typeof localStorage !== 'undefined' && !localStorage.getItem(OPTIN_MIGRATION_KEY)) {
    const usedAgencyIds = new Set<string>();
    for (const e of rawEntries) {
      if (e.workerRole !== 'other' && e.agencyId) usedAgencyIds.add(e.agencyId);
    }
    for (const r of rawRoutines) {
      if (r.workerRole !== 'other' && r.agencyId) usedAgencyIds.add(r.agencyId);
    }
    agencies = agencies.filter((ag, index) => {
      if (index === 0) return true;
      const isDefaultPlaceholder =
        (ag.id === 'agency-2' && ag.name === '2기관 (보조)') ||
        (ag.id === 'agency-3' && ag.name === '3기관 (보조)');
      return !isDefaultPlaceholder || usedAgencyIds.has(ag.id);
    });
    localStorage.setItem(OPTIN_MIGRATION_KEY, '1');
  }

  const fallbackAgencyId = agencies[0]?.id ?? 'agency-1';

  // 기존 타지원사 텍스트 기반 일정을 정식 Coworker 목록으로 자동 동기화
  const coworkers: Coworker[] = Array.isArray(rawSettings.coworkers)
    ? [...rawSettings.coworkers]
    : [];
  const ensureCoworker = (coworkerId?: string, coworkerName?: string): string | undefined => {
    if (coworkerId && coworkers.some((c) => c.id === coworkerId)) return coworkerId;
    const cleanName = coworkerName?.trim();
    if (!cleanName) return coworkerId;
    const existing = coworkers.find((c) => c.name === cleanName);
    if (existing) return existing.id;
    const newId = `coworker-${coworkers.length + 1}-${Date.now().toString(36).slice(-4)}`;
    coworkers.push({ id: newId, name: cleanName });
    return newId;
  };

  const entries: PlanEntry[] = rawEntries.map((e) => {
    const role = e.workerRole ?? 'self';
    return {
      ...e,
      workerRole: role,
      agencyId: e.agencyId ?? fallbackAgencyId,
      coworkerId: role === 'other' ? ensureCoworker(e.coworkerId, e.coworkerName) : undefined,
    };
  });

  const routines: WeeklyRoutine[] = rawRoutines.map((r) => {
    const role = r.workerRole ?? 'self';
    return {
      ...r,
      workerRole: role,
      agencyId: r.agencyId ?? fallbackAgencyId,
      coworkerId: role === 'other' ? ensureCoworker(r.coworkerId, r.coworkerName) : undefined,
    };
  });

  const settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...rawSettings,
    agencies,
    coworkers,
    agencyName: agencies[0]?.name ?? rawSettings.agencyName ?? '',
  };

  if (typeof localStorage !== 'undefined' && !localStorage.getItem(WEEK_SUN_MIGRATION_KEY)) {
    settings.weekStartsOn = 0;
    localStorage.setItem(WEEK_SUN_MIGRATION_KEY, '1');
  }

  return {
    clients: Array.isArray(rawState.clients) ? rawState.clients : [],
    entries,
    routines,
    settings,
  };
}

function loadSavedState(): AppDataState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialEmptyState();
    const parsed = JSON.parse(raw) as Partial<AppDataState>;
    return normalizeState(parsed);
  } catch {
    return createInitialEmptyState();
  }
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function usePlanStore() {
  const [state, setState] = useState<AppDataState>(loadSavedState);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // localStorage quota exceeded or unavailable
    }
  }, [state]);

  const upsertClient = (client: Client) => {
    setState((prev) => {
      const exists = prev.clients.some((c) => c.id === client.id);
      return {
        ...prev,
        clients: exists
          ? prev.clients.map((c) => (c.id === client.id ? client : c))
          : [...prev.clients, client],
      };
    });
  };

  const deleteClient = (clientId: string) => {
    setState((prev) => ({
      ...prev,
      clients: prev.clients.filter((c) => c.id !== clientId),
      entries: prev.entries.filter((e) => e.clientId !== clientId),
      routines: prev.routines.filter((r) => r.clientId !== clientId),
    }));
  };

  const upsertEntry = (entry: PlanEntry) => {
    setState((prev) => {
      const exists = prev.entries.some((e) => e.id === entry.id);
      return {
        ...prev,
        entries: exists
          ? prev.entries.map((e) => (e.id === entry.id ? entry : e))
          : [...prev.entries, entry],
      };
    });
  };

  const addManyEntries = (newEntries: PlanEntry[]) => {
    if (newEntries.length === 0) return;
    setState((prev) => ({
      ...prev,
      entries: [...prev.entries, ...newEntries],
    }));
  };

  const deleteEntry = (entryId: string) => {
    setState((prev) => ({
      ...prev,
      entries: prev.entries.filter((e) => e.id !== entryId),
    }));
  };

  const deleteRoutineGeneratedInMonth = (yearMonth: string, clientId?: string) => {
    setState((prev) => ({
      ...prev,
      entries: prev.entries.filter((e) => {
        const matchesMonth = e.date.startsWith(yearMonth);
        const matchesClient = !clientId || e.clientId === clientId;
        const isFromRoutine = Boolean(e.fromRoutineId);
        return !(matchesMonth && matchesClient && isFromRoutine);
      }),
    }));
  };

  const upsertRoutine = (routine: WeeklyRoutine) => {
    setState((prev) => {
      const exists = prev.routines.some((r) => r.id === routine.id);
      return {
        ...prev,
        routines: exists
          ? prev.routines.map((r) => (r.id === routine.id ? routine : r))
          : [...prev.routines, routine],
      };
    });
  };

  const deleteRoutine = (routineId: string) => {
    setState((prev) => ({
      ...prev,
      routines: prev.routines.filter((r) => r.id !== routineId),
    }));
  };

  const updateSettings = (patch: Partial<AppSettings>) => {
    setState((prev) => {
      const nextSettings = {
        ...prev.settings,
        ...patch,
      };
      if (patch.agencies && patch.agencies.length > 0) {
        nextSettings.agencyName = patch.agencies[0].name;
      }
      return {
        ...prev,
        settings: nextSettings,
      };
    });
  };

  const replaceAllState = (next: AppDataState) => {
    setState(normalizeState(next));
  };

  return {
    state,
    upsertClient,
    deleteClient,
    upsertEntry,
    addManyEntries,
    deleteEntry,
    deleteRoutineGeneratedInMonth,
    upsertRoutine,
    deleteRoutine,
    updateSettings,
    replaceAllState,
  };
}
