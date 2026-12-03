# 2026-12-03 수정이력

총 6건 · 최신순 · 한국 시간 기준

[← 날짜 목차](../README.md)

## 21:58 — [207~211] 위험성평가 평가표·감소대책 개편: 평가표 격자 표(내용 전체 표시·10행 넘으면 표 안 스크롤), 8점 이상 행 [행동|상태] 선택(기본 행동) → 3-3 불안전한 행동/3-4 불안전한 상태 자동 연결(예전 보고서 포함), 3-3·3-4 5행 넘으면 표 안 스크롤, 날짜 전체 적용(평가표 개선예정일·완료일 / 3-3 조치일자 / 3-4 조치기한·조치완료일), 3-3 조치결과 기본 '교육 실시'·교육 칸 학교 담당 점검자

- 커밋: `(이번 업로드)` · 작성: nabong
- 바뀐 파일 3개:
  - (수정) `src/features/risk/AssessmentTable.tsx`
  - (수정) `src/pages/Risk.tsx`
  - (추가) `src/styles/assess.css`

## 21:11 — [199~206] 위험성평가 유해위험정보·청취조사 개편: 급식·시설 기계·기구/유해화학물질 협회 양식 기본값, 유해위험정보 양식형 두 표(같은 높이·표 안 스크롤), 학교 대장 MSDS 공정별 편집(기계·기구와 나란히·같은 높이), 청취조사 종사자별 조사표(대장 명단·다섯 공종 항상 표시·실시방법 빈칸·점검자 성명·근로자 성명 선택·이전 작성 내용 보기·경험담에 적용)

- 커밋: `1502d4b` · 작성: nabong
- 바뀐 파일 9개:
  - (수정) `src/features/risk/DeptHazardInfo.tsx`
  - (수정) `src/features/risk/HearingSurvey.tsx`
  - (수정) `src/features/school/SchoolEquipCard.tsx`
  - (추가) `src/features/school/SchoolMsdsCard.tsx`
  - (수정) `src/lib/schoolEquip.ts`
  - (수정) `src/pages/SchoolDetail.tsx`
  - (추가) `src/styles/depthazard.css`
  - (추가) `src/styles/hearing.css`
  - (수정) `src/styles/schoolequip.css`

## 20:09 — [198] 학교 탭: admin 계정·관리자 권한(본사 관리자·경영진) 계정은 모든 학교를 담당 학교로 표시(업무 바로가기·5대 업무 현황 포함). 내 작업 카드·홈은 그대로

- 커밋: `74d22d5` · 작성: nabong
- 바뀐 파일 1개:
  - (수정) `src/pages/SchoolsHub.tsx`

## 19:13 — [197] 학교 대장 기계·기구 및 설비 칸 신설(공정별 명칭·수량, 칸별 편집, 협회 양식 기본 목록: 급식 23·시설 12종) + MSDS 등록 시 공정 선택 + 위험성평가 유해위험정보 자동 연동(새 보고서는 대장 기계·기구·공정 MSDS로 채움, 작성분은 대장에만 있는 항목 추가 제안·수량 맞춤, 대장→유해위험정보 한 방향)

- 커밋: `299b24e` · 작성: nabong
- 바뀐 파일 6개:
  - (수정) `src/components/MsdsFormModal.tsx`
  - (수정) `src/features/risk/DeptHazardInfo.tsx`
  - (추가) `src/features/school/SchoolEquipCard.tsx`
  - (추가) `src/lib/schoolEquip.ts`
  - (수정) `src/pages/SchoolDetail.tsx`
  - (추가) `src/styles/schoolequip.css`

## 09:12 — [196] 안전점검 종사자 안전·보건 점검표 작성 화면: 비고(보완계획) → 비고, 비고 입력칸 안의 보완계획 문구 삭제(보기·PDF 실물 양식 표기는 그대로)

- 커밋: `22f81e7` · 작성: nabong
- 바뀐 파일 1개:
  - (수정) `src/pages/InspectionForm.tsx`

## 09:08 — [195] 위험성평가 평가표·감소대책: 협회 양식 엑셀(2026 위험성평가 서식 0610)의 공정별 위험성평가표(급식 54·시설 31·미화 19·통학 10·당직 8항목)를 기본 항목으로 표시 — 저장된 적 없는 공정은 기본 항목으로 채움(수정·삭제·행 추가 가능), 이미 작성한 공정은 [기본 평가표 항목 불러오기]로 빠진 항목만 추가

- 커밋: `34366c2` · 작성: nabong
- 바뀐 파일 2개:
  - (수정) `src/features/risk/AssessmentTable.tsx`
  - (추가) `src/features/risk/assessTemplate.ts`
