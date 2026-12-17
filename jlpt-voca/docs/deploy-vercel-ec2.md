# 하루 단어: Vercel + EC2 배포 결정

## 배치

- **Vercel**: 기존 GitHub 저장소의 Next.js 웹앱. 프로젝트 Root Directory는 `jlpt-voca`. 기능 브랜치/PR에서 Preview를 확인하고, 통과한 뒤에만 운영으로 반영한다.
- **별도 EC2**: HTTPS API와 PostgreSQL을 한 인스턴스에 둔다. PostgreSQL은 외부에 공개하지 않는다. HTTPS 이외의 외부 포트는 열지 않는 것을 기본으로 하고, 불가피한 SSH는 신뢰하는 IP에만 한정한다. 다른 프로젝트 서버를 재사용하지 않는다.
- **Supabase를 쓰지 않는다.** 서버나 브라우저의 기존 진도는 가져오지 않고 새 계정에서 시작한다. 기존 환경 변수를 새로운 서비스에 재사용하지 않는다.

## 순서와 완료 조건

1. 최신 브랜치를 원격에 올린 뒤 Vercel Git 연결/Preview를 만든다. Preview의 브라우저 저장은 운영 동기화로 간주하지 않는다.
2. 새 로그인과 학습 기록 API를 구현한다. Vercel의 동일 출처 경로를 통해 EC2 HTTPS API로 연결한다. 인증 쿠키는 호스트에 한정하고 HttpOnly·Secure를 사용한다. 진도는 로그인한 사용자와 급수별로 격리하고, 현재 앱의 버전 비교를 유지해 두 기기 저장이 서로 덮어쓰지 않게 한다.
3. AWS 청구 콘솔에서 실제 크레딧·만료와 리전별 예상 비용을 확인하고 예산 알림을 설정한다. PostgreSQL 포트는 비공개로 유지하고 서비스 복구와 DB 백업을 확인한다. 웹앱에는 DB 접속 정보나 서비스 비밀을 노출하지 않는다.
4. Vercel Preview에서 두 프로필로 로그인, 기기 간 이어하기, 동시 저장 충돌, 로그아웃과 데이터 격리, 앱 재기동 후 저장 유지를 검증한 다음 운영 배포한다.

이 문서는 배포 계획이다. 새 EC2 API, 인프라 및 운영 배포는 아직 구성되지 않았다.

공식 문서: [Vercel Git](https://vercel.com/docs/git), [EC2 보안 그룹](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/security-group-rules-reference.html), [AWS 크레딧 추적](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/tracking-free-tier-usage.html).
