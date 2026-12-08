# 2026-11-25 수정이력

총 2건 · 최신순 · 한국 시간 기준

[← 날짜 목차](../README.md)

## 15:09 — feat: 계정·권한 화면을 왼쪽 분류+탭 구조로 교체(계정 탭에서 정보·비밀번호·메뉴 권한 수정, 저장 전 미리보기), 메뉴·버튼·조사원 명단을 서버 권한 항목으로 판단, [192] 한국산업안전협회·국민안전기술원 회사 그룹 열람, 법령 검색 버튼·창(조문 제목 넘침 수정), 메일·텔레그램 연동 화면 보완, 소속 태그 경고에서 관리자·봇 제외

- 커밋: `569112e` · 작성: Jong-Myeong Kim
- 바뀐 파일 22개:
  - (수정) `src/components/AppShell.tsx`
  - (수정) `src/components/InspectionMailModal.tsx`
  - (추가) `src/components/LawFab.tsx`
  - (수정) `src/components/TelegramLinkCard.tsx`
  - (수정) `src/features/console/ConsoleOverview.tsx`
  - (수정) `src/features/console/ConsoleSchedule.tsx`
  - (수정) `src/features/console/ConsoleStaffHistory.tsx`
  - (수정) `src/lib/affiliationScope.ts`
  - (수정) `src/lib/api.ts`
  - (수정) `src/lib/myProfile.ts`
  - (추가) `src/lib/perms.ts`
  - (수정) `src/pages/Accounts.tsx`
  - (수정) `src/pages/Activity.tsx`
  - (수정) `src/pages/Billing.tsx`
  - (수정) `src/pages/Education.tsx`
  - (수정) `src/pages/Home.tsx`
  - (수정) `src/pages/LawSearch.tsx`
  - (수정) `src/pages/Schedule.tsx`
  - (수정) `src/pages/Sessions.tsx`
  - (수정) `src/pages/SettingsPage.tsx`
  - (추가) `src/styles/accounts.css`
  - (추가) `src/styles/lawfab.css`

## 15:09 — [193] 안전점검·위험성평가·근골격계 작성물 목록의 담당 배정 학교 한정 제거 — 같은 회사 그룹 모든 작성자 것 표시

- 커밋: `76971ec` · 작성: Jong-Myeong Kim
- 바뀐 파일 3개:
  - (수정) `src/pages/Inspection.tsx`
  - (수정) `src/pages/Musculo.tsx`
  - (수정) `src/pages/Risk.tsx`
