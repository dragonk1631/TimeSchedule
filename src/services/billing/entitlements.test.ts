import assert from 'node:assert/strict';
import test from 'node:test';
import { checkResourceLimit, hasFeature } from './entitlements.ts';

test('페이월 비활성(기본 체험 모드) 시 모든 기능·수량 제한 해제', () => {
  const ctx = { tier: 'free' as const, paywallEnabled: false };
  assert.equal(hasFeature('export_csv_excel', ctx), true);
  assert.equal(hasFeature('multi_agency', ctx), true);
  assert.equal(checkResourceLimit('maxClients', 10, ctx).allowed, true);
  assert.equal(checkResourceLimit('maxAgencies', 3, ctx).allowed, true);
});

test('페이월 활성 시 Free / Pro 플랜 권한 및 한도 정상 동작', () => {
  const freeCtx = { tier: 'free' as const, paywallEnabled: true };
  assert.equal(hasFeature('export_print_pdf', freeCtx), true);
  assert.equal(hasFeature('export_csv_excel', freeCtx), false);
  assert.equal(hasFeature('multi_agency', freeCtx), false);

  const clientCheckUnder = checkResourceLimit('maxClients', 1, freeCtx);
  assert.equal(clientCheckUnder.allowed, true);
  const clientCheckFull = checkResourceLimit('maxClients', 2, freeCtx);
  assert.equal(clientCheckFull.allowed, false);
  assert.equal(clientCheckFull.requiredTier, 'pro');

  const proCtx = { tier: 'pro' as const, paywallEnabled: true };
  assert.equal(hasFeature('export_csv_excel', proCtx), true);
  assert.equal(hasFeature('multi_agency', proCtx), true);
  assert.equal(hasFeature('cloud_sync', proCtx), true);
  assert.equal(checkResourceLimit('maxClients', 50, proCtx).allowed, true);
  assert.equal(checkResourceLimit('maxAgencies', 5, proCtx).allowed, true);
});
