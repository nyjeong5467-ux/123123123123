// 근골격계 유해요인조사 보고서 작성 — 발주처 프로토타입(school-safety-ledger v-musculo) 포팅.
// HO(1~11호)·MU_PARTS/HAZ(작업조건)·사진(여러 장, 0709)·증상조사표(judge/overall/drawForm)·
// 공단 엑셀 열 매핑 + CSV·개선계획서·백엔드 제출(musculo API 재사용, 미지원분 localStorage 파사드).
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Activity, Camera, Download, FileSpreadsheet, Plus, Printer, Save, Upload, X } from 'lucide-react'
import { api, getToken } from '../lib/api'
import { downloadCsv } from '../lib/csv'
import { MusculoReportPrint } from '../components/MusculoReportPrint' // [105] 보고서 인쇄
import { SymptomStatsView } from '../features/musculo/SymptomStatsView'
import { DEFAULT_CUR_THRESH, DEFAULT_PREV_THRESH, PARTS as STAT_PARTS, type PartKey, type Worker as StatWorker } from '../features/musculo/symptomStats'
import '../styles/musculoreport.css'
import { registerSchools, schoolLabel } from '../lib/schoolLabel'

/* ===================== 프로토타입 도메인 데이터 (문구 그대로) ===================== */

// 근골격계부담작업 1~11호 (프로토타입 HO — <b> 강조 포함 11개 문항)
const HO: [number, string][] = [
  [1, '하루에 총 4시간 이상 집중적인 <b>자료 입력 작업</b>(마우스, 키보드 사용)'],
  [2, '하루 총 2시간 이상 목·어깨·팔꿈치·손목의 <b>반복 작업</b>'],
  [3, '하루 총 2시간 이상 머리 위에 손, 팔꿈치가 <b>어깨 위</b>·몸통 뒤쪽'],
  [4, '하루 총 2시간 이상 목·허리를 <b>구부리거나 비트는</b> 자세'],
  [5, '하루 총 2시간 이상 <b>쪼그리거나</b> 무릎을 굽힌 자세'],
  [6, '하루 총 2시간 이상 <b>1kg 이상</b>을 손가락으로 집는 작업'],
  [7, '하루 총 2시간 이상 <b>4.5kg 이상</b>을 한 손으로 들거나 쥐는 작업'],
  [8, '하루 10회 이상 <b>25kg 이상</b> 물체를 드는 작업'],
  [9, '하루 25회 이상 <b>10kg 이상</b> 물체를 무릎 아래·어깨 위에서 드는 작업'],
  [10, '하루 총 2시간 이상 분당 2회 이상 <b>4.5kg 이상</b> 물체를 드는 작업'],
  [11, '하루 총 2시간 이상 시간당 10회 이상 <b>손·무릎으로 충격</b>을 가하는 작업'],
]

// 백엔드 Part enum 값 (app.domain.common.value_objects.Part)
type ApiPart = 'catering' | 'facility' | 'cleaning' | 'commute' | 'night_duty'
type PartDef = { key: string; name: string; api: ApiPart | null; jobs: string[]; custom?: boolean }

const MU_PARTS: PartDef[] = [
  { key: '급식', name: '급식(조리)', api: 'catering', jobs: ['검수', '전처리', '조리', '배식', '청소·세척'] },
  { key: '시설', name: '시설관리', api: 'facility', jobs: ['순회 점검', '전기·기계 보수', '사다리 고소작업', '자재 운반'] },
  { key: '미화', name: '미화', api: 'cleaning', jobs: ['바닥 청소', '화장실 청소', '쓰레기 수거·운반'] },
  { key: '통학', name: '통학', api: 'commute', jobs: ['승하차 보조', '차량 점검·정리'] },
  { key: '당직', name: '당직', api: 'night_duty', jobs: ['야간 순찰', '시건·개방'] },
]
const HAZ = ['허리굽힘', '중량물', '반복동작', '넘어짐', '충돌', '끼임', '절단', '베임', '찔림', '감전', '화상', '유해물질 접촉', '미끄러짐']

// 초기 체크 상태 (프로토타입 MU_INIT)
const MU_INIT: Record<string, number[]> = {
  급식: [0, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0],
  시설: [0, 1, 1, 1, 1, 0, 1, 0, 1, 0, 0],
  미화: [0, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0],
  통학: [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
  당직: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
}

// 작업 부하(A)·작업 빈도(B) 척도 (프로토타입 scale 표)
const SCALE_A = ['매우 쉬움', '쉬움', '약간 힘듦', '힘듦', '매우 힘듦']
const SCALE_A_FULL = ['매우 쉬움', '쉬움', '약간 힘듦', '힘듦', '매우 힘듦']
const SCALE_B = ['아주 가끔', '가끔', '자주', '계속', '초과근무']
const SCALE_B_FULL = ['아주 가끔 (하루 1~2회)', '가끔 (하루 또는 주 2~3회)', '자주 (1일 4시간)', '계속 (1일 4시간 이상)', '초과근무 시간 (1일 8시간 이상)']

/* ---- 증상조사표 (프로토타입 SURVEY/BODY/JD/judge/overall/drawForm) ---- */
const BODY = ['목', '어깨', '팔/팔꿈치', '손/손목/손가락', '허리', '다리/발']
const BODY_COL: Record<string, string> = {
  목: 'T~X', 어깨: 'Y~AD', '팔/팔꿈치': 'AE~AJ', '손/손목/손가락': 'AK~AP', 허리: 'AQ~AU', '다리/발': 'AV~BA',
}
const NO_SIDE = ['목', '허리'] // 1번(좌우) 문항이 없는 부위
const Q1_SIDE = ['오른쪽', '왼쪽', '양쪽 모두']
const Q2_DUR = ['1일 미만', '1일~1주일 미만', '1주일~1달 미만', '1달~6개월 미만', '6개월 이상']
const Q3_INT = ['약한 통증', '중간 통증', '심한 통증', '매우 심한 통증']
const Q4_FRQ = ['6개월에 1번', '2~3달에 1번', '1달에 1번', '1주일에 1번', '매일']
const Q5_WK = ['아니오', '예']
const Q6_ACT = ['병원·한의원 치료', '약국 치료', '병가·산재', '작업 전환', '해당사항 없음', '기타']

const I_Q1 = ['게임 등 컴퓨터 관련', '악기 연주', '뜨개질·붓글씨 등', '스포츠 활동', '해당사항 없음']
const I_Q2 = ['거의 하지 않는다', '1시간 미만', '1~2시간 미만', '2~3시간 미만', '3시간 이상']
const I_Q3 = ['아니오', '예']
const I_Q4 = ['아니오', '예']
const I_Q5 = ['전혀 힘들지 않음', '견딜만 함', '약간 힘듦', '힘듦', '매우 힘듦']

type Judgment = '정상' | '관리대상자' | '통증호소자'
const JD: Record<Judgment, string> = { 정상: 'ok', 관리대상자: 'mg', 통증호소자: 'pn' }

type Answers = { q1: number; q2: number; q3: number; q4: number; q5: number; q6: number }
type PersonForm = {
  pain: number // 0 미응답 · 1 아니오 · 2 예
  parts: Record<string, Answers>
  i1?: number; i2?: number; i3?: number; i4?: number; i5?: number
}
type Via = 'mob' | 'omr' | 'non'
type PStat = 'done' | 'review' | 'doing' | 'todo'
type Person = {
  n: string; a: number; g: string; d: string
  via: Via; st: PStat
  res: Judgment[] | null
  detail: string[] | null
  form?: PersonForm
  omrFile?: string
  omrB64?: string // 스캔 원본 base64 — 제출 시 서버 OMR 인식(sheets/omr)에 사용
}

const ST: Record<PStat, [string, string]> = {
  done: ['ok', '작성 완료'], review: ['warn', '인식 검수 필요'], doing: ['doing', '작성중'], todo: ['todo', '미제출'],
}
const VIA: Record<Via, [string, string]> = { mob: ['mob', '직접 입력'], omr: ['omr', '종이 OMR'], non: ['non', '미배포'] }

// 명단 = 학교 대장의 파트별 종사자 집계(GET /schools/{id}/ledger workers)에서 생성.
// [097] 대장에 개인 명단(names)이 있으면 성명·부서가 자동 매핑되고, 없으면(구 백엔드) 직무 자리표시자로 전개.
// 연령·성별 등 나머지는 조사표 작성 시 기입한다(초안 localStorage에 학교별 보존).
type Worker = { id: string; part: string; count: number; contact: string; is_nutrition_teacher: boolean; names?: string[] }

const PART_INFO: Record<string, { dept: string; job: string }> = {
  catering: { dept: '급식실', job: '조리실무사' },
  facility: { dept: '시설관리', job: '시설관리원' },
  cleaning: { dept: '미화', job: '미화원' },
  commute: { dept: '통학', job: '동승보호자' },
  night_duty: { dept: '당직', job: '당직전담원' },
}

function rosterFromWorkers(workers: Worker[]): Person[] {
  const out: Person[] = []
  const seq: Record<string, number> = {}
  for (const w of workers) {
    const info = PART_INFO[w.part] || { dept: w.part, job: '종사자' }
    const job = w.is_nutrition_teacher ? '영양(교)사' : info.job
    for (let i = 0; i < (w.count || 0); i++) {
      const k = `${info.dept}|${job}`
      seq[k] = (seq[k] || 0) + 1
      // [097] 대장 명단의 실명 우선, 없으면 자리표시자
      const name = w.names?.[i] || `${job} ${seq[k]}`
      out.push({ n: name, a: 0, g: '—', d: `${info.dept} · ${job}`, via: 'non', st: 'todo', res: null, detail: null })
    }
  }
  return out
}

// 대장 기반 행 + 초안 진행분 병합: 같은 성명|부서 행은 초안(작성 진행) 우선,
// 초안 전용 행(수동 추가·OMR·실명 기입분)은 뒤에 유지.
function personKey(p: Person): string {
  return `${p.n}|${p.d}`
}
function mergeRoster(base: Person[], draft: Person[]): Person[] {
  const dm = new Map(draft.map((p) => [personKey(p), p]))
  const merged = base.map((p) => dm.get(personKey(p)) || p)
  const bk = new Set(base.map(personKey))
  for (const p of draft) {
    if (bk.has(personKey(p))) continue
    // [097] 대장 명단이 자리표시자→실명으로 바뀐 경우: 같은 부서·직무의 미작성 행에 초안 진행분을 순서대로 얹음(실명 유지)
    const idx = merged.findIndex((m) => m.d === p.d && m.st === 'todo' && !dm.has(personKey(m)))
    if (idx >= 0) merged[idx] = { ...p, n: merged[idx].n }
    else merged.push(p)
  }
  return merged
}

/* ===================== 판정 로직 (프로토타입 judge/overall 그대로) ===================== */

// 판정: 공단 엑셀 메모 기준.
//  통증호소자 = 기간(2번)≥3 그리고 빈도(4번)≥3 그리고 강도(3번)≥3
//  관리대상자 = (기간≥3 또는 빈도≥3) 이면서 강도≥2
function judge(a?: Answers | null): Judgment {
  if (!a || !a.q2 || !a.q3 || !a.q4) return '정상'
  const pain = a.q2 >= 3 && a.q4 >= 3 && a.q3 >= 3
  const mgmt = (a.q2 >= 3 || a.q4 >= 3) && a.q3 >= 2
  return pain ? '통증호소자' : mgmt ? '관리대상자' : '정상'
}

function overall(res: Judgment[] | null): Judgment | null {
  if (!res) return null
  if (res.includes('통증호소자')) return '통증호소자'
  if (res.includes('관리대상자')) return '관리대상자'
  return '정상'
}

/* ===================== 헬퍼 ===================== */

// 프로토타입 문구의 <b>…</b> 강조 렌더
function B({ s }: { s: string }) {
  const seg = s.split(/<\/?b>/)
  return <>{seg.map((t, i) => (i % 2 ? <b key={i}>{t}</b> : <span key={i}>{t}</span>))}</>
}

// 0-based 인덱스 → 엑셀 열 이름 (0=A … 19=T)
function colName(i: number): string {
  let n = i
  let s = ''
  do {
    s = String.fromCharCode(65 + (n % 26)) + s
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return s
}

// T~BA 마킹 배열(34칸): 목5 + 어깨6 + 팔6 + 손6 + 허리5 + 다리6. 무통증/미응답 = 0.
const MARKS_LEN = 34
function buildMarks(form: PersonForm): number[] {
  const out: number[] = []
  for (const b of BODY) {
    const a = form.pain === 2 ? form.parts[b] : undefined
    const qs: (keyof Answers)[] = NO_SIDE.includes(b)
      ? ['q2', 'q3', 'q4', 'q5', 'q6']
      : ['q1', 'q2', 'q3', 'q4', 'q5', 'q6']
    for (const q of qs) out.push(a ? a[q] || 0 : 0)
  }
  return out
}

// 서버 marks(34칸) → PersonForm 역변환(buildMarks 의 역) — 현장 앱 제출 조사표 프리필용.
function formFromMarks(marks: (number | null)[]): PersonForm {
  const parts: Record<string, Answers> = {}
  let i = 0
  let any = false
  for (const b of BODY) {
    const qs: (keyof Answers)[] = NO_SIDE.includes(b)
      ? ['q2', 'q3', 'q4', 'q5', 'q6']
      : ['q1', 'q2', 'q3', 'q4', 'q5', 'q6']
    const a: Answers = { q1: 0, q2: 0, q3: 0, q4: 0, q5: 0, q6: 0 }
    let has = false
    for (const q of qs) {
      const v = marks[i++] ?? 0
      a[q] = v
      if (v) has = true
    }
    if (has) { parts[b] = a; any = true }
  }
  return { pain: any ? 2 : 1, parts }
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

type Shot = { name: string; url?: string; cap?: string } // [094] cap: 사진별 설명 문구
type PlanRow = { src: string; part: string; target: string; problem: string; measure: string; due: string; owner: string }
type School = { id: string; name: string }

type Draft = {
  parts: PartDef[]
  chk: Record<string, number[]>
  ab: Record<string, [number, number]>
  hz: Record<string, string[]>
  caps: Record<string, string>
  shots: Record<string, Shot[]> // 파일명 메타만 저장
  cutN?: Record<string, number> // [095] 작업별 사진·설명 세트 수
  roster: Person[]
  plan: PlanRow[]
  tiePick?: Record<string, string[]> // [231][233] 공정별 개선계획서에 쓸 작업(작업 키) — 없으면 총점 높은 순 최소 개수
  surveyId: string
  date: string
}

function defaultDraft(): Draft {
  return {
    parts: clone(MU_PARTS), chk: clone(MU_INIT), ab: {}, hz: {}, caps: {}, shots: {}, cutN: {},
    roster: [], plan: [], surveyId: '', date: new Date().toISOString().slice(0, 10),
  }
}

// v2: 명단이 데모 하드코딩 → 대장 종사자 실연동으로 바뀌며 키 버전 업(구 초안의 데모 명단 잔존 방지)
const DRAFT_KEY = 'mur:draft:v2:'

const OPT_A = SCALE_A
const OPT_B = SCALE_B

function Opts({ list, cur, low, onPick }: { list: string[]; cur?: number; low?: number[]; onPick: (v: number) => void }) {
  return (
    <div className="mur-opts">
      {list.map((l, i) => {
        const v = i + 1
        return (
          <button
            key={v}
            type="button"
            className={'mur-op' + (cur === v ? ' on' : '') + (low && low.includes(v) ? ' low' : '')}
            onClick={() => onPick(v)}
          >
            <span className="k">{v}</span>{l}
          </button>
        )
      })}
    </div>
  )
}

/* ===================== 화면 ===================== */

export function MusculoReport() {
  const [sp, setSp] = useSearchParams()
  const sid = sp.get('school') || ''
  const [schools, setSchools] = useState<School[]>([])

  // 보고서 상태 (학교별 localStorage 초안)
  const [parts, setParts] = useState<PartDef[]>(() => clone(MU_PARTS))
  const [chk, setChk] = useState<Record<string, number[]>>(() => clone(MU_INIT))
  const [ab, setAb] = useState<Record<string, [number, number]>>({})
  const [hz, setHz] = useState<Record<string, string[]>>({})
  const [caps, setCaps] = useState<Record<string, string>>({})
  const [shots, setShots] = useState<Record<string, Shot[]>>({})
  const [roster, setRoster] = useState<Person[]>([])
  const [plan, setPlan] = useState<PlanRow[]>([])
  const [tiePick, setTiePick] = useState<Record<string, string[]>>({}) // [231]
  // [089] 단계 탭 — 선택된 섹션만 표시 (위험성평가 보고서 작성 [017]과 동일 UX). display 전환이라 입력 상태·사진은 유지됨
  const [step, setStep] = useState(1)
  const [printOpen, setPrintOpen] = useState(false) // [105] 보고서 인쇄 미리보기
  function goStep(n: number) { setStep(n); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const [surveyId, setSurveyId] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [hydrated, setHydrated] = useState(false)
  const [savedAt, setSavedAt] = useState('')

  // 파트 추가 입력
  const [npName, setNpName] = useState('')
  const [npJobs, setNpJobs] = useState('')

  // 증상조사표 UI
  const [syOpen, setSyOpen] = useState(-1)
  const [formIdx, setFormIdx] = useState(-1)
  const [form, setForm] = useState<PersonForm | null>(null)
  const [toolMsg, setToolMsg] = useState('')
  const [apName, setApName] = useState('')
  const [apAge, setApAge] = useState('')
  const [apG, setApG] = useState('여')
  const [apDept, setApDept] = useState('')
  const omrAllRef = useRef<HTMLInputElement>(null)

  // 제출
  const [submitting, setSubmitting] = useState(false)
  const [subLog, setSubLog] = useState<string[]>([])

  // 5단계 공단 원본양식(.xlsx) 다운로드 — 판정·통계 자동 계산본 (구 증상조사표 엑셀 페이지 기능 이관)
  const [xlsxBusy, setXlsxBusy] = useState(false)
  const [xlsxMsg, setXlsxMsg] = useState('')

  /* ---- 학교 목록 ---- */
  useEffect(() => {
    let alive = true
    api<School[]>('/schools').then(registerSchools)
      .then((s) => {
        if (!alive) return
        const list = Array.isArray(s) ? s : []
        setSchools(list)
        if (!sp.get('school') && list.length) setSp({ school: list[0].id }, { replace: true })
      })
      .catch(() => { /* 학교 목록 실패 시 셀렉트만 비어 있음 */ })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const schoolName = schools.find((s) => s.id === sid)?.name || (sid ? sid.slice(0, 8) : '—')

  /* ---- 초안 로드/저장 — 명단은 대장 종사자(API)에서 생성, 작성 진행분은 localStorage 초안 병합 ---- */
  useEffect(() => {
    if (!sid) return
    setHydrated(false)
    let alive = true
    api<{ workers: Worker[] }>(`/schools/${sid}/ledger`)
      .then((led) => rosterFromWorkers(Array.isArray(led.workers) ? led.workers : []))
      .catch(() => [] as Person[])   // 대장 조회 실패 시 빈 명단(초안 행은 병합으로 유지)
      .then(async (base) => {
        if (!alive) return
        let d = defaultDraft()
        const raw = localStorage.getItem(DRAFT_KEY + sid)
        if (raw) {
          try { d = { ...d, ...(JSON.parse(raw) as Partial<Draft>) } } catch { /* 손상된 초안은 무시 */ }
        }
        let roster = mergeRoster(base, d.roster)
        // ── 현장 앱 제출분 프리필 — 서버 최신 조사(부담작업 체크·증상조사표)를 불러와
        //    프리셋(MU_INIT)·명단에 반영한다. 앱 제출이 있으면 그것이 사실의 원천:
        //    · 부담작업: 웹에서 체크를 만지지 않았을 때만(초안 chk == MU_INIT) 서버 값으로 대체.
        //      앱 조사는 있는데 체크가 없으면 프리셋 대신 전부 해제(가짜 체크 방지).
        //    · 증상조사표: 시트 marks → 조사표 폼 역변환해 명단에 병합(이름 기준, 기존 폼 유지).
        try {
          type SvRow = { id: string; sheets: number; created_at?: string; burden?: { process: string; clauses: number[] }[] }
          const svs = await api<SvRow[]>(`/musculo?school_id=${sid}`)
          if (alive && Array.isArray(svs) && svs.length) {
            const sorted = [...svs].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
            if (JSON.stringify(d.chk) === JSON.stringify(MU_INIT)) {
              const withB = sorted.find((s) => (s.burden || []).length > 0)
              const byApi: Record<string, number[]> = {}
              for (const b of withB?.burden || []) byApi[b.process] = b.clauses || []
              const next = { ...d.chk }
              for (const pd of MU_PARTS) {
                const hit = withB ? (byApi[pd.api || ''] || []) : []
                next[pd.key] = Array.from({ length: 11 }, (_, i) => (hit.includes(i + 1) ? 1 : 0))
              }
              d.chk = next
            }
            const withS = sorted.find((s) => (s.sheets || 0) > 0)
            if (withS) {
              type ServerSheet = { id: string; person_name: string; image_ref: string; marks: (number | null)[]; review_status: string }
              const sheets = await api<ServerSheet[]>(`/musculo/${withS.id}/sheets`).catch(() => [] as ServerSheet[])
              for (const s of sheets) {
                const form = formFromMarks(s.marks || [])
                const res: Judgment[] = BODY.map((b) => (form.pain === 2 ? judge(form.parts[b]) : '정상'))
                const detail = BODY.map((b) => {
                  const a = form.parts[b]
                  return form.pain === 2 && a && a.q2 && a.q3 && a.q4 ? `기간${a.q2}·강도${a.q3}·빈도${a.q4}` : '—'
                })
                const st: PStat = s.review_status === 'needs_review' ? 'review' : 'done'
                const via: Via = s.image_ref ? 'omr' : 'mob'
                const idx = roster.findIndex((p) => p.n === s.person_name)
                if (idx >= 0) {
                  if (!roster[idx].form) roster[idx] = { ...roster[idx], form, res, detail, st, via }
                } else {
                  roster = [...roster, { n: s.person_name, a: 0, g: '—', d: '현장 앱 제출', via, st, res, detail, form }]
                }
              }
            }
          }
        } catch { /* 서버 프리필 실패는 무시 — 로컬 초안으로 계속 */ }
        if (!alive) return
        setParts(d.parts); setChk(d.chk); setAb(d.ab); setHz(d.hz); setCaps(d.caps)
        setShots(d.shots); setCutN(d.cutN ?? {}); setRoster(roster); setPlan(d.plan); setTiePick(d.tiePick ?? {}); setSurveyId(d.surveyId); setDate(d.date)
        setSyOpen(-1); setFormIdx(-1); setForm(null); setSubLog([])
        setHydrated(true)
      })
    return () => { alive = false }
  }, [sid])

  function buildDraft(): Draft {
    const meta: Record<string, Shot[]> = {}
    // [106] 축소 JPEG dataURL까지 초안에 보존 — 새로고침 후에도 사진이 화면·보고서 인쇄에 유지됨
    for (const [k, list] of Object.entries(shots)) meta[k] = list.map((s) => ({ name: s.name, cap: s.cap, url: s.url }))
    // omrB64(스캔 원본)는 용량이 커 초안에서 제외 — 파일명 메타(omrFile)만 보존
    const slim = roster.map(({ omrB64: _omit, ...p }) => p)
    return { parts, chk, ab, hz, caps, shots: meta, cutN, roster: slim, plan, tiePick, surveyId, date }
  }

  useEffect(() => {
    if (!sid || !hydrated) return
    // [106] 사진 dataURL 포함으로 용량 초과 가능 — 초과 시 자동 저장만 생략(작업은 계속)
    try { localStorage.setItem(DRAFT_KEY + sid, JSON.stringify(buildDraft())) } catch { /* quota 초과 */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parts, chk, ab, hz, caps, shots, roster, plan, tiePick, surveyId, date, sid, hydrated])

  function saveDraft() {
    if (!sid) return
    try {
      localStorage.setItem(DRAFT_KEY + sid, JSON.stringify(buildDraft()))
      setSavedAt(new Date().toLocaleTimeString('ko-KR'))
    } catch {
      setToolMsg('임시저장 용량 초과 — 사진 수를 줄이거나 일부 사진을 삭제해 주세요.') // [106]
    }
  }

  /* ---- 1. 체크리스트 ---- */
  function toggleHo(pkey: string, i: number) {
    setChk((c) => {
      const next = { ...c, [pkey]: [...(c[pkey] || Array(HO.length).fill(0))] }
      next[pkey][i] = next[pkey][i] ? 0 : 1
      return next
    })
  }

  function addPart() {
    const name = npName.trim()
    if (!name) return
    if (parts.some((p) => p.key === name)) { setToolMsg('이미 있는 파트명입니다.'); return }
    const jobs = npJobs.split(',').map((j) => j.trim()).filter(Boolean)
    setParts((ps) => [...ps, { key: name, name, api: null, jobs: jobs.length ? jobs : ['기본 작업'], custom: true }])
    setChk((c) => ({ ...c, [name]: Array(HO.length).fill(0) }))
    setNpName(''); setNpJobs('')
  }

  function removePart(key: string) {
    setParts((ps) => ps.filter((p) => p.key !== key))
    setChk((c) => { const n = { ...c }; delete n[key]; return n })
  }

  const activeParts = useMemo(() => parts.filter((p) => (chk[p.key] || []).some(Boolean)), [parts, chk])

  /* ---- 2. 작업조건 ---- */
  function setAB(k: string, which: 0 | 1, v: number) {
    setAb((m) => {
      const cur: [number, number] = m[k] ? [...m[k]] as [number, number] : [3, 3]
      cur[which] = v
      return { ...m, [k]: cur }
    })
  }

  /* ---- 3. 사진 ---- */
  function addShots(k: string, files: FileList | null) {
    if (!files || !files.length) return
    for (const f of Array.from(files)) {
      const reader = new FileReader()
      reader.onload = () => {
        // [106] 사진을 긴 변 900px JPEG로 축소 저장 — 초안(localStorage)에 이미지가 보존되어
        // 새로고침 후에도 화면·보고서 인쇄에 사진이 그대로 나옴 (원본 업로드는 백엔드 연동 시)
        const img = new Image()
        img.onload = () => {
          const scale = Math.min(1, 900 / Math.max(img.width, img.height))
          const cv = document.createElement('canvas')
          cv.width = Math.max(1, Math.round(img.width * scale))
          cv.height = Math.max(1, Math.round(img.height * scale))
          cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height)
          const url = cv.toDataURL('image/jpeg', 0.72)
          setShots((m) => ({ ...m, [k]: [...(m[k] || []), { name: f.name, url }] }))
        }
        img.onerror = () => {
          setShots((m) => ({ ...m, [k]: [...(m[k] || []), { name: f.name, url: String(reader.result) }] }))
        }
        img.src = String(reader.result)
      }
      reader.readAsDataURL(f)
    }
  }
  function removeShot(k: string, i: number) {
    setShots((m) => ({ ...m, [k]: (m[k] || []).filter((_, j) => j !== i) }))
  }
  // [094] 사진별 설명 문구 입력
  function setShotCap(k: string, i: number, cap: string) {
    setShots((m) => ({ ...m, [k]: (m[k] || []).map((s, j) => (j === i ? { ...s, cap } : s)) }))
  }
  // [095] 작업별 사진·설명 세트 수 (기본 1세트, [+ 세트 추가]로 증가)
  const [cutN, setCutN] = useState<Record<string, number>>({})
  // [094] 유해위험요인 '기타' 직접 입력 — 입력값을 해당 작업의 선택 목록에 추가(선택 상태로)
  const [hzInput, setHzInput] = useState<Record<string, string>>({})
  function addCustomHz(k: string) {
    const v = (hzInput[k] || '').trim()
    if (!v) return
    setHz((m) => { const set = new Set(m[k] || []); set.add(v); return { ...m, [k]: [...set] } })
    setHzInput((m) => ({ ...m, [k]: '' }))
  }
  function toggleHz(k: string, h: string) {
    setHz((m) => {
      const set = new Set(m[k] || [])
      if (set.has(h)) set.delete(h); else set.add(h)
      return { ...m, [k]: [...set] }
    })
  }

  /* ---- 4. 증상조사표 ---- */
  function openForm(i: number) {
    const p = roster[i]
    if (!p) return
    let f = p.form
    if (!f) {
      f = { pain: p.res ? (p.res.some((r) => r !== '정상') ? 2 : 1) : 0, parts: {} }
      // OMR / 기존 응답 복원 (프로토타입 openSurveyForm)
      if (p.detail) {
        BODY.forEach((b, j) => {
          const d = p.detail![j]
          if (d && d !== '—') {
            const m = d.match(/기간(\d).*강도(\d).*빈도(\d)/)
            if (m) f!.parts[b] = { q1: 3, q2: +m[1], q3: +m[2], q4: +m[3], q5: 2, q6: 1 }
          }
        })
      }
    }
    setForm(clone(f))
    setFormIdx(i)
  }

  function closeForm(temp?: boolean) {
    if (form && formIdx >= 0) {
      setRoster((rs) => rs
        .map((p, i) => (i === formIdx ? { ...p, form: form, st: temp && p.st === 'todo' ? 'doing' : p.st } : p))
        .filter((p, i) => !(i === formIdx && !p.n.trim()))) // [098] 성명 없이 닫으면 (신규 추가 취소로 보고) 행 제거
    }
    setFormIdx(-1); setForm(null)
  }

  function completeForm() {
    if (!form || formIdx < 0) return
    const res: Judgment[] = BODY.map((b) => (form.pain === 2 ? judge(form.parts[b]) : '정상'))
    const detail = BODY.map((b) => {
      const a = form.parts[b]
      return form.pain === 2 && a && a.q2 && a.q3 && a.q4 ? `기간${a.q2}·강도${a.q3}·빈도${a.q4}` : '—'
    })
    setRoster((rs) => rs.map((p, i) =>
      i === formIdx ? { ...p, form, res, detail, st: 'done', via: p.via === 'non' ? 'mob' : p.via } : p))
    setFormIdx(-1); setForm(null)
  }

  useEffect(() => {
    if (formIdx < 0) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeForm() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formIdx])

  function addPerson() {
    const n = apName.trim()
    if (!n) return
    setRoster((rs) => [...rs, { n, a: +apAge || 0, g: apG, d: apDept.trim() || '—', via: 'non', st: 'todo', res: null, detail: null }])
    setApName(''); setApAge(''); setApDept('')
  }

  // [098] [+ 추가] → 빈 종사자 행 생성 후 곧바로 조사표 모달 오픈 (기본 정보는 모달 Ⅰ부에서 기입)
  function addPersonViaForm() {
    const idx = roster.length
    setRoster((rs) => [...rs, { n: '', a: 0, g: '여', d: '', via: 'non', st: 'todo', res: null, detail: null }])
    setForm({ pain: 0, parts: {} })
    setFormIdx(idx)
  }
  // [098] 조사표 모달 Ⅰ부 기본 정보 → 명단 행에 즉시 반영
  function patchPerson(patch: Partial<Person>) {
    if (formIdx < 0) return
    setRoster((rs) => rs.map((p, i) => (i === formIdx ? { ...p, ...patch } : p)))
  }

  // 스캔 파일 → base64 (10MB 제한, 초과·실패 시 undefined = 파일명 메타만 전송)
  async function fileB64(f: File): Promise<string | undefined> {
    if (f.size > 10 * 1024 * 1024) return undefined
    try {
      const url = await new Promise<string>((res, rej) => {
        const r = new FileReader()
        r.onload = () => res(String(r.result))
        r.onerror = () => rej(r.error)
        r.readAsDataURL(f)
      })
      return url.split(',')[1]
    } catch { return undefined }
  }

  async function omrUploadAll(files: FileList | null) {
    if (!files || !files.length) return
    const add: Person[] = await Promise.all(Array.from(files).map(async (f) => ({
      n: f.name.replace(/\.[^.]+$/, ''), a: 0, g: '—', d: '종이 제출', via: 'omr' as Via, st: 'review' as PStat,
      res: null, detail: null, omrFile: f.name, omrB64: await fileB64(f),
    })))
    setRoster((rs) => [...rs, ...add])
    setToolMsg(`종이 스캔 ${add.length}건 업로드 — 제출 시 서버 OMR 인식 후 검수/자동확정됩니다.`)
  }

  async function omrUploadFor(i: number, files: FileList | null) {
    if (!files || !files.length) return
    const f = files[0]
    const b64 = await fileB64(f)
    setRoster((rs) => rs.map((p, j) => (j === i ? { ...p, via: 'omr', st: 'review', omrFile: f.name, omrB64: b64 } : p)))
    setToolMsg(`${roster[i]?.n} 종이 스캔 업로드 — 제출 시 서버 OMR 인식 후 검수/자동확정됩니다.`)
  }

  // 인쇄용 OMR 백지 양식(PNG) — api.ts는 JSON 전용이라 토큰 실어 자체 fetch → 다운로드.
  async function downloadOmrForm() {
    try {
      const res = await fetch('/api/v1/musculo/omr-form', {
        headers: { Authorization: `Bearer ${getToken()}`, 'ngrok-skip-browser-warning': 'true' },
      })
      if (!res.ok) throw new Error(String(res.status))
      const u = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = u; a.download = 'musculo_omr_form.png'; a.click()
      URL.revokeObjectURL(u)
    } catch { setToolMsg('OMR 양식 다운로드 실패 — 로그인 상태를 확인하세요.') }
  }

  const done = roster.filter((p) => p.st === 'done').length
  const review = roster.filter((p) => p.st === 'review').length
  const mob = roster.filter((p) => p.via === 'mob' && p.st !== 'todo').length
  const omrN = roster.filter((p) => p.via === 'omr').length
  const painN = roster.filter((p) => overall(p.res) === '통증호소자').length
  const mgmtN = roster.filter((p) => overall(p.res) === '관리대상자').length

  // 증상조사표 통계 뷰 입력 — roster(Person) → 통계 엔진 Worker[]로 변환.
  //  · 부위 라벨(BODY)과 통계 엔진 부위(STAT_PARTS)는 인덱스로 정렬(라벨 표기 미세 차이 무시).
  //  · 통증 있음(pain===2)인 응답만 부위별 통증기간(q2)·강도(q3)·빈도(q4)를 매핑 — 미리보기 판정과 동일.
  const statWorkers = useMemo<StatWorker[]>(() => roster.map((p, i) => {
    const parts: Partial<Record<PartKey, { duration?: number; intensity?: number; frequency?: number }>> = {}
    const src = p.form && p.form.pain === 2 ? p.form.parts : undefined
    if (src) {
      BODY.forEach((label, j) => {
        const a = src[label]
        const key = STAT_PARTS[j]?.key
        if (a && key) parts[key] = { duration: a.q2 || undefined, intensity: a.q3 || undefined, frequency: a.q4 || undefined }
      })
    }
    return {
      id: `r-${i}`,
      name: p.n,
      age: Number(p.a) || undefined,
      sex: p.g === '남' ? 1 : p.g === '여' ? 2 : undefined,
      dept: p.d,
      parts,
    }
  }), [roster])

  /* ---- 5. 공단 엑셀 CSV ---- */
  function exportCsv() {
    const headers = ['성명', '연령', '성별(남1/여2)', '부서·작업']
    let col = 19 // T
    for (const b of BODY) {
      const qs = NO_SIDE.includes(b) ? [2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6]
      for (const q of qs) { headers.push(`${colName(col)} ${b} ${q}번`); col++ }
    }
    for (const b of BODY) headers.push(`판정-${b}`)
    headers.push('판정-전체')
    const rows = roster
      .filter((p) => p.st === 'done' && p.form)
      .map((p) => {
        const f = p.form!
        const marks = buildMarks(f)
        const per: Judgment[] = BODY.map((b) => (f.pain === 2 ? judge(f.parts[b]) : '정상'))
        return [p.n, p.a, p.g === '남' ? 1 : 2, p.d, ...marks, ...per, overall(per) || '정상']
      })
    downloadCsv(`안전보건공단_증상조사표_${schoolName}`, headers, rows)
  }

  // 원본 공단 양식(.xlsx) 내려받기 — 판정·통계 자동 계산본. 구 「증상조사표 엑셀」 페이지의 downloadExcel 이관.
  // api.ts는 JSON 전용이라 바이너리는 토큰 실어 직접 fetch → blob 다운로드. 4단계 응답에서 만든 statWorkers 사용.
  async function downloadKoshaXlsx() {
    if (!sid || xlsxBusy) return
    setXlsxBusy(true); setXlsxMsg('')
    const schoolNm = schools.find((s) => s.id === sid)?.name || ''
    try {
      const res = await fetch('/api/v1/musculo/symptom-export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getToken()}`,
          'ngrok-skip-browser-warning': 'true',
        },
        body: JSON.stringify({
          school_name: schoolNm, workers: statWorkers,
          cur_thresh: DEFAULT_CUR_THRESH, prev_thresh: DEFAULT_PREV_THRESH,
        }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = `${schoolNm || '근골격계'}_증상조사표_공단양식.xlsx`
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 4000)
      setXlsxMsg('공단 원본양식(xlsx)을 내려받았습니다 — 열면 판정·통계가 자동 계산됩니다.')
    } catch (e) {
      setXlsxMsg(e instanceof Error ? '공단 양식 내보내기 실패: ' + e.message : '공단 양식 내보내기 실패')
    } finally {
      setXlsxBusy(false)
    }
  }

  /* ---- 6. 개선계획서 ---- */
  // [230][233] 개선대상 = 공정별로 점검자가 고른 작업 — 급식(조리)은 2개 이상, 시설·미화·통학·당직은 1개 이상(최대 제한 없음).
  //       고르기 전에는 총점(A×B)이 높은 순으로 최소 개수만큼 미리 골라 둔다(같은 점수면 위쪽 작업 먼저).
  //       현장앱 work_condition_screen.dart _targets 도 같은 규칙으로 맞춰야 함
  const minOf = (p: PartDef) => (p.api === 'catering' || p.key === '급식' ? 2 : 1)
  const scoredOf = (p: PartDef) => p.jobs.map((j, i) => {
    const k = `${p.key}-${j}`
    const [A, Bv] = ab[k] || [3, 3]
    return { k, job: j, t: A * Bv, i }
  })
  const pickOf = (p: PartDef): string[] => {
    const valid = new Set(p.jobs.map((j) => `${p.key}-${j}`))
    const saved = (tiePick[p.key] ?? []).filter((k) => valid.has(k))
    const order = [...scoredOf(p)].sort((a, b) => b.t - a.t || a.i - b.i).map((x) => x.k)
    const base = tiePick[p.key] ? saved : []
    // 최소 개수보다 적으면 총점 높은 순으로 채움
    for (const k of order) { if (base.length >= minOf(p)) break; if (!base.includes(k)) base.push(k) }
    return base
  }
  const improveTargets = new Set(activeParts.flatMap((p) => pickOf(p)))
  function togglePick(p: PartDef, k: string) {
    const cur = pickOf(p)
    if (cur.includes(k) && cur.length <= Math.min(minOf(p), p.jobs.length)) {
      window.alert(`${p.name}은(는) 최소 ${minOf(p)}개를 골라야 합니다.`)
      return
    }
    setTiePick((m) => ({ ...m, [p.key]: cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k] }))
  }

  function autoPlan() {
    const out: PlanRow[] = []
    for (const p of activeParts) {
      for (const j of p.jobs) {
        const k = `${p.key}-${j}`
        const [A, Bv] = ab[k] || [3, 3]
        const t = A * Bv
        if (improveTargets.has(k)) {
          out.push({
            src: '작업조건', part: p.name, target: j,
            problem: `작업부하 총점 ${t}점 (부하 ${A} × 빈도 ${Bv})` + ((hz[k] || []).length ? ` · ${(hz[k] || []).join(', ')}` : ''),
            measure: '', due: '', owner: '',
          })
        }
      }
    }
    roster.forEach((person) => {
      if (overall(person.res) !== '통증호소자') return
      const bodies = (person.res || []).map((r, i) => (r === '통증호소자' ? BODY[i] : null)).filter(Boolean).join(', ')
      out.push({ src: '증상조사', part: person.d, target: person.n, problem: `통증호소자 — ${bodies}`, measure: '', due: '', owner: '' })
    })
    setPlan(out)
  }
  function setPlanCell(i: number, key: keyof PlanRow, v: string) {
    setPlan((rows) => rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)))
  }

  /* ---- 7. 백엔드 제출 ---- */
  async function submitReport() {
    if (!sid || submitting) return
    setSubmitting(true)
    const log: string[] = []
    const push = (m: string) => { log.push(m); setSubLog([...log]) }
    try {
      const created = await api<{ id: string }>('/musculo', { method: 'POST', body: JSON.stringify({ school_id: sid }) })
      const mid = created?.id || ''
      setSurveyId(mid)
      push(`✓ 근골격계 조사 생성 — ${mid.slice(0, 8)}`)

      // 1~11호 부담작업 판정 (파트별)
      for (const p of parts) {
        const flags = chk[p.key] || []
        if (!flags.some(Boolean)) continue
        if (!p.api) { push(`· ${p.name}: 추가 파트는 표준 공정이 아니어서 로컬 보관(파사드)됩니다`); continue }
        const clauses: Record<string, boolean> = {}
        HO.forEach(([n], i) => { clauses[String(n)] = !!flags[i] })
        const r = await api<{ has_burden: boolean; burden_clauses: number[] }>(`/musculo/${mid}/burden`, {
          method: 'POST', body: JSON.stringify({ process: p.api, clauses }),
        })
        push(`✓ 부담작업 판정 ${p.name} — ${r.burden_clauses.map((c) => c + '호').join(', ') || '해당 없음'}`)
      }

      // 작업조건 조사 (작업부하×빈도)
      for (const p of activeParts) {
        if (!p.api) continue
        for (const j of p.jobs) {
          const k = `${p.key}-${j}`
          const [A, Bv] = ab[k] || [3, 3]
          const r = await api<{ id: string; score: number }>(`/musculo/${mid}/basic-survey`, {
            method: 'POST', body: JSON.stringify({ process: p.api, workload: A, frequency: Bv }),
          })
          push(`✓ 작업조건 ${p.name} · ${j} — 총점 ${r.score}`)
        }
      }

      // 증상조사표
      for (const person of roster) {
        if (person.st === 'done' && person.form) {
          const r = await api<{ id: string; review_status: string }>(`/musculo/${mid}/sheets`, {
            method: 'POST',
            body: JSON.stringify({ person_name: person.n, image_ref: '', marks: buildMarks(person.form), confidence: 1 }),
          })
          push(`✓ 증상조사표 ${person.n} — ${r.review_status === 'auto' ? '자동 확정' : r.review_status}`)
        } else if (person.st === 'review') {
          if (person.omrB64) {
            // 스캔 원본이 있으면 서버 OMR 인식(피듀셜 정합+채움비율) → 자동확정/검수
            const r = await api<{ review_status: string; needs_review: boolean; confidence: number }>(
              `/musculo/${mid}/sheets/omr`, {
                method: 'POST',
                body: JSON.stringify({ person_name: person.n, image_b64: person.omrB64 }),
              })
            push(r.review_status === 'auto'
              ? `✓ 증상조사표(OMR 인식) ${person.n} — 자동 확정 (신뢰도 ${Math.round(r.confidence * 100)}%)`
              : `✓ 증상조사표(OMR 인식) ${person.n} — 검수 대기 큐 등록`)
          } else {
            await api(`/musculo/${mid}/sheets`, {
              method: 'POST',
              body: JSON.stringify({
                person_name: person.n, image_ref: person.omrFile || '',
                marks: Array(MARKS_LEN).fill(null), confidence: 0.5,
              }),
            })
            push(`✓ 증상조사표(종이 OMR) ${person.n} — 검수 대기 큐 등록`)
          }
        }
      }

      push('완료 — 유해위험요인 사진(파일명 메타)·개선계획서는 전용 API가 없어 localStorage에 보존됩니다(파사드).')
    } catch (e) {
      push('✕ 오류: ' + (e instanceof Error ? e.message : '제출 실패'))
    } finally {
      setSubmitting(false)
    }
  }

  /* ---- 모달 전체 판정 ---- */
  const picked = form ? Object.keys(form.parts) : []
  const modalOver: Judgment = form && form.pain === 2 && picked.length
    ? (picked.map((b) => judge(form.parts[b])).includes('통증호소자')
      ? '통증호소자'
      : picked.map((b) => judge(form.parts[b])).includes('관리대상자') ? '관리대상자' : '정상')
    : '정상'
  const formPerson = formIdx >= 0 ? roster[formIdx] : null

  /* ===================== 렌더 ===================== */
  return (
    <div className="page rv">
      <div className="breadcrumb"><Link to="/">홈</Link> / <Link to="/musculo">근골격계 부담작업</Link> / <b>유해요인조사 보고서</b></div>

      {/* ---- 보고서 헤더 ---- */}
      <div className="mur-rephead">
        <div className="mur-reptop">
          <div>
            <h1><Activity size={18} style={{ verticalAlign: -3, marginRight: 6 }} />근골격계 유해요인조사 보고서</h1>
            <div className="mur-sy">1호~11호 부담작업 판정 → 해당 작업만 작업조건조사·사진·증상조사로 이어집니다</div>
          </div>
          <div className="mur-repacts">
            <button className="btn btn-ghost" onClick={saveDraft}><Save size={15} /> 임시저장{savedAt ? ` (${savedAt})` : ''}</button>
            {/* [105][106] 위험성평가와 동일 — [보고서 출력] 단일 버튼 (제출 버튼 제거, submitReport 로직은 잔존) */}
            <button className="btn btn-primary" onClick={() => setPrintOpen(true)} disabled={!sid}>
              <Printer size={15} /> 보고서 출력
            </button>
          </div>
        </div>
        <div className="mur-meta">
          <div className="m">
            <div className="k">사업장명 (학교)</div>
            <select className="select" value={sid} onChange={(e) => setSp({ school: e.target.value })}>
              {schools.length === 0 && <option value="">학교 없음</option>}
              {schools.map((s) => <option key={s.id} value={s.id}>{schoolLabel(s.name, s.id)}</option>)}
            </select>
          </div>
          <div className="m">
            <div className="k">조사일</div>
            <input className="select" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="m"><div className="k">조사자</div><div className="v">한국산업안전협회</div></div>
          <div className="m"><div className="k">부서명</div><div className="v">공정별 조사</div></div>
          {/* [102] 조사 주기 3년 1회 → 1년 1회 정정 */}
          <div className="m"><div className="k">조사 주기</div><div className="v">1년 1회 <small>· 8월 착수 → 10월 제출</small></div></div>
        </div>
        {/* [101] 제출 진행 로그 — 구 7단계에서 이동 (상단 [보고서 제출] 클릭 시 표시) */}
        {subLog.length > 0 && (
          <div className="mur-sublog">
            {subLog.map((m, i) => (
              <div key={i} className={m.startsWith('✓') ? 'ok' : m.startsWith('✕') ? 'err' : ''}>{m}</div>
            ))}
          </div>
        )}
      </div>

      {/* ---- 단계 탭 (구 목차 앵커 → 선택 섹션만 표시) [089] ---- */}
      <div className="mur-toc">
        {['부담작업 체크리스트', '작업조건 조사', '유해위험요인 사진', '증상 조사표', '공단 엑셀 미리보기', '작업환경 개선계획서'].map((label, i) => (
          <button key={label} type="button" className={step === i + 1 ? 'on' : ''} onClick={() => goStep(i + 1)}>
            <span className="n">{i + 1}</span>{label}
          </button>
        ))}
      </div>

      {/* ---- 1. 부담작업 체크리스트 ---- */}
      <div className="mur-sec" id="mur-s1" style={{ display: step === 1 ? undefined : 'none' }}>
        <div className="mur-ch">
          <span className="num">1</span><h3>근골격계부담작업 체크리스트</h3>
          <div className="r">칸을 눌러 <b style={{ color: 'var(--red-ink)' }}>O</b> / <b>X</b> 를 전환합니다</div>
        </div>
        <div className="mur-hochk">
          <table className="mur-ho">
            <thead>
              <tr>
                <th className="lead">파트 \ 부담작업</th>
                {HO.map(([n, d]) => (
                  <th key={n}><div className="hoho">{n}호</div><div className="hodesc"><B s={d} /></div></th>
                ))}
              </tr>
            </thead>
            <tbody>
              {parts.map((p) => (
                <tr key={p.key}>
                  <td className="pt">
                    {p.name}
                    <em>{p.jobs.length}개 작업{p.custom ? ' · 추가 파트' : ''}</em>
                    {p.custom && (
                      <button className="mur-btn-sm" style={{ marginTop: 5 }} onClick={() => removePart(p.key)}><X size={11} /> 삭제</button>
                    )}
                  </td>
                  {HO.map(([n], i) => {
                    const on = (chk[p.key] || [])[i]
                    return (
                      <td key={n}>
                        <div className={'mur-cellho' + (on ? ' on' : '')} onClick={() => toggleHo(p.key, i)}>{on ? 'O' : 'X'}</div>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mur-note">2시간 이상이더라도 작업기간이 <b>1년 60일 이상</b>이 아니면 부담작업에 해당하지 않습니다.</div>
        <div className="mur-hosum">
          {parts.map((p) => {
            const hits = (chk[p.key] || []).map((v, i) => (v ? HO[i][0] + '호' : null)).filter(Boolean)
            return hits.length
              ? <span key={p.key} className="mur-hs hit">{p.name} · 부담작업 해당 ({hits.join(', ')}) — 작업조건 조사 대상</span>
              : <span key={p.key} className="mur-hs miss">{p.name} · 해당 없음</span>
          })}
        </div>
        {/* 파트가 없는 학교(기관)도 파트 추가 가능 — 0709 회의 결정 */}
        <div className="mur-addpart">
          <span className="lb">파트 추가</span>
          <input placeholder="파트명 (예: 과학실 관리)" value={npName} onChange={(e) => setNpName(e.target.value)} />
          <input className="jobs" placeholder="작업 목록 — 쉼표로 구분 (예: 약품 정리, 기자재 운반)" value={npJobs} onChange={(e) => setNpJobs(e.target.value)} />
          <button className="mur-btn-sm pri" onClick={addPart}><Plus size={12} /> 추가</button>
          <span className="mur-note" style={{ margin: 0 }}>표준 5개 파트가 없는 기관도 파트를 추가해 조사할 수 있습니다.</span>
        </div>

        {/* [090] 다음 버튼 — 섹션 카드 내부 하단 (위험성평가와 동일) */}
        <div style={{ display: 'flex', marginTop: 14 }}>
          <button className="btn" style={{ marginLeft: 'auto', fontWeight: 800 }} onClick={() => goStep(2)}>다음 →</button>
        </div>
      </div>

      {/* ---- 2. 작업조건 조사 ---- */}
      <div className="mur-sec" id="mur-s2" style={{ display: step === 2 ? undefined : 'none' }}>
        <div className="mur-ch">
          <span className="num">2</span><h3>작업조건 조사</h3>
          <div className="r">2단계 · 작업별 작업부하 및 작업빈도 (근로자 면담) · 개선계획서 작성 대상은 6단계에서 고름(급식 2개 이상·그 외 1개 이상)</div>
        </div>
        <div className="mur-scale">
          <table>
            <thead><tr><th colSpan={2}>작업 부하 (A)</th></tr></thead>
            <tbody>
              {SCALE_A_FULL.map((l, i) => <tr key={l}><td>{l}</td><td className="sc">{i + 1}</td></tr>)}
            </tbody>
          </table>
          <table>
            <thead><tr><th colSpan={2}>작업 빈도 (B)</th></tr></thead>
            <tbody>
              {SCALE_B_FULL.map((l, i) => <tr key={l}><td>{l}</td><td className="sc">{i + 1}</td></tr>)}
            </tbody>
          </table>
        </div>
        <table className="mur-wtab">
          <thead>
            <tr>
              <th style={{ width: 190 }}>작업내용</th>
              <th className="c" style={{ width: 180 }}>작업 부하 (A)</th>
              <th className="c" style={{ width: 180 }}>작업 빈도 (B)</th>
              <th className="c" style={{ width: 120 }}>총점 (A×B)</th>
              <th>비고</th>
            </tr>
          </thead>
          <tbody>
            {activeParts.length === 0 && (
              <tr><td colSpan={5}><div className="mur-noitem">1호~11호에 체크된 파트가 없습니다. 체크리스트에서 먼저 판정하세요.</div></td></tr>
            )}
            {activeParts.map((p) => {
              const hits = (chk[p.key] || []).map((v, i) => (v ? HO[i][0] + '호' : null)).filter(Boolean).join(', ')
              return [
                <tr key={p.key + '-grp'}><td className="grp" colSpan={5}>{p.name} — 부담작업 {hits}</td></tr>,
                ...p.jobs.map((j) => {
                  const k = `${p.key}-${j}`
                  const [A, Bv] = ab[k] || [3, 3]
                  const t = A * Bv
                  const cls = improveTargets.has(k) ? 'hi' : t >= 6 ? 'mid' : 'lo'
                  return (
                    <tr key={k}>
                      <td style={{ paddingLeft: 22 }}>{j}</td>
                      <td className="c">
                        <select value={A} onChange={(e) => setAB(k, 0, +e.target.value)}>
                          {OPT_A.map((l, i) => <option key={l} value={i + 1}>{i + 1} · {l}</option>)}
                        </select>
                      </td>
                      <td className="c">
                        <select value={Bv} onChange={(e) => setAB(k, 1, +e.target.value)}>
                          {OPT_B.map((l, i) => <option key={l} value={i + 1}>{i + 1} · {l}</option>)}
                        </select>
                      </td>
                      <td className="c"><span className={'mur-score ' + cls}>{t}</span></td>
                      <td style={{ color: 'var(--muted)', fontSize: 11 }}>{improveTargets.has(k) ? '개선계획서 작성 대상' : t >= 6 ? '경과 관찰' : '—'}</td>
                    </tr>
                  )
                }),
              ]
            })}
          </tbody>
        </table>

        {/* [090] 다음 버튼 — 섹션 카드 내부 하단 (위험성평가와 동일) */}
        <div style={{ display: 'flex', marginTop: 14 }}>
          <button className="btn" style={{ marginLeft: 'auto', fontWeight: 800 }} onClick={() => goStep(3)}>다음 →</button>
        </div>
      </div>

      {/* ---- 3. 유해위험요인 사진 ---- */}
      <div className="mur-sec" id="mur-s3" style={{ display: step === 3 ? undefined : 'none' }}>
        <div className="mur-ch">
          <span className="num">3</span><h3>부담작업 유해위험요인 사진</h3>
          <div className="r">부담작업으로 판정된 작업만 표시됩니다 <span className="mur-facade">사진은 파일명 메타만 서버 전송</span></div>
        </div>
        <div className="mur-modelrule">
          <b>사진은 한 장이 아닌 여러 장</b> 첨부할 수 있습니다. 촬영 컷 수 기준 — 조사 인원 <b>5명 이하 1컷</b> ·
          <b> 6~10명 2컷</b> · <b>11~15명 3컷</b> (필요 시 추가 촬영 가능).
        </div>
        {activeParts.length === 0 && <div className="mur-noitem">부담작업으로 판정된 작업이 없습니다.</div>}
        {activeParts.map((p) => (
          <div key={p.key}>
            <div className="mur-riskgrp">{p.name}</div>
            {p.jobs.map((j) => {
              const k = `${p.key}-${j}`
              const nSets = cutN[k] ?? 1
              return (
                <div className="mur-riskrow" key={k}>
                  <div className="wn">{j}</div>
                  <div>
                    {/* [095][096] 사진·설명·유해위험요인 세트 — [+ 세트 추가]마다 사진/설명과 유해위험요인 패널이 한 묶음으로 생김 */}
                    {Array.from({ length: nSets }, (_, c) => {
                      const kc = c === 0 ? k : `${k}#${c}`
                      const list = shots[kc] || []
                      const on = hz[kc] || []
                      const inputId = 'mur-file-' + kc
                      return (
                        <div className="mur-cutset" key={kc}>
                          <div>
                            <div className="mur-shots">
                              {list.map((s, i) => (
                                /* [094] 사진마다 개별 설명 입력칸 */
                                <div className="mur-shotwrap" key={i}>
                                  <div className={'mur-shot' + (s.url ? '' : ' meta')}>
                                    {s.url ? <img src={s.url} alt={s.name} /> : <span>{s.name}</span>}
                                    {s.url && <span className="nm">{s.name}</span>}
                                    <button className="x" onClick={() => removeShot(kc, i)} title="삭제">×</button>
                                  </div>
                                  <input className="mur-shotcap" placeholder="사진 설명" value={s.cap || ''}
                                    onChange={(e) => setShotCap(kc, i, e.target.value)} />
                                </div>
                              ))}
                              <label className="mur-addshot" htmlFor={inputId} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                                <Camera size={13} /> 사진 추가
                              </label>
                              <input id={inputId} type="file" accept="image/*" multiple style={{ display: 'none' }}
                                onChange={(e) => { addShots(kc, e.target.files); e.target.value = '' }} />
                            </div>
                            <textarea className="mur-cap" placeholder="작업 설명 (예: 국솥 앞 서서 젓기, 1회 15분)"
                              value={caps[kc] || ''} onChange={(e) => setCaps((m) => ({ ...m, [kc]: e.target.value }))} />
                          </div>
                          <div>
                            <div className="mur-hazlab">유해위험요인 (복수 선택)</div>
                            <div className="mur-hazchips">
                              {/* [094] 기본 목록 + 이 세트에 직접 추가한 기타 요인 칩 */}
                              {[...HAZ, ...on.filter((h) => !HAZ.includes(h))].map((h) => (
                                <button key={h} className={'mur-hz' + (on.includes(h) ? ' on' : '')} onClick={() => toggleHz(kc, h)}>{h}</button>
                              ))}
                            </div>
                            <div className="mur-hazadd">
                              <input placeholder="기타 요인 직접 입력 (예: 진동)" value={hzInput[kc] || ''}
                                onChange={(e) => setHzInput((m) => ({ ...m, [kc]: e.target.value }))}
                                onKeyDown={(e) => { if (e.key === 'Enter') addCustomHz(kc) }} />
                              <button className="mur-btn-sm" onClick={() => addCustomHz(kc)}>+ 추가</button>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                    <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                      <button className="mur-btn-sm" onClick={() => setCutN((m) => ({ ...m, [k]: (m[k] ?? 1) + 1 }))}>
                        <Plus size={12} /> 사진·설명 세트 추가
                      </button>
                      {nSets > 1 && (
                        <button className="mur-btn-sm" onClick={() => {
                          const last = `${k}#${nSets - 1}`
                          setShots((m) => { const n = { ...m }; delete n[last]; return n })
                          setCaps((m) => { const n = { ...m }; delete n[last]; return n })
                          setHz((m) => { const n = { ...m }; delete n[last]; return n })
                          setHzInput((m) => { const n = { ...m }; delete n[last]; return n })
                          setCutN((m) => ({ ...m, [k]: nSets - 1 }))
                        }}>
                          <X size={12} /> 마지막 세트 삭제
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ))}

        {/* [090] 다음 버튼 — 섹션 카드 내부 하단 (위험성평가와 동일) */}
        <div style={{ display: 'flex', marginTop: 14 }}>
          <button className="btn" style={{ marginLeft: 'auto', fontWeight: 800 }} onClick={() => goStep(4)}>다음 →</button>
        </div>
      </div>

      {/* ---- 4. 증상 조사표 ---- */}
      <div className="mur-sec" id="mur-s4" style={{ display: step === 4 ? undefined : 'none' }}>
        <div className="mur-ch">
          <span className="num">4</span><h3>근골격계질환 증상 조사표</h3>
          <div className="r">부담작업 여부와 무관하게 <b>전 종사자</b>가 작성</div>
        </div>

        {/* [092] 통계 카드 5종(작성 완료~통증호소자)·[조사표 링크 일괄 발송]·[종이 스캔 업로드(OMR)] 버튼 제거 —
            개인별 행의 조사표 작성·스캔 업로드는 유지. 구 JSX는 이 주석 자리에 복원 가능 */}
        <div className="mur-svtools">
          {/* [100] 엑셀 내보내기 버튼은 5단계(공단 엑셀 미리보기)로 이동 */}
          <div className="sp">전 종사자 {roster.length}명 · 미제출 {roster.filter((p) => p.st === 'todo').length}명</div>
        </div>
        {toolMsg && <div className="mur-note" style={{ marginBottom: 10 }}>{toolMsg}</div>}

        <table className="mur-roster">
          <thead>
            <tr>
              <th className="c" style={{ width: 40 }}>#</th>
              <th style={{ width: 130 }}>성명</th>
              <th className="c" style={{ width: 56 }}>연령</th>
              <th className="c" style={{ width: 56 }}>성별</th>
              <th style={{ width: 160 }}>부서 · 작업</th>
              <th className="c" style={{ width: 100 }}>작성 방식</th>
              <th className="c" style={{ width: 110 }}>상태</th>
              <th className="c" style={{ width: 100 }}>전체 판정</th>
              <th style={{ width: 100 }}></th>
            </tr>
          </thead>
          <tbody>
            {roster.map((p, i) => {
              const ov = overall(p.res)
              const rows = [
                <tr key={'r' + i} className={'row' + (syOpen === i ? ' open' : '')}
                  onClick={() => setSyOpen(syOpen === i ? -1 : i)}>
                  <td className="c" style={{ color: 'var(--muted)' }}>{i + 1}</td>
                  <td className="who">{p.n}</td>
                  <td className="c">{p.a || '—'}</td>
                  <td className="c">{p.g}</td>
                  <td style={{ color: 'var(--ink-2)' }}>{p.d}</td>
                  <td className="c"><span className={'mur-via ' + VIA[p.via][0]}>{VIA[p.via][1]}</span></td>
                  <td className="c"><span className={'pillx ' + ST[p.st][0]}>{ST[p.st][1]}</span></td>
                  <td className="c">{ov ? <span className={'mur-jd ' + JD[ov]}>{ov}</span> : <span className="mur-jd no">—</span>}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button className="mur-btn-sm" onClick={(e) => { e.stopPropagation(); openForm(i) }}>
                      {p.st === 'todo' ? '조사표 작성' : p.st === 'review' ? '인식값 검수' : '조사표 열기'}
                    </button>
                  </td>
                </tr>,
              ]
              if (syOpen === i) {
                rows.push(
                  <tr key={'d' + i} className="mur-detail">
                    <td colSpan={9}>
                      {p.st === 'review' && (
                        <div className="mur-omrbox">
                          <b>종이 OMR 스캔본에서 값을 추출했습니다.</b>{' '}
                          {p.res
                            ? <>Ⅱ부 3번(통증강도) 문항의 마킹이 흐려 확인이 필요합니다. 인식률 <b>94%</b></>
                            : <>OMR 인식값 대기 중 — 보고서 제출 시 검수 큐로 전송됩니다. {p.omrFile ? <>(파일 {p.omrFile})</> : null}</>}
                        </div>
                      )}
                      {p.res ? (
                        <>
                          <div className="mur-bodygrid">
                            {BODY.map((b, j) => {
                              const r = p.res![j]
                              const c = JD[r]
                              return (
                                <div className={'mur-bp' + (c === 'ok' ? '' : ' ' + c)} key={b}>
                                  <div className="t">{b}</div>
                                  <div className="s" style={{ fontWeight: 700, color: c === 'ok' ? 'var(--muted)' : c === 'mg' ? 'var(--amber-ink)' : 'var(--red-ink)' }}>{r}</div>
                                  <div className="s">{p.detail ? p.detail[j] : '—'}</div>
                                </div>
                              )
                            })}
                          </div>
                          <div className="mur-note" style={{ margin: 0 }}>기간=2번 · 강도=3번 · 빈도=4번 · 엑셀 <b>T~BA</b> 열에 숫자 그대로 기입됩니다.</div>
                        </>
                      ) : p.st === 'doing' ? (
                        <div className="mur-note" style={{ margin: 0 }}>작성 중입니다. 오른쪽 [조사표 열기]로 이어서 작성하세요.</div>
                      ) : (
                        /* [099] 중복 버튼(조사표 작성)·링크 발송 제거, 종이 스캔 업로드는 조사표 모달 안으로 이동 */
                        <div className="mur-note" style={{ margin: 0 }}>오른쪽 [조사표 작성]으로 응답을 입력하세요. 종이 제출분은 조사표를 연 뒤 [종이 스캔 업로드]로 올리면 됩니다.</div>
                      )}
                    </td>
                  </tr>,
                )
              }
              return rows
            })}
            {roster.length === 0 && (
              <tr>
                <td colSpan={9}>
                  <div className="tstate">
                    등록된 현업종사자가 없습니다. 학교 상세의 「종사자 편집」에서 파트별 인원을 등록하면 명단이 생성됩니다.
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>

        {/* [098] 입력칸 나열형 종사자 추가 → 좌측 [+ 추가] 버튼 하나로 대체. 누르면 조사표 작성 모달이 열리고 Ⅰ부에서 기본 정보를 기입 */}
        <div style={{ marginTop: 10 }}>
          <button className="mur-btn-sm pri" onClick={addPersonViaForm}><Plus size={12} /> 추가</button>
        </div>

        {/* [090] 다음 버튼 — 섹션 카드 내부 하단 (위험성평가와 동일) */}
        <div style={{ display: 'flex', marginTop: 14 }}>
          <button className="btn" style={{ marginLeft: 'auto', fontWeight: 800 }} onClick={() => goStep(5)}>다음 →</button>
        </div>
      </div>

      {/* ---- 5. 공단 엑셀 열 매핑 ---- */}
      <div className="mur-sec" id="mur-s5" style={{ display: step === 5 ? undefined : 'none' }}>
        <div className="mur-ch">
          <span className="num">5</span><h3>공단 엑셀 미리보기 — 기본사항 · 판정 결과</h3>
          <div className="r" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            4단계 응답으로 자동 생성 — 별도 작성 없음
            <button className="btn btn-primary" style={{ height: 34, fontSize: 12, marginLeft: 10 }} onClick={exportCsv}>
              <Download size={14} /> 안전보건공단 엑셀 내보내기
            </button>
            <button className="btn" style={{ height: 34, fontSize: 12, fontWeight: 800, background: 'var(--ok-soft, #e7f6ee)', color: 'var(--ok-ink, #1b7a44)' }}
              onClick={() => void downloadKoshaXlsx()} disabled={xlsxBusy || statWorkers.length === 0}
              title="공단 원본 양식(.xlsx)에 채워 내려받기 — 열면 판정·통계가 자동 계산됩니다">
              <FileSpreadsheet size={14} /> {xlsxBusy ? '내보내는 중…' : '공단 원본양식(xlsx) 다운로드'}
            </button>
            {xlsxMsg && <span style={{ fontSize: 12, fontWeight: 700, color: xlsxMsg.includes('실패') ? 'var(--red-ink)' : 'var(--ok-ink)' }}>{xlsxMsg}</span>}
          </div>
        </div>

        {/* 증상조사표 통계 — 공단 엑셀 제출 전 집계 확인 (업무 순서: 증상조사표 → 통계 → 공단 엑셀) */}
        <div className="mur-ch" style={{ marginTop: 4 }}>
          <h3 style={{ fontSize: 15 }}>증상조사표 통계</h3>
          <div className="r">4단계 증상조사표 응답 집계 — KOSHA 기준 통증호소자·관리대상자 분포</div>
        </div>
        <SymptomStatsView workers={statWorkers} />

        {/* [100] 공단 엑셀과 같은 배치의 자동 미리보기 (읽기 전용) — 판정은 공단 엑셀 수식과 동일 기준의 앱 계산 */}
        <div className="twrap" style={{ marginBottom: 14 }}>
          <table className="mur-roster">
            <thead>
              <tr>
                <th className="c" style={{ width: 36 }}>#</th>
                <th style={{ width: 110 }}>성명</th>
                <th className="c" style={{ width: 52 }}>연령</th>
                <th className="c" style={{ width: 92 }}>성별(남1/여2)</th>
                <th>부서 · 작업</th>
                {BODY.map((b) => <th className="c" key={b}>{b} 결과</th>)}
                <th className="c">전체 결과</th>
              </tr>
            </thead>
            <tbody>
              {roster.length === 0 && (
                <tr><td colSpan={6 + BODY.length}><div className="mur-noitem">명단이 없습니다. 4단계에서 조사표를 작성하세요.</div></td></tr>
              )}
              {roster.map((p, i) => {
                const per: (Judgment | null)[] = p.st === 'done' && p.form
                  ? BODY.map((b) => (p.form!.pain === 2 ? judge(p.form!.parts[b]) : '정상'))
                  : BODY.map((_, j) => p.res?.[j] ?? null)
                const ov = per.every((x) => x !== null) ? overall(per as Judgment[]) : null
                return (
                  <tr key={i}>
                    <td className="c" style={{ color: 'var(--muted)' }}>{i + 1}</td>
                    <td className="who">{p.n || '—'}</td>
                    <td className="c">{p.a || '—'}</td>
                    <td className="c">{p.g === '남' ? 1 : p.g === '여' ? 2 : '—'}</td>
                    <td style={{ color: 'var(--ink-2)' }}>{p.d || '—'}</td>
                    {BODY.map((b, j) => {
                      const r = per[j]
                      return <td className="c" key={b}>{r ? <span className={'mur-jd ' + JD[r]}>{r}</span> : <span className="mur-jd no">—</span>}</td>
                    })}
                    <td className="c">{ov ? <span className={'mur-jd ' + JD[ov]}>{ov}</span> : <span className="mur-jd no">—</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <details>
          <summary style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, color: 'var(--ink-2)', marginBottom: 10 }}>열 매핑 안내 (공단 엑셀 어느 칸에 들어가는지)</summary>
        <div className="mur-xlmap">
          <table>
            <thead><tr><th style={{ width: 96 }}>열</th><th style={{ width: 180 }}>구간</th><th>조사표 입력값 → 엑셀 값</th></tr></thead>
            <tbody>
              <tr><td className="col">A ~ S</td><td>기본정보</td><td>성명 · 연령 · 성별(남 1 / 여 2) · 경력 · 부서 · 작업 · 결혼(기혼 1 / 미혼 2) · 근무·휴식시간 · Ⅰ부 1·2·3·5번</td></tr>
              <tr><td className="col">T ~ X</td><td>목</td><td>2·3·4·5·6번 <span style={{ color: 'var(--muted)' }}>— 목은 좌우 구분(1번)이 없음</span></td></tr>
              <tr><td className="col">Y ~ AD</td><td>어깨</td><td>1 ~ 6번</td></tr>
              <tr><td className="col">AE ~ AJ</td><td>팔/팔꿈치</td><td>1 ~ 6번</td></tr>
              <tr><td className="col">AK ~ AP</td><td>손/손목/손가락</td><td>1 ~ 6번</td></tr>
              <tr><td className="col">AQ ~ AU</td><td>허리</td><td>2·3·4·5·6번 <span style={{ color: 'var(--muted)' }}>— 허리도 좌우 구분 없음</span></td></tr>
              <tr><td className="col">AV ~ BA</td><td>다리/발</td><td>1 ~ 6번</td></tr>
              <tr><td className="col">BB ~ BH</td><td>판정 결과</td><td>부위별 6칸 + 전체 — <b>엑셀 수식이 자동 계산</b> (플랫폼은 미리보기만 표시)</td></tr>
            </tbody>
          </table>
        </div>
        <div className="mur-xlnote">
          모든 응답은 숫자 코드로 저장되므로 조사표에서 고른 값을 그대로 넣습니다. PC·모바일 어디서 작성해도 같은 값이 들어갑니다.
          <b> 결과</b> 시트는 <b>데이터</b> 시트를 참조하는 수식이라 값만 채우면 부서별 통계와 판정이 자동으로 갱신됩니다.<br />
          판정 기준 — <b>관리대상자</b>: 통증기간 1주일 이상(2번) 또는 1달 1회 이상 발생(4번)이면서 강도가 '중간 통증'(3번) ·{' '}
          <b>통증호소자</b>: 통증기간 1주일 이상 <i>그리고</i> 1달 1회 이상 <i>그리고</i> '심한' 또는 '매우 심한 통증'<br />
          <b>공단 엑셀 제출용</b> CSV 다운로드는 위 열 순서(T~BA 숫자 코드 + 판정 미리보기)로 내보냅니다 — 상단 「안전보건공단 엑셀 내보내기」.
        </div>
        </details>

        {/* [090] 다음 버튼 — 섹션 카드 내부 하단 (위험성평가와 동일) */}
        <div style={{ display: 'flex', marginTop: 14 }}>
          <button className="btn" style={{ marginLeft: 'auto', fontWeight: 800 }} onClick={() => goStep(6)}>다음 →</button>
        </div>
      </div>

      {/* ---- 6. 작업환경 개선계획서 ---- */}
      <div className="mur-sec" id="mur-s6" style={{ display: step === 6 ? undefined : 'none' }}>
        <div className="mur-ch">
          <span className="num">6</span><h3>작업환경 개선계획서</h3>
          <div className="r">
            고른 작업(급식 2개 이상·그 외 1개 이상)과 통증호소자를 근거로 개선계획을 세웁니다
            <button className="mur-btn-sm" onClick={autoPlan}>개선 대상 자동 구성</button>
            <button className="mur-btn-sm" onClick={() => setPlan((r) => [...r, { src: '수동', part: '', target: '', problem: '', measure: '', due: '', owner: '' }])}>
              <Plus size={12} /> 행 추가
            </button>
          </div>
        </div>
        {/* [233] 개선계획서에 쓸 작업 고르기 — 급식 2개 이상, 그 외 공정 1개 이상(총점 높은 순으로 미리 골라 둠) */}
        {activeParts.length > 0 && (
          <div className="mur-tie">
            <b>개선계획서에 쓸 작업 — 급식은 2개 이상, 시설·미화·통학·당직은 1개 이상 고르세요</b>
            {activeParts.map((p) => {
              const picked = pickOf(p)
              return (
                <div key={p.key} className="mur-tie-row">
                  <span className="pn">{p.name}</span>
                  <span className="hint">{picked.length}개 선택 · 최소 {minOf(p)}개</span>
                  {[...scoredOf(p)].sort((a, b) => b.t - a.t || a.i - b.i).map((x) => (
                    <label key={x.k} className={'mur-tie-chip' + (picked.includes(x.k) ? ' on' : '')}>
                      <input type="checkbox" checked={picked.includes(x.k)} onChange={() => togglePick(p, x.k)} /> {x.job} <span className="sc">{x.t}점</span>
                    </label>
                  ))}
                </div>
              )
            })}
            <span className="hint">총점이 높은 작업이 앞에 오고, 처음에는 최소 개수만큼 미리 골라 둡니다. 고른 뒤 「개선 대상 자동 구성」을 누르면 반영됩니다.</span>
          </div>
        )}
        {plan.length === 0 ? (
          <div className="mur-noitem">「개선 대상 자동 구성」을 누르면 작업조건 조사에서 고른 작업(급식 2개 이상·그 외 1개 이상)과 증상조사표(통증호소자) 결과에서 개선 대상을 자동으로 추려 채웁니다.</div>
        ) : (
          <table className="mur-plan">
            <thead>
              <tr>
                <th style={{ width: 70 }}>근거</th>
                <th style={{ width: 130 }}>파트/부서</th>
                <th style={{ width: 130 }}>대상 (작업/인원)</th>
                <th>문제점 (유해요인)</th>
                <th style={{ width: 200 }}>개선방안</th>
                <th style={{ width: 110 }}>개선 일정</th>
                <th style={{ width: 90 }}>담당자</th>
                <th style={{ width: 40 }}></th>
              </tr>
            </thead>
            <tbody>
              {plan.map((r, i) => (
                <tr key={i}>
                  <td><span className="src">{r.src}</span></td>
                  <td><input value={r.part} onChange={(e) => setPlanCell(i, 'part', e.target.value)} /></td>
                  <td><input value={r.target} onChange={(e) => setPlanCell(i, 'target', e.target.value)} /></td>
                  <td><input value={r.problem} onChange={(e) => setPlanCell(i, 'problem', e.target.value)} /></td>
                  <td><input value={r.measure} placeholder="예: 이동대차 도입, 2인 1조" onChange={(e) => setPlanCell(i, 'measure', e.target.value)} /></td>
                  <td><input value={r.due} placeholder="예: 2026.10" onChange={(e) => setPlanCell(i, 'due', e.target.value)} /></td>
                  <td><input value={r.owner} onChange={(e) => setPlanCell(i, 'owner', e.target.value)} /></td>
                  <td><button className="mur-btn-sm" onClick={() => setPlan((rows) => rows.filter((_, j) => j !== i))}><X size={11} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="mur-note">개선계획서는 전용 API가 없어 <b>localStorage에 보존(파사드)</b>됩니다. <span className="mur-facade">파사드</span> 작성이 끝나면 상단의 <b>[보고서 제출]</b>로 제출하세요.</div>
      </div>

      {/* ---- 7. 백엔드 제출 ---- */}
      {/* [101] 7단계(백엔드 제출) 섹션 제거 — 제출은 상단 헤더의 [보고서 제출] 버튼으로. 진행 로그는 헤더 아래 표시 */}

      {/* [105] 보고서 인쇄 미리보기 — 작성 데이터(체크리스트·작업조건·사진·증상·개선계획)로 완성본 자동 생성 */}
      {printOpen && (
        <MusculoReportPrint
          sid={sid}
          schoolName={schoolName}
          date={date}
          ho={HO}
          parts={parts}
          chk={chk}
          ab={ab}
          hz={hz}
          caps={caps}
          shots={shots}
          cutN={cutN}
          roster={roster}
          plan={plan}
          onClose={() => setPrintOpen(false)}
        />
      )}

      {/* ===================== 증상조사표 작성 모달 (drawForm 포팅) ===================== */}
      {form && formPerson && (
        <div className="mur-modal" onClick={(e) => { if (e.target === e.currentTarget) closeForm() }}>
          <div className="mur-sheet">
            <div className="mur-sheettop">
              <div>
                <h2>근골격계질환 증상조사표</h2>
                <div className="who2">
                  {schoolName} · {formPerson.n} ({formPerson.a || '—'}세 {formPerson.g}) · {formPerson.d} ·{' '}
                  <span className={'mur-via ' + VIA[formPerson.via][0]}>{VIA[formPerson.via][1]}</span>
                </div>
              </div>
              <div className="r">
                <span className={'mur-jd ' + JD[modalOver]} style={{ fontSize: 11, padding: '5px 10px' }}>전체 판정 · {modalOver}</span>
                <button className="mur-x" onClick={() => closeForm()}>✕</button>
              </div>
            </div>

            {/* [099] 종이 제출분 업로드 — 직접 입력 대신 스캔본을 올리면 OMR 인식 검수 대기로 전환 */}
            {formPerson.st !== 'review' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
                <label className="mur-btn-sm" htmlFor="mur-omr-modal" style={{ cursor: 'pointer' }}>
                  <Upload size={12} /> 종이 스캔 업로드 (OMR)
                </label>
                <input id="mur-omr-modal" type="file" accept="image/*,.pdf" style={{ display: 'none' }}
                  onChange={(e) => { void omrUploadFor(formIdx, e.target.files); e.target.value = '' }} />
                <button type="button" className="mur-btn-sm" onClick={() => void downloadOmrForm()}>
                  <Download size={12} /> OMR 인쇄 양식
                </button>
                <span className="mur-note" style={{ margin: 0 }}>종이로 받은 경우 스캔본을 올리면 제출 시 서버 OMR이 값을 인식해 자동확정/검수 대기로 등록됩니다.</span>
              </div>
            )}

            {formPerson.st === 'review' && (
              <div className="mur-omrbox">
                <b>종이 조사표 OMR 인식값</b>{' '}
                강조 표시된 선택지는 마킹이 흐려 인식 신뢰도가 낮습니다. 원본과 대조해 확인하세요. 인식률 <b>94%</b>
              </div>
            )}

            {/* Ⅰ부 기본 정보 · 작업 이력 */}
            <div className="mur-part1">
              <div className="mur-ph"><span className="rn">Ⅰ</span>기본 정보 · 작업 이력<span className="mur-colhint" style={{ marginLeft: 'auto' }}>A~S</span></div>
              <div className="mur-f2">
                {/* [098] 성명·연령·성별·작업부서는 명단 행과 실시간 동기화 */}
                <div className="mur-fld"><label>성명</label><input value={formPerson.n} placeholder="성명 입력" onChange={(e) => patchPerson({ n: e.target.value })} /></div>
                <div className="mur-fld"><label>연령 (만)</label><input value={formPerson.a || ''} placeholder="예: 45" onChange={(e) => patchPerson({ a: +e.target.value.replace(/\D/g, '') || 0 })} /></div>
                <div className="mur-fld">
                  <label>성별</label>
                  <select value={formPerson.g === '남' ? '남 (1)' : '여 (2)'} onChange={(e) => patchPerson({ g: e.target.value.startsWith('남') ? '남' : '여' })}><option>남 (1)</option><option>여 (2)</option></select>
                </div>
                <div className="mur-fld"><label>현 직장경력</label><input placeholder="예: 8년 2개월" /></div>
                <div className="mur-fld">
                  <label>작업부서</label>
                  <select value={['급식', '당직', '미화', '시설관리', '통학 차량'].find((o) => (formPerson.d || '').startsWith(o.slice(0, 2))) ?? '급식'}
                    onChange={(e) => patchPerson({ d: e.target.value })}>
                    <option>급식</option><option>당직</option><option>미화</option><option>시설관리</option><option>통학 차량</option>
                  </select>
                </div>
                <div className="mur-fld"><label>결혼여부</label><select><option>기혼 (1)</option><option>미혼 (2)</option></select></div>
                <div className="mur-fld"><label>현재 작업내용</label><input placeholder="예: 조리, 배식" /></div>
                <div className="mur-fld"><label>현재 작업기간</label><input placeholder="예: 8년 2개월" /></div>
                <div className="mur-fld"><label>1일 근무시간</label><input placeholder="8" /></div>
                <div className="mur-fld"><label>휴식시간</label><input placeholder="30분씩 1회" /></div>
                <div className="mur-fld"><label>이전 작업내용</label><input placeholder="없으면 비워두세요" /></div>
                <div className="mur-fld"><label>이전 작업기간</label><input placeholder="예: 10년" /></div>
              </div>
              <div style={{ marginTop: 14 }}>
                <div className="mur-qrow"><div className="qt"><b>1</b>규칙적인 여가 및 취미활동</div>
                  <Opts list={I_Q1} cur={form.i1} onPick={(v) => setForm({ ...form, i1: v })} /></div>
                <div className="mur-qrow"><div className="qt"><b>2</b>하루 평균 가사노동시간</div>
                  <Opts list={I_Q2} cur={form.i2} onPick={(v) => setForm({ ...form, i2: v })} /></div>
                <div className="mur-qrow"><div className="qt"><b>3</b>의사로부터 질병 진단을 받은 적이 있습니까?</div>
                  <Opts list={I_Q3} cur={form.i3} onPick={(v) => setForm({ ...form, i3: v })} /></div>
                <div className="mur-qrow"><div className="qt"><b>4</b>과거 운동·사고로 다친 적이 있습니까?</div>
                  <Opts list={I_Q4} cur={form.i4} onPick={(v) => setForm({ ...form, i4: v })} /></div>
                <div className="mur-qrow"><div className="qt"><b>5</b>현재 하시는 일의 육체적 부담 정도</div>
                  <Opts list={I_Q5} cur={form.i5} onPick={(v) => setForm({ ...form, i5: v })} /></div>
              </div>
            </div>

            {/* Ⅱ부 게이트 */}
            <div className="mur-gate">
              <div className="t">
                <span className="mur-ph" style={{ display: 'inline-flex', margin: '0 8px 0 0' }}><span className="rn">Ⅱ</span></span>
                지난 1년 동안 목·어깨·팔·손·허리·다리 중 어느 한 부위에서라도 작업과 관련한 통증이나 불편함을 느낀 적이 있습니까?
              </div>
              <div className="r" style={{ display: 'flex', gap: 6 }}>
                <button className={'mur-op' + (form.pain === 1 ? ' on' : '')}
                  onClick={() => setForm({ ...form, pain: 1, parts: {} })}><span className="k">1</span>아니오</button>
                <button className={'mur-op' + (form.pain === 2 ? ' on' : '')}
                  onClick={() => setForm({ ...form, pain: 2 })}><span className="k">2</span>예</button>
              </div>
            </div>

            {/* Ⅱ부 부위별 문항 */}
            {form.pain === 2 ? (
              <>
                <div className="mur-bodypick">
                  {BODY.map((b) => {
                    const on = !!form.parts[b]
                    const j = on ? judge(form.parts[b]) : null
                    return (
                      <label className={'mur-bpk' + (on ? ' on' : '')} key={b}>
                        <input type="checkbox" checked={on} onChange={(e) => {
                          const parts = { ...form.parts }
                          if (e.target.checked) parts[b] = { q1: 0, q2: 0, q3: 0, q4: 0, q5: 0, q6: 0 }
                          else delete parts[b]
                          setForm({ ...form, parts })
                        }} />
                        {b}
                        {on && j && <span className={'mur-jd ' + JD[j]}>{j}</span>}
                      </label>
                    )
                  })}
                </div>
                {Object.keys(form.parts).map((b) => {
                  const a = form.parts[b]
                  const j = judge(a)
                  const cls = JD[j] === 'ok' ? '' : JD[j]
                  // OMR 검수 데모: 허리 3번(강도) 보기 2·3 저신뢰 강조 (프로토타입 low)
                  const lowQ3 = formPerson.st === 'review' && b === '허리' ? [2, 3] : undefined
                  const setQ = (q: keyof Answers) => (v: number) =>
                    setForm({ ...form, parts: { ...form.parts, [b]: { ...a, [q]: v } } })
                  return (
                    <div className={'mur-bsec ' + cls} key={b}>
                      <div className="mur-bh">
                        <span className="bt">{b}</span><span className="mur-colhint">{BODY_COL[b]}</span>
                        <div className="r"><span className={'mur-jd ' + JD[j]}>{j}</span></div>
                      </div>
                      <div className="mur-bb">
                        {!NO_SIDE.includes(b) && (
                          <div className="mur-qrow"><div className="qt"><b>1</b>통증의 구체적 부위는?</div>
                            <Opts list={Q1_SIDE} cur={a.q1} onPick={setQ('q1')} /></div>
                        )}
                        <div className="mur-qrow"><div className="qt"><b>2</b>한번 아프기 시작하면 통증 기간은?</div>
                          <Opts list={Q2_DUR} cur={a.q2} onPick={setQ('q2')} /></div>
                        <div className="mur-qrow"><div className="qt"><b>3</b>그때의 아픈 정도는?</div>
                          <Opts list={Q3_INT} cur={a.q3} low={lowQ3} onPick={setQ('q3')} /></div>
                        <div className="mur-qrow"><div className="qt"><b>4</b>지난 1년 동안 얼마나 자주 경험했습니까?</div>
                          <Opts list={Q4_FRQ} cur={a.q4} onPick={setQ('q4')} /></div>
                        <div className="mur-qrow"><div className="qt"><b>5</b>지난 1주일 동안에도 증상이 있었습니까?</div>
                          <Opts list={Q5_WK} cur={a.q5} onPick={setQ('q5')} /></div>
                        <div className="mur-qrow"><div className="qt"><b>6</b>통증으로 인해 어떤 일이 있었습니까?</div>
                          <Opts list={Q6_ACT} cur={a.q6} onPick={setQ('q6')} /></div>
                      </div>
                    </div>
                  )
                })}
              </>
            ) : form.pain === 1 ? (
              <div className="mur-noitem">통증 없음으로 응답하여 설문이 종료되었습니다. 판정 <span className="mur-jd ok">정상</span></div>
            ) : (
              <div className="mur-noitem">위에서 통증 경험 여부를 먼저 선택하세요.</div>
            )}

            <div className="mur-sheetfoot">
              <div className="msg">응답은 숫자 코드로 저장되어 <b>안전보건공단 엑셀 '데이터' 시트</b>에 그대로 기입됩니다. 판정(BB~BH)은 엑셀 수식이 계산합니다.</div>
              <div className="r">
                <button className="mur-btn-sm" onClick={() => closeForm()}>닫기</button>
                <button className="mur-btn-sm" onClick={() => closeForm(true)}>임시저장</button>
                <button className="mur-btn-sm pri" onClick={completeForm}>작성 완료</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
