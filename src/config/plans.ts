export type PlanTier = 'free' | 'pro' | 'agency';

export type FeatureKey =
  | 'calendar_basic'
  | 'routine_autofill'
  | 'export_print_pdf'
  | 'export_kakao_text'
  | 'multi_agency'
  | 'coworker_sharing'
  | 'export_csv_excel'
  | 'export_png_image'
  | 'cloud_sync'
  | 'custom_agency_template';

export interface PlanLimits {
  maxClients: number | null; // null = 무제한
  maxAgencies: number | null;
  maxCoworkers: number | null;
}

export interface PlanDefinition {
  tier: PlanTier;
  name: string;
  badge: string;
  monthlyPriceLabel: string;
  description: string;
  limits: PlanLimits;
  features: FeatureKey[];
  highlights: string[];
}

export const PLAN_DEFINITIONS: Record<PlanTier, PlanDefinition> = {
  free: {
    tier: 'free',
    name: '무료 (Free)',
    badge: '기본',
    monthlyPriceLabel: '0원',
    description: '개인 활동지원사 기본 월별 계획 작성',
    limits: {
      maxClients: 2,
      maxAgencies: 1,
      maxCoworkers: 1,
    },
    features: [
      'calendar_basic',
      'routine_autofill',
      'export_print_pdf',
      'export_kakao_text',
    ],
    highlights: [
      '담당 이용자 최대 2명',
      '주 소속기관 1곳 (일 8h·주 40h 체크)',
      '달력·루틴 자동 채우기',
      '표준 제공계획서 인쇄/PDF·카톡 복사',
    ],
  },
  pro: {
    tier: 'pro',
    name: '프로 (Pro)',
    badge: '추천',
    monthlyPriceLabel: '출시 시 확정',
    description: '다중 기관 병행·다수 이용자 전문 활동지원사',
    limits: {
      maxClients: null,
      maxAgencies: null,
      maxCoworkers: null,
    },
    features: [
      'calendar_basic',
      'routine_autofill',
      'export_print_pdf',
      'export_kakao_text',
      'multi_agency',
      'coworker_sharing',
      'export_csv_excel',
      'export_png_image',
      'cloud_sync',
    ],
    highlights: [
      '이용자·타기관·타지원사 무제한',
      '기관별 분리 달력·한도 계산',
      '엑셀(CSV)·고화질 이미지(PNG) 저장',
      '클라우드 백업·기기 간 동기화 (예정)',
    ],
  },
  agency: {
    tier: 'agency',
    name: '기관·팀 (Agency)',
    badge: '예정',
    monthlyPriceLabel: '별도 협의',
    description: '제공기관 및 다수 지원사 통합 관리',
    limits: {
      maxClients: null,
      maxAgencies: null,
      maxCoworkers: null,
    },
    features: [
      'calendar_basic',
      'routine_autofill',
      'export_print_pdf',
      'export_kakao_text',
      'multi_agency',
      'coworker_sharing',
      'export_csv_excel',
      'export_png_image',
      'cloud_sync',
      'custom_agency_template',
    ],
    highlights: [
      'Pro 기능 전체 포함',
      '기관 전용 제공계획서 양식 맞춤',
      '관리자용 다수 지원사 일정 통합',
      '전용 데이터 백업 및 지원',
    ],
  },
};

export const PLAN_ORDER: PlanTier[] = ['free', 'pro', 'agency'];
