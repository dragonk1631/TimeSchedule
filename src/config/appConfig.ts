export type AuthProviderMode = 'local' | 'supabase' | 'firebase' | 'custom';
export type StorageProviderMode = 'local' | 'supabase' | 'firebase' | 'custom';

declare const __APP_BRANCH__: string | undefined;

export interface AppRuntimeConfig {
  appName: string;
  appEnv: string;
  branch: string;
  /** true이면 운영(main)이 아닌 개발(develop/preview) 또는 로컬 개발 빌드 */
  isDevBuild: boolean;
  /** true로 전환하면 무료/프로 플랜 기능 및 수량 제한이 실제 적용됩니다. 기본값: false (개발/체험 기간 전체 무료) */
  enablePaywall: boolean;
  /** 인증 백엔드 어댑터 종류 */
  authProvider: AuthProviderMode;
  /** 데이터 저장소 어댑터 종류 */
  storageProvider: StorageProviderMode;
  /** 향후 약관/개인정보처리방침 외부 링크 */
  termsUrl: string;
  privacyUrl: string;
  supportEmail: string;
}

function readEnv(key: string): string | undefined {
  try {
    const meta = import.meta as unknown as { env?: Record<string, string | undefined> };
    return meta.env?.[key];
  } catch {
    return undefined;
  }
}

function readBuildBranch(): string {
  try {
    if (typeof __APP_BRANCH__ === 'string' && __APP_BRANCH__.length > 0) {
      return __APP_BRANCH__;
    }
  } catch {
    // ignore in non-vite runtimes
  }
  return readEnv('VITE_APP_BRANCH') ?? 'unknown';
}

export function getAppConfig(): AppRuntimeConfig {
  const paywallRaw = readEnv('VITE_ENABLE_PAYWALL');
  const authRaw = readEnv('VITE_AUTH_PROVIDER') as AuthProviderMode | undefined;
  const storageRaw = readEnv('VITE_STORAGE_PROVIDER') as StorageProviderMode | undefined;
  const appEnv = readEnv('MODE') ?? 'development';
  const branch = readBuildBranch();
  const isDevBuild =
    appEnv !== 'production' ||
    (branch !== 'main' && branch !== 'master' && branch !== 'unknown');

  return {
    appName: '활동지원 플랜',
    appEnv,
    branch,
    isDevBuild,
    enablePaywall: paywallRaw === 'true',
    authProvider: authRaw ?? 'local',
    storageProvider: storageRaw ?? 'local',
    termsUrl: readEnv('VITE_TERMS_URL') ?? '',
    privacyUrl: readEnv('VITE_PRIVACY_URL') ?? '',
    supportEmail: readEnv('VITE_SUPPORT_EMAIL') ?? '',
  };
}
