import type { AppDataState } from '../../types/plan.ts';

/**
 * 저장소 추상화 인터페이스
 * - 현재: LocalPlanRepository (브라우저 localStorage, 사용자 ID별 네임스페이스 분리)
 * - 향후: Supabase / Firebase / REST API 기반 RemotePlanRepository로 교체 가능
 */
export interface PlanRepository {
  load(userId: string): AppDataState | null;
  save(userId: string, state: AppDataState): void;
  clear(userId: string): void;
  getStorageKey(userId: string): string;
}

export const LEGACY_STORAGE_KEY = 'activity-support-planner:v1';
const USER_STORAGE_PREFIX = 'activity-support-planner:data:v2:';

export class LocalPlanRepository implements PlanRepository {
  getStorageKey(userId: string): string {
    const safeUserId = userId?.trim() || 'guest';
    if (safeUserId === 'guest') {
      // 기존 데이터와 100% 호환되도록 guest는 기존 키를 우선 사용
      return LEGACY_STORAGE_KEY;
    }
    return `${USER_STORAGE_PREFIX}${safeUserId}`;
  }

  load(userId: string): AppDataState | null {
    try {
      const key = this.getStorageKey(userId);
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw) as AppDataState;
    } catch {
      return null;
    }
  }

  save(userId: string, state: AppDataState): void {
    try {
      const key = this.getStorageKey(userId);
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      // localStorage quota exceeded or unavailable
    }
  }

  clear(userId: string): void {
    try {
      localStorage.removeItem(this.getStorageKey(userId));
    } catch {
      // ignore
    }
  }
}

export const defaultPlanRepository: PlanRepository = new LocalPlanRepository();
