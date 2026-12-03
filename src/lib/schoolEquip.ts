// [197] 학교 대장 '기계·기구 및 설비' — 공정(급식·시설·미화·통학·당직)별 명칭·수량.
//  · 저장: org 문서 school-equipment = { [학교 id]: { [공정]: [{ name, qty }] } } (백엔드 계약 변경 없음)
//  · 위험성평가 ① 유해위험정보의 기계·기구가 이 값을 원본으로 불러온다(대장 → 유해위험정보 한 방향).
//  · 기본 목록: 협회 유해위험정보 양식(급식·시설). 미화·통학·당직은 양식이 없어 빈칸으로 시작.
import { api } from './api'

export type EquipRow = { name: string; qty: number }
export type SchoolEquip = Record<string, EquipRow[]>
type EquipDoc = Record<string, SchoolEquip>

export const EQUIP_KEY = 'school-equipment'
export const EQUIP_PARTS: [string, string][] = [
  ['catering', '급식'], ['facility', '시설'], ['cleaning', '미화'], ['commute', '통학'], ['night_duty', '당직'],
]

export const EQUIP_DEFAULTS: Record<string, string[]> = {
  catering: [
    '감자(구근)탈피기', '야채절단기', '다믹서기', '세미기', '가스레인지', '전판', '가스/전기 자동밥솥', '대형국솥(회전식)',
    '오븐', '애벌 식기세척기', '식기세척기(소형)', '식기세척기(대형)', '식기건조기(소독보관고)', '전기보온기', '보존식냉동고',
    '냉장고', '김치냉장고', '칼/도마 소독보관고', '고무장갑 살균보관고', '고무장화 보관고', '앞치마 소독고', '살균수 제조장치',
    '음식물 처리기',
  ],
  facility: [
    '사다리', '예초기', '잔디깎기', '전동(기계) 톱', '전동(기계) 전정기', '송풍기', '콤프레샤(공기압축기)', '용접기',
    '핸드 그라인더', '핸드 드릴', '컷팅기', '고압 세척기',
  ],
}

/** 학교 한 곳의 기계·기구(없으면 빈 값) */
export async function loadSchoolEquip(sid: string): Promise<SchoolEquip> {
  const r = await api<{ doc: EquipDoc | null }>(`/ops/docs/${EQUIP_KEY}`)
  return (r?.doc?.[sid] ?? {}) as SchoolEquip
}

/** 저장 직전 최신본을 다시 읽어 이 학교 것만 바꿔 쓴다(다른 학교 동시 편집 보존) */
export async function saveSchoolEquip(sid: string, value: SchoolEquip): Promise<void> {
  const r = await api<{ doc: EquipDoc | null }>(`/ops/docs/${EQUIP_KEY}`).catch(() => ({ doc: {} as EquipDoc }))
  const clean: SchoolEquip = {}
  for (const [k] of EQUIP_PARTS) {
    const rows = (value[k] ?? []).map((x) => ({ name: x.name.trim(), qty: Math.max(0, Number(x.qty) || 0) })).filter((x) => x.name)
    if (rows.length) clean[k] = rows
  }
  const next = { ...(r?.doc ?? {}), [sid]: clean }
  await api(`/ops/docs/${EQUIP_KEY}`, { method: 'PUT', body: JSON.stringify({ doc: next }) })
}
