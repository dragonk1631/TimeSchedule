import {
  PLAN_DEFINITIONS,
  type FeatureKey,
  type PlanLimits,
  type PlanTier,
} from '../../config/plans.ts';

export type LimitResource = keyof PlanLimits;

export interface EntitlementContext {
  tier: PlanTier;
  paywallEnabled: boolean;
}

export interface LimitCheckResult {
  allowed: boolean;
  currentCount: number;
  maxAllowed: number | null;
  requiredTier: PlanTier | null;
  reason: string | null;
}

const RESOURCE_LABELS: Record<LimitResource, string> = {
  maxClients: '담당 이용자',
  maxAgencies: '소속 기관',
  maxCoworkers: '타 활동지원사',
};

export function hasFeature(feature: FeatureKey, ctx: EntitlementContext): boolean {
  if (!ctx.paywallEnabled) {
    return true;
  }
  const plan = PLAN_DEFINITIONS[ctx.tier] ?? PLAN_DEFINITIONS.free;
  return plan.features.includes(feature);
}

export function getResourceLimit(resource: LimitResource, ctx: EntitlementContext): number | null {
  if (!ctx.paywallEnabled) {
    return null;
  }
  const plan = PLAN_DEFINITIONS[ctx.tier] ?? PLAN_DEFINITIONS.free;
  return plan.limits[resource];
}

export function checkResourceLimit(
  resource: LimitResource,
  currentCount: number,
  ctx: EntitlementContext,
): LimitCheckResult {
  const maxAllowed = getResourceLimit(resource, ctx);
  if (maxAllowed === null || currentCount < maxAllowed) {
    return {
      allowed: true,
      currentCount,
      maxAllowed,
      requiredTier: null,
      reason: null,
    };
  }

  return {
    allowed: false,
    currentCount,
    maxAllowed,
    requiredTier: 'pro',
    reason: `${PLAN_DEFINITIONS[ctx.tier].name} 플랜에서는 ${RESOURCE_LABELS[resource]}을(를) 최대 ${maxAllowed}개까지 등록할 수 있습니다. 프로 플랜으로 업그레이드하면 무제한 등록할 수 있습니다.`,
  };
}
