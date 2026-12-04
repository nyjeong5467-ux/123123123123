// [197] 학교 대장 '기계·기구 및 설비' — 공정(급식·시설·미화·통학·당직)별 명칭·수량.
//  · 저장: org 문서 school-equipment = { [학교 id]: { [공정]: [{ name, qty }] } } — 읽기는 GET /ops/docs/{key},
//    쓰기는 학교 하나만 PUT /ops/docs/{key}/items/{학교 id} (12-04: 동시 저장 보존·담당 점검자 저장 허용)
//  · 위험성평가 ① 유해위험정보의 기계·기구가 이 값을 원본으로 불러온다(대장 → 유해위험정보 한 방향).
//  · 기본값: 협회 유해위험정보 양식(급식·시설관리)의 기계·기구·유해화학물질. 미화·통학·당직은 양식이 없어 빈칸으로 시작.
import { api } from './api'

export type EquipRow = { name: string; qty: number }
export type SchoolEquip = Record<string, EquipRow[]>
type EquipDoc = Record<string, SchoolEquip>

export const EQUIP_KEY = 'school-equipment'
export const EQUIP_PARTS: [string, string][] = [
  ['catering', '급식'], ['facility', '시설'], ['cleaning', '미화'], ['commute', '통학'], ['night_duty', '당직'],
]

// [199] 기본값 — 협회 유해위험정보 양식(급식·시설관리) 내용 그대로. 학교 대장에 저장된 값이 없으면 이 값이 기본으로 보이고,
//       학교마다 넣고 빼고 수량을 고칠 수 있다(한 번 저장하면 그 학교는 저장값만 쓴다). '–'(없음)는 수량 0.
const E = (name: string, qty: number): EquipRow => ({ name, qty })
export const EQUIP_DEFAULTS: Record<string, EquipRow[]> = {
  catering: [
    E('감자(구근)탈피기', 0), E('야채절단기', 0), E('다믹서기', 1), E('세미기', 0), E('가스레인지', 1), E('전판', 1),
    E('가스/전기 자동밥솥', 3), E('대형국솥(회전식)', 1), E('오븐', 1), E('애벌 식기세척기', 0), E('식기세척기(소형)', 0),
    E('식기세척기(대형)', 1), E('식기건조기(소독보관고)', 1), E('전기보온기', 0), E('보존식냉동고', 0), E('냉장고', 4),
    E('김치냉장고', 1), E('칼/도마 소독보관고', 1), E('고무장갑 살균보관고', 0), E('고무장화 보관고', 0), E('앞치마 소독고', 1),
    E('살균수 제조장치', 1), E('음식물 처리기', 0),
  ],
  facility: [
    E('사다리', 2), E('예초기', 2), E('잔디깎기', 2), E('전동(기계) 톱', 1), E('전동(기계) 전정기', 1), E('송풍기', 2),
    E('콤프레샤(공기압축기)', 1), E('용접기', 0), E('핸드 그라인더', 1), E('핸드 드릴', 1), E('컷팅기', 0), E('고압 세척기', 1),
  ],
}
export type ChemRow = { name: string; handled: boolean }
const C = (name: string, handled = true): ChemRow => ({ name, handled })
export const CHEM_DEFAULTS: Record<string, ChemRow[]> = {
  catering: [
    C('LPG'), C('LNG', false), C('액젤담금세제'), C('유한락스레귤러'), C('뉴퐁퐁'), C('퐁퐁'), C('액체비트(드럼세탁기용)'),
    C('퓨톨스프레이'), C('퍼크린 오존제로엠'), C('에코바이오채소수'), C('퍼크린 이지판 알파'),
  ],
  facility: [
    C('휘발유'), C('엔진오일'), C('경유', false), C('등유', false), C('윤활제(WD-40)'), C('페인트'), C('락카'), C('스프레이그리스'),
    C('부탄가스'), C('접착제(오공)'), C('스티커 제거제'), C('스프레이 접착제'), C('실리콘'), C('녹 제거제'),
  ],
}

/** 저장값 + 기본값 — 공정이 저장된 적 없으면 기본값(저장 후 빈 공정은 빈 그대로) */
export function effectiveEquip(saved: SchoolEquip): SchoolEquip {
  const out: SchoolEquip = {}
  for (const [k] of EQUIP_PARTS) out[k] = saved[k] !== undefined ? saved[k] : (EQUIP_DEFAULTS[k] ?? []).map((r) => ({ ...r }))
  return out
}
export const isDefaultPart = (saved: SchoolEquip, part: string) => saved[part] === undefined && (EQUIP_DEFAULTS[part]?.length ?? 0) > 0

/** 학교 한 곳의 기계·기구(없으면 빈 값) */
export async function loadSchoolEquip(sid: string): Promise<SchoolEquip> {
  const r = await api<{ doc: EquipDoc | null }>(`/ops/docs/${EQUIP_KEY}`)
  return (r?.doc?.[sid] ?? {}) as SchoolEquip
}

/** 이 학교 값만 서버에 보낸다 — 서버가 행 잠금 후 이 학교 항목만 바꿔 다른 학교 동시 저장을 보존(12-04).
 *  (종전엔 문서 전체를 읽어 통째로 다시 써서 동시에 저장하면 앞 저장이 사라졌고, 점검자는 저장이 막혔다) */
export async function saveSchoolEquip(sid: string, value: SchoolEquip): Promise<void> {
  const clean: SchoolEquip = {}
  for (const [k] of EQUIP_PARTS) {
    // 화면에서 다룬 공정은 비어 있어도 저장한다([] = 일부러 비움 → 기본값으로 되돌아가지 않음)
    if (value[k] === undefined) continue
    clean[k] = value[k].map((x) => ({ name: x.name.trim(), qty: Math.max(0, Number(x.qty) || 0) })).filter((x) => x.name)
  }
  await api(`/ops/docs/${EQUIP_KEY}/items/${encodeURIComponent(sid)}`, { method: 'PUT', body: JSON.stringify({ value: clean }) })
}

/** MSDS 구역 이름 → 공정 키(유해위험정보와 같은 규칙). 못 정하면 null */
const AREA_KEYWORDS: Record<string, string[]> = {
  catering: ['급식', '조리', '주방'], facility: ['시설', '창고', '기계', '보일러', '공구'],
  cleaning: ['미화', '청소', '화장실'], commute: ['통학', '차량'], night_duty: ['당직', '숙직'],
}
export function msdsPartOf(area: string): string | null {
  for (const [k, kws] of Object.entries(AREA_KEYWORDS)) if (kws.some((w) => area.includes(w))) return k
  return null
}

/* ===== [201] 학교 대장 MSDS(유해화학물질) — 공정별 물질명·취급여부, 대장에서 넣고 빼고 고친다 =====
 *  · 저장: org 문서 school-msds = { [학교 id]: { [공정]: [{ name, handled }] } } (쓰기는 학교 하나만 — saveSchoolChem)
 *  · 저장된 적 없는 공정의 값: ① 예전 방식으로 등록된 대장 MSDS(구역→공정) ② 없으면 협회 양식 기본값
 *  · 위험성평가 유해위험정보의 유해화학물질이 이 값을 불러간다(대장 → 유해위험정보 한 방향) */
export type SchoolChem = Record<string, ChemRow[]>
type ChemDoc = Record<string, SchoolChem>
export const CHEM_KEY = 'school-msds'
export type LegacyMsds = { area: string; substances: string[] }

export async function loadSchoolChem(sid: string): Promise<SchoolChem> {
  const r = await api<{ doc: ChemDoc | null }>(`/ops/docs/${CHEM_KEY}`)
  return (r?.doc?.[sid] ?? {}) as SchoolChem
}
/** 이 학교 값만 서버에 보낸다(saveSchoolEquip 과 같은 학교 단위 저장) */
export async function saveSchoolChem(sid: string, value: SchoolChem): Promise<void> {
  const clean: SchoolChem = {}
  for (const [k] of EQUIP_PARTS) {
    if (value[k] === undefined) continue
    clean[k] = value[k].map((x) => ({ name: x.name.trim(), handled: !!x.handled })).filter((x) => x.name)
  }
  await api(`/ops/docs/${CHEM_KEY}/items/${encodeURIComponent(sid)}`, { method: 'PUT', body: JSON.stringify({ value: clean }) })
}
/** 예전 방식 대장 MSDS 중 이 공정에 해당하는 물질명 */
export function legacyNames(legacy: LegacyMsds[] | undefined, part: string): string[] {
  const out: string[] = []
  for (const m of legacy ?? []) {
    if (msdsPartOf(m.area) !== part) continue
    for (const s of m.substances) if (s && !out.includes(s)) out.push(s)
  }
  return out
}
/** 화면에 쓰는 값 — 저장값 → 예전 MSDS → 기본값 순 */
export function effectiveChem(saved: SchoolChem, legacy?: LegacyMsds[]): SchoolChem {
  const out: SchoolChem = {}
  for (const [k] of EQUIP_PARTS) {
    if (saved[k] !== undefined) { out[k] = saved[k]; continue }
    const names = legacyNames(legacy, k)
    out[k] = names.length ? names.map((name) => ({ name, handled: true })) : (CHEM_DEFAULTS[k] ?? []).map((c) => ({ ...c }))
  }
  return out
}
/** 저장 전이면서 기본값으로 보이는 공정인지 */
export const isDefaultChemPart = (saved: SchoolChem, legacy: LegacyMsds[] | undefined, part: string) =>
  saved[part] === undefined && !legacyNames(legacy, part).length && (CHEM_DEFAULTS[part]?.length ?? 0) > 0
/** 저장 전이면서 예전 MSDS에서 불러온 공정인지 */
export const isLegacyChemPart = (saved: SchoolChem, legacy: LegacyMsds[] | undefined, part: string) =>
  saved[part] === undefined && legacyNames(legacy, part).length > 0
