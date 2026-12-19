import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { getAppConfig } from '../config/appConfig.ts';
import type { FeatureKey, PlanTier } from '../config/plans.ts';
import { defaultAuthService, type UserProfile } from '../services/auth/authService.ts';
import {
  checkResourceLimit,
  hasFeature,
  type LimitCheckResult,
  type LimitResource,
} from '../services/billing/entitlements.ts';

interface AuthContextValue {
  user: UserProfile;
  paywallEnabled: boolean;
  authProvider: string;
  storageProvider: string;
  signInLocal: (email: string, displayName?: string) => void;
  signOut: () => void;
  setPlanTier: (tier: PlanTier) => void;
  canUse: (feature: FeatureKey) => boolean;
  checkLimit: (resource: LimitResource, currentCount: number) => LimitCheckResult;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const config = useMemo(() => getAppConfig(), []);
  const [user, setUser] = useState<UserProfile>(() => defaultAuthService.getCurrentUser());

  const value = useMemo<AuthContextValue>(() => {
    const entitlementCtx = {
      tier: user.planTier,
      paywallEnabled: config.enablePaywall,
    };

    return {
      user,
      paywallEnabled: config.enablePaywall,
      authProvider: config.authProvider,
      storageProvider: config.storageProvider,
      signInLocal: (email: string, displayName?: string) => {
        setUser(defaultAuthService.signInLocal(email, displayName));
      },
      signOut: () => {
        setUser(defaultAuthService.signOut());
      },
      setPlanTier: (tier: PlanTier) => {
        setUser(defaultAuthService.updatePlanTier(tier));
      },
      canUse: (feature: FeatureKey) => hasFeature(feature, entitlementCtx),
      checkLimit: (resource: LimitResource, currentCount: number) =>
        checkResourceLimit(resource, currentCount, entitlementCtx),
    };
  }, [user, config]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth는 AuthProvider 내부에서 사용해야 합니다.');
  }
  return ctx;
}
