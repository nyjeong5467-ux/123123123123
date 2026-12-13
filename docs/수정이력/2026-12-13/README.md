# 2026-12-13 수정이력

총 6건 · 최신순 · 한국 시간 기준

[← 날짜 목차](../README.md)

## 21:59 — [230~233] 근골격계 작업환경 개선계획서 대상: 공정별로 점검자가 작업 선택(급식 2개 이상·시설·미화·통학·당직 1개 이상, 최대 제한 없음), 처음엔 총점 높은 순으로 최소 개수 미리 선택, 6단계에 공정별 작업 고르기(점수 표시·최소 개수 미만 해제 막음), 2단계 비고에 선택 작업 표시, 안내 문구 정리

- 커밋: `(이번 업로드)` · 작성: nabong
- 바뀐 파일 2개:
  - (수정) `src/pages/MusculoReport.tsx`
  - (수정) `src/styles/musculoreport.css`

## 21:41 — [227~229] 홈 캘린더 일정 편집: 이 달에 이미 방문 계획에 넣은 학교는 다른 날짜 학교 목록에서 제외(+ 학교·일정 창 모두), [지난달 일정 불러오기](같은 주차·같은 요일로, 이미 있거나 방문한 학교·지난 날짜는 건너뜀), [+ 학교] 선택을 초성 탭(ㄱ~ㅎ)·검색·가나다순 선택 창으로 변경, 편집 안내 문구 삭제

- 커밋: `8a6a8b7` · 작성: nabong
- 바뀐 파일 3개:
  - (추가) `src/components/ChosungPicker.tsx`
  - (수정) `src/pages/Home.tsx`
  - (수정) `src/styles/home.css`

## 21:23 — [225~226] 위험성평가 최초 위험성평가 추가: 학교 화면 [정기]·[수시] 옆 [최초 위험성평가] 탭(신설 학교만·학교당 1회, 첫 작성 시 확인), 작성 내용은 정기와 같은 ①~⑤이고 조사표 문서의 initial 묶음에 따로 저장(정기·수시 보존), 작성 화면·평가표([최초평가])·보고서 출력 제목 최초, 위험성평가 목록에 최초 구분, 저장 후 보고서 개요에 바로 반영, 탭별 제목(정기/수시/최초 위험성평가 보고서)

- 커밋: `b3298c0` · 작성: nabong
- 바뀐 파일 5개:
  - (수정) `src/features/risk/AdhocAssessment.tsx`
  - (수정) `src/features/risk/AssessmentTable.tsx`
  - (수정) `src/features/risk/ReportInfo.tsx`
  - (수정) `src/features/risk/RiskReport.tsx`
  - (수정) `src/pages/Risk.tsx`

## 20:59 — [215~224] 위험성평가 개편: 평가표 기본 항목을 2026 위험성평가 표준(0507)으로 교체(주황색 조건 항목은 학교 대장 기계·기구·MSDS·학교급 반영, 표준으로 다시 채우기), 이 학교에서 빠진 표준 항목 이유와 함께 표시·추가, 점검자 작성 사례 DB(엑셀 391개교·결과보고서 287개, 이름 제거) — 평가표 행별 추천·사례에서 행 추가·3-3/3-4 감소대책 추천(같은 작업만·평가표 N번에 맞는 추천·많이 쓴 감소대책으로 미리 채움)·청취조사 예시, 평가표 개선예정일·완료일·담당자 삭제 및 감소대책 작성 위치(3-3/3-4) 표시, 참여자 명단 시작회의 일시·서명 삭제·결과 교육 서명패드

- 커밋: `e8f4832` · 작성: nabong
- 바뀐 파일 11개:
  - (추가) `src/data/assessCorpus.json`
  - (추가) `src/data/reduceCorpus.json`
  - (추가) `src/features/risk/AssessSuggest.tsx`
  - (수정) `src/features/risk/AssessmentTable.tsx`
  - (수정) `src/features/risk/HearingSurvey.tsx`
  - (수정) `src/features/risk/Participants.tsx`
  - (수정) `src/features/risk/RiskReport.tsx`
  - (수정) `src/features/risk/assessTemplate.ts`
  - (수정) `src/pages/Risk.tsx`
  - (수정) `src/styles/assess.css`
  - (수정) `src/styles/hearing.css`

## 18:11 — [214] 위험성평가 유해위험정보 기계·기구/유해화학물질: 협회 양식 기본 항목 전부 + 학교 대장 항목 표시, 수량·취급 여부는 학교 대장 연동(읽기 전용, 대장에서 수정), 직접 추가 행만 편집·삭제, 예전 보고서도 열면 맞춤·빈 행 정리, '목록에 없는 것' 추가 제안 박스 삭제

- 커밋: `496f972` · 작성: nabong
- 바뀐 파일 2개:
  - (수정) `src/features/risk/DeptHazardInfo.tsx`
  - (수정) `src/styles/depthazard.css`

## 17:51 — [213] 위험성평가 그 밖의 유해·위험 정보: 도급업체 작업종류 생산·청소·경비·포장 → 급식·시설·미화·통학·당직(작성 화면·보고서 출력 동일), 기타 예시 '방역'

- 커밋: `2898d90` · 작성: nabong
- 바뀐 파일 2개:
  - (수정) `src/features/risk/DeptHazardInfo.tsx`
  - (수정) `src/features/risk/RiskReport.tsx`
