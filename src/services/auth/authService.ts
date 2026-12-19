import type { PlanTier } from '../../config/plans.ts';

export type SubscriptionStatus = 'none' | 'trialing' | 'active' | 'canceled' | 'past_due';

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  planTier: PlanTier;
  subscriptionStatus: SubscriptionStatus;
  provider: 'guest' | 'local' | 'supabase' | 'firebase';
  createdAt: string;
  agreedPrivacyAt?: string;
}

export interface AuthService {
  getCurrentUser(): UserProfile;
  signInLocal(email: string, displayName?: string): UserProfile;
  signOut(): UserProfile;
  updatePlanTier(tier: PlanTier): UserProfile;
}

const AUTH_STORAGE_KEY = 'activity-support-planner:auth:v1';

export function createGuestUser(): UserProfile {
  return {
    id: 'guest',
    email: '',
    displayName: '게스트 (로컬)',
    planTier: 'free',
    subscriptionStatus: 'none',
    provider: 'guest',
    createdAt: new Date().toISOString(),
  };
}

function makeLocalUserId(email: string): string {
  const normalized = email.trim().toLowerCase();
  const slug = normalized.replace(/[^a-z0-9]/g, '_').slice(0, 32);
  return `local_${slug || 'user'}`;
}

export class LocalAuthService implements AuthService {
  getCurrentUser(): UserProfile {
    try {
      const raw = localStorage.getItem(AUTH_STORAGE_KEY);
      if (!raw) return createGuestUser();
      const parsed = JSON.parse(raw) as Partial<UserProfile>;
      if (!parsed.id) return createGuestUser();
      return {
        ...createGuestUser(),
        ...parsed,
      };
    } catch {
      return createGuestUser();
    }
  }

  private persist(user: UserProfile): UserProfile {
    try {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
    } catch {
      // ignore storage errors
    }
    return user;
  }

  signInLocal(email: string, displayName?: string): UserProfile {
    const cleanEmail = email.trim().toLowerCase();
    const user: UserProfile = {
      id: makeLocalUserId(cleanEmail),
      email: cleanEmail,
      displayName: displayName?.trim() || cleanEmail.split('@')[0] || '사용자',
      planTier: 'free',
      subscriptionStatus: 'trialing',
      provider: 'local',
      createdAt: new Date().toISOString(),
      agreedPrivacyAt: new Date().toISOString(),
    };
    return this.persist(user);
  }

  signOut(): UserProfile {
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    return createGuestUser();
  }

  updatePlanTier(tier: PlanTier): UserProfile {
    const current = this.getCurrentUser();
    const updated: UserProfile = {
      ...current,
      planTier: tier,
      subscriptionStatus: tier === 'free' ? 'none' : 'active',
    };
    return this.persist(updated);
  }
}

export const defaultAuthService: AuthService = new LocalAuthService();
