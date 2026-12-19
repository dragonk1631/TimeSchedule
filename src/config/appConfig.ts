export type AuthProviderMode = 'local' | 'supabase' | 'firebase' | 'custom';
export type StorageProviderMode = 'local' | 'supabase' | 'firebase' | 'custom';

export interface AppRuntimeConfig {
  appName: string;
  appEnv: string;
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

export function getAppConfig(): AppRuntimeConfig {
  const paywallRaw = readEnv('VITE_ENABLE_PAYWALL');
  const authRaw = readEnv('VITE_AUTH_PROVIDER') as AuthProviderMode | undefined;
  const storageRaw = readEnv('VITE_STORAGE_PROVIDER') as StorageProviderMode | undefined;

  return {
    appName: '활동지원 플랜',
    appEnv: readEnv('MODE') ?? 'development',
    enablePaywall: paywallRaw === 'true',
    authProvider: authRaw ?? 'local',
    storageProvider: storageRaw ?? 'local',
    termsUrl: readEnv('VITE_TERMS_URL') ?? '',
    privacyUrl: readEnv('VITE_PRIVACY_URL') ?? '',
    supportEmail: readEnv('VITE_SUPPORT_EMAIL') ?? '',
  };
}
