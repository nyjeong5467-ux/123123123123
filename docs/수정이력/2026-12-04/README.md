# 2026-12-04 수정이력

총 4건 · 최신순 · 한국 시간 기준

[← 날짜 목차](../README.md)

## 15:22 — feat: 교육청 미업로드 목록(다시 보내기·직접 올림), 제출된 점검표 저장/교육청 업로드 분리('교육청에도 반영'·[교육청 업로드] 버튼, 첫 제출은 자동 대기열), 점검표 출력 직책은 계정 실제 직책

- 커밋: `f0c55d9` · 작성: Jong-Myeong Kim
- 바뀐 파일 6개:
  - (수정) `src/components/InspectionSheetView.tsx`
  - (수정) `src/features/console/ConsoleEduoffice.tsx`
  - (추가) `src/features/console/UnuploadedPanel.tsx`
  - (수정) `src/lib/myProfile.ts`
  - (수정) `src/pages/Inspection.tsx`
  - (수정) `src/pages/InspectionForm.tsx`

## 15:22 — fix: 학교 대장 기계·기구/공정별 MSDS 저장을 학교 단위 저장(PUT /ops/docs/{key}/items/{sid})으로 변경 — 전체 문서 덮어쓰기로 다른 학교 동시 편집이 사라질 수 있던 문제, 현장 점검자는 담당 학교만 저장

- 커밋: `a5108b5` · 작성: Jong-Myeong Kim
- 바뀐 파일 1개:
  - (수정) `src/lib/schoolEquip.ts`

## 15:22 — [190] 법령 도우미(LawDock) 화면 연결 해제 — 기존 법령 검색 버튼(LawFab)과 기능이 겹쳐 LawFab 기준으로 유지(파일은 보존)

- 커밋: `44bdc40` · 작성: Jong-Myeong Kim
- 바뀐 파일 1개:
  - (수정) `src/components/AppShell.tsx`

## 15:10 — merge: 공동연구원 [190]~[211] 반영

- 커밋: `5b44e6f` · 작성: Jong-Myeong Kim · 병합(동료 작업 합치기)
