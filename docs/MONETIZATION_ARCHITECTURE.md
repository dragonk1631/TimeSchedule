# 수익화·회원가입 전환 아키텍처 가이드

이 앱은 **무료 테스트 기간에는 서버 비용 0원(GitHub Pages + 브라우저 저장)**으로 운영하면서도, 추후 **회원가입·유료 구독·기관별 판매**로 전환할 때 화면 코드를 크게 뜯어고치지 않도록 핵심 계층을 분리해 설계했습니다.

## 1. 현재 구현된 확장 구조

| 계층 | 파일 | 역할 |
| --- | --- | --- |
| 런타임 설정 | `src/config/appConfig.ts` | `VITE_ENABLE_PAYWALL`, `VITE_AUTH_PROVIDER`, `VITE_STORAGE_PROVIDER` 환경변수 제어 |
| 요금제 정의 | `src/config/plans.ts` | `free` / `pro` / `agency` 플랜별 기능 및 수량 한도(이용자·타기관·타지원사) 정의 |
| 권한 체크 | `src/services/billing/entitlements.ts` | `hasFeature()`, `checkResourceLimit()` 순수 로직 (단위 테스트 포함) |
| 인증 추상화 | `src/services/auth/authService.ts` | `AuthService` 인터페이스 + `LocalAuthService` (추후 Supabase/Firebase 교체 지점) |
| 저장소 추상화 | `src/services/storage/planRepository.ts` | `PlanRepository` 인터페이스 + 사용자 ID별 분리 저장 (`guest`는 기존 키 100% 호환) |
| 앱 컨텍스트 | `src/context/AuthContext.tsx` | 로그인 상태, 플랜 등급, 기능 제한 훅(`useAuth()`)을 전역 제공 |
| 계정·플랜 UI | `src/components/AccountPanel.tsx` | 설정 → `계정·플랜` 서브탭에서 로컬 계정 분리 및 요금제 전환 테스트 가능 |

## 2. 상업화 전환 시 단계별 체크리스트

### 1단계: 저장소 및 호스팅 전환
- 유료 판매 시 소스코드 보호를 위해 GitHub 저장소를 **Private**으로 전환합니다.
- Private 저장소에서도 무료 배포가 가능한 **Vercel** 또는 **Cloudflare Pages**로 연결합니다.

### 2단계: 회원가입 + 클라우드 DB 동기화 연동
- 추천 조합: **Supabase (Auth + PostgreSQL + RLS)** 또는 **Firebase**.
- `AuthService` 인터페이스를 구현한 `SupabaseAuthService`를 추가하고, `PlanRepository` 인터페이스를 구현한 `SupabasePlanRepository`로 교체합니다.
- **반드시 RLS(Row Level Security)** 정책을 적용해 본인(`auth.uid() = user_id`)의 이용자·일정 데이터만 읽고 쓸 수 있도록 격리합니다.

### 3단계: 결제 및 구독 검증
- 국내 결제: **토스페이먼츠(Toss Payments)** 또는 **포트원(PortOne)** 정기결제 연동.
- 글로벌/간편 구독: **Stripe Billing** 또는 모바일 앱 스토어 출시 시 **In-App Purchase**.
- **보안 원칙**: 클라이언트(`localStorage`)가 아니라 결제사 **웹훅(Webhook)**을 서버리스 함수에서 검증한 뒤 DB의 `profiles.plan_tier`와 `subscription_status`를 갱신합니다.
- 검증 완료 후 `.env`에서 `VITE_ENABLE_PAYWALL=true`로 전환하면 무료/프로 제한이 즉시 활성화됩니다.

### 4단계: 법적·개인정보 준수 (중요)
- **장애인활동지원 이용자 정보**는 개인정보보호법상 **민감정보(건강·장애 관련)**에 해당할 수 있습니다.
- 클라우드 저장으로 전환하기 전에 반드시:
  1. 개인정보처리방침 및 서비스 이용약관 작성 (`VITE_PRIVACY_URL`, `VITE_TERMS_URL`)
  2. 이용자 실명 대신 **별칭/이니셜 사용 권장** 또는 **전송·저장 암호화** 및 별도 동의 절차 마련
  3. 통신판매업 신고 및 환불/해지 규정 고지
