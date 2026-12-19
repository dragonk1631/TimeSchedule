# 브랜치 전략 및 개발·운영 배포 흐름

이 저장소는 안정적인 운영 버전과 기능 개발 버전을 분리하기 위해 **`main` / `develop` 2개 기본 브랜치**를 사용합니다.

## 브랜치 역할

| 브랜치 | 용도 | 배포 환경 | 화면 배지 |
| --- | --- | --- | --- |
| `main` | 실사용·검증 완료된 안정 버전 | 운영 (`https://timeschedule.dragonk1631.workers.dev/`) | 없음 (깔끔한 운영 화면) |
| `develop` | 신규 기능 개발·UI 수정·모바일 사전 테스트 | Cloudflare 프리뷰 URL (브랜치 자동 빌드) | 상단 **`DEV`** 주황색 배지 |

## 기본 작업 순서

1. **개발·수정 작업**: 항상 `develop` 브랜치(또는 `develop`에서 분기한 `feat/...` 브랜치)에서 진행합니다.
2. **테스트 및 푸시**:
   ```bash
   npm test
   npm run lint
   npm run build
   git push origin develop
   ```
3. **모바일 확인**: Cloudflare 대시보드의 **Workers & Pages → timeschedule → Deployments**에서 `develop` 브랜치의 **Preview URL**로 스마트폰에서 먼저 확인합니다. (`DEV` 배지가 표시됩니다.)
4. **운영 반영 (`main` 병합)**: 모바일 확인이 끝나면 `develop`을 `main`으로 병합(PR 또는 merge)하고 푸시하면 운영 주소에 자동 배포됩니다.

```bash
git checkout main
git merge develop
git push origin main
git checkout develop
```

## Cloudflare Workers 프리뷰 설정 팁

- **Workers & Pages → timeschedule → Settings → Builds → Branch control**에서 `Build previews for non-production branches`가 켜져 있으면 `develop`에 푸시할 때마다 자동으로 프리뷰 주소가 생성됩니다.
