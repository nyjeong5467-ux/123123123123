import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft, Pencil, Plus, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import { type ApprovalStep, APPROVAL_MAX, APPROVAL_MIN, APPROVAL_TITLE_SUGGEST, approvalLabel, defaultApproval, fetchApproval, normalizeApproval } from '../lib/approval' // [118] [123]
import { Modal } from '../components/Modal'
import { InfoTip } from '../components/InfoTip'
import { MsdsFormModal } from '../components/MsdsFormModal'
import { AccidentFormModal } from '../components/AccidentFormModal'
import { HistoryFormModal } from '../components/HistoryFormModal'
import { StaffRosterModal } from '../components/StaffRosterModal'
import '../styles/schoolhub.css'
import { SchoolEquipCard } from '../features/school/SchoolEquipCard' // [197] 기계·기구 및 설비

const PART_LABEL: Record<string, string> = {
  catering: '급식', facility: '시설', cleaning: '미화', commute: '통학', night_duty: '당직',
}
const WPART_ORDER = ['catering', 'facility', 'cleaning', 'commute', 'night_duty']
const SCHOOL_LEVELS = ['유', '초', '중', '고', '기타']
// 학교 기본 정보 (전체 필드 — GET /schools 목록에서 조회, 인라인 편집용) [037]
type FullSchool = {
  id: string
  name: string
  email?: string
  address?: string
  is_private?: boolean
  education_count?: number | null
  school_level?: string
  principal?: string
  supervisor?: string
  manager?: string
  inspection_agency?: string
}
type WRow = { part: string; count: number; contact: string; is_nutrition_teacher: boolean }

// 메일 담당자(학교별 수신자 기본값) — GET·PUT /mail/school-contacts (학교 1건 병합 저장)
type SchoolContact = { email: string; name?: string; phone?: string }

// [118] 결재선 타입·기본값은 lib/approval로 이동 (구 PRESET_DEFAULT 담당자·행정실장·교장 / PRESET_ORG 부서장·팀장·과장 폐지)

type Worker = { id: string; part: string; count: number; contact: string; is_nutrition_teacher: boolean; names?: string[] }
// 현업종사자 개인 명단(2026-10-22) — 엑셀 업로드분. 연락처·생년월일은 기본 마스킹(***).
type Staff = {
  id: string; part: string; name: string; job: string; contact: string; birth: string
  senior: boolean; is_nutrition_teacher: boolean; note: string; active: boolean; seq: number
}
type Msds = { id: string; area: string; substances: string[] }
type Accident = { id: string; date: string; description: string; part: string | null }
type History = { id: string; month: string; content: string; memo: string }
type Ledger = {
  school: { id: string; name: string; is_private: boolean; education_count: number | null; special_notes: string; address: string }
  workers: Worker[]
  worker_total: number
  education_count: number | null
  headcount_mismatch: boolean
  msds: Msds[]
  accidents: Accident[]
  histories: History[]
}

// ---- 학교 특징 (프로토타입 FEAT_GROUPS 포팅 — 백엔드 필드 없음, localStorage 파사드) ----
const FEAT_GROUPS: Record<string, string[]> = {
  '급식 설비': ['대형 곰솥', 'LPG 사용', '가스 튀김기', '스팀 오븐', '덤웨이터'],
  '건물 시설': ['엘리베이터', '계단 (2층 이상)', '지하 기계실', '옥상 출입', '별도 당직실'],
  // 08-28 점검자 피드백 — 미화 점검표 자동 해당없음 규칙(InspectionForm EXCL_RULES)과 연동:
  // 체크 = 있음(항목 점검), 미체크 = 없음(미화-3 / 미화-7·8 자동 해당없음)
  '미화 작업': ['충돌방지용 거울', '미화 고소작업'],
}
const FEAT_KEYS = Object.values(FEAT_GROUPS).flat()

// ---- 담당자 이력 (0709 회의: GET/PUT /schools/{sid}/manager-history) ----
type ManagerRow = { start: string; end: string; name: string; note?: string }

// ---- 특이사항 (localStorage 파사드) ----
type FreeNote = { date: string; text: string }

// ---- 5대 업무 진행이력 요약 ----
type InspRow = { id: string; part: string; status: string }
type RiskRow = { id: string; process: string; status: string; created_at?: string | null }
type CompRow = { id: string; period: string; status: string; created_at?: string | null }
type MusRow = { id: string; has_burden: boolean; basic_surveys: number; sheets: number; needs_review: number }
type EduProgress = { total: number; completed_count: number; avg_progress: number }
type WorkSummary = { key: string; name: string; summary: string; date: string; cls: string; label: string }

// ---- 월별 방문 기록 ----
type Visit = { id: string; school_id: string; date: string; visitor: string; purpose: string }

// ---- 현장 메모 (앱 점검자가 종사자 이야기를 듣고 남긴 기록 — /field/school-memos 공유) ----
// [G-5] type: 'note'(기본)|'todo'. 할 일은 done(체크)·due('today'|'tomorrow'|null) 보유.
type FieldMemo = {
  id: string; ts: string; by: string; text: string
  type?: 'note' | 'todo'; done?: boolean; due?: 'today' | 'tomorrow' | null
}
const MEMO_DUE_LABEL: Record<string, string> = { today: '오늘', tomorrow: '내일' }

function fmtMemoTs(ts: string): string {
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ts.slice(0, 16)
  const two = (v: number) => String(v).padStart(2, '0')
  return `${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}

function latestDate(dates: (string | null | undefined)[]): string {
  const ds = dates.filter((d): d is string => !!d).map((d) => d.slice(0, 10)).sort()
  return ds.length ? ds[ds.length - 1] : '—'
}

// 담당자 이력 CSV 파싱 — 각 행: 시작일,종료일,이름[,비고]. 헤더 행은 자동 제외.
function parseManagerCsv(text: string): ManagerRow[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [start = '', end = '', name = '', ...rest] = l.split(',')
      return { start: start.trim(), end: end.trim(), name: name.trim(), note: rest.join(',').trim() }
    })
    .filter((r) => r.name && !/^(start|시작|시작일)$/i.test(r.start))
}

// 페이지 내 섹션 바로가기 — 앵커 칩 & 해시(#sd-...) 스크롤 대상
const SD_SECTIONS: { id: string; label: string }[] = [
  { id: 'sd-info', label: '학교 정보' },
  { id: 'sd-memos', label: '현장 메모' },
  { id: 'sd-workers', label: '종사자' },
  { id: 'sd-approval', label: '확인자' }, // [123] 결재선 → 확인자 용어 통일
  { id: 'sd-equip', label: '기계·기구' }, // [197]
  { id: 'sd-history', label: '점검자 이력' },
  { id: 'sd-works', label: '업무 이력' },
]
function scrollToSection(sid: string) {
  document.getElementById(sid)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

export function SchoolDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const loc = useLocation()
  const [data, setData] = useState<Ledger | null>(null)
  const [reveal, setReveal] = useState(false)
  const [staff, setStaff] = useState<Staff[]>([])
  const [staffModal, setStaffModal] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  // [174] 맨 위 전체 [편집] 대신 칸마다 [편집] — 한 번에 한 칸만 편집(info·staff·feat·notes)
  type EditSec = 'info' | 'staff' | 'feat' | 'notes'
  const [editSec, setEditSec] = useState<EditSec | null>(null)
  const [featDraft, setFeatDraft] = useState<Record<string, boolean>>({})
  const [featMsg, setFeatMsg] = useState<{ ok: boolean; text: string } | null>(null)
  // [037] 인라인 편집 — 학교 정보·종사자 드래프트 (수정 완료 시 일괄 저장)
  const [info, setInfo] = useState<FullSchool | null>(null)
  const [infoDraft, setInfoDraft] = useState<FullSchool | null>(null)
  const [wDraft, setWDraft] = useState<WRow[]>([])
  const [saveBusy, setSaveBusy] = useState(false)
  const [saveErr, setSaveErr] = useState('')
  const [msdsModal, setMsdsModal] = useState(false)
  const [accidentModal, setAccidentModal] = useState(false)
  const [historyModal, setHistoryModal] = useState(false)
  const [steps, setSteps] = useState<ApprovalStep[]>([])
  const [apBusy, setApBusy] = useState(false)
  const [apMsg, setApMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [apEdit, setApEdit] = useState(false) // [118] 결재선 단독 편집 (페이지 [편집] 없이)

  // 학교 특징 / 특이사항 — 백엔드 School.features/notes (GET·PUT /schools/{sid}/features·/notes)
  const [feat, setFeat] = useState<Record<string, boolean>>({})
  const [notes, setNotes] = useState<FreeNote[]>([])
  const [noteDate, setNoteDate] = useState('')
  const [noteText, setNoteText] = useState('')

  // 메일 담당자(담당자 이메일·이름·전화) — /mail/school-contacts
  const [contact, setContact] = useState<SchoolContact>({ email: '', name: '', phone: '' })
  const [ctBusy, setCtBusy] = useState(false)
  const [ctMsg, setCtMsg] = useState<{ ok: boolean; text: string } | null>(null)

  // 담당자 이력
  const [mgrRows, setMgrRows] = useState<ManagerRow[]>([])
  const [mgrModal, setMgrModal] = useState(false)
  const [mgrEdit, setMgrEdit] = useState<ManagerRow[]>([])
  const [mgrBusy, setMgrBusy] = useState(false)
  const [mgrErr, setMgrErr] = useState('')
  const csvRef = useRef<HTMLInputElement>(null)

  // 5대 업무 진행이력 / 월별 방문 기록
  const [works, setWorks] = useState<WorkSummary[]>([])
  const [worksLoaded, setWorksLoaded] = useState(false)
  const [visits, setVisits] = useState<Visit[]>([])

  // 현장 메모 — 앱(플로팅 메모)과 같은 /field/school-memos 문서를 열람·작성
  const [memos, setMemos] = useState<FieldMemo[]>([])
  const [memoText, setMemoText] = useState('')
  const [memoBusy, setMemoBusy] = useState(false)
  const [memoErr, setMemoErr] = useState('')

  useEffect(() => {
    let alive = true
    setLoading(true)
    api<Ledger>(`/schools/${id}/ledger${reveal ? '?reveal_nutrition=true' : ''}`)
      .then((d) => { if (alive) { setData(d); setLoading(false) } })
      .catch((e) => { if (alive) { setError(e instanceof Error ? e.message : '오류'); setLoading(false) } })
    return () => { alive = false }
  }, [id, reveal, reload])

  // 현업종사자 개인 명단 — reveal 이면 연락처·생년월일 원문 요청(로그인 계정만 허용)
  useEffect(() => {
    let alive = true
    api<Staff[]>(`/schools/${id}/staff${reveal ? '?reveal=true' : ''}`)
      .then((d) => { if (alive) setStaff(Array.isArray(d) ? d : []) })
      .catch(() => { if (alive) setStaff([]) })
    return () => { alive = false }
  }, [id, reveal, reload])

  // 학교 기본 정보 전체 필드 — 목록 API에서 조회 (대장에는 일부 필드만 있음)
  useEffect(() => {
    let alive = true
    api<FullSchool[]>('/schools')
      .then((list) => { if (alive) setInfo(Array.isArray(list) ? list.find((x) => x.id === id) ?? null : null) })
      .catch(() => { if (alive) setInfo(null) })
    return () => { alive = false }
  }, [id, reload])

  useEffect(() => {
    let alive = true
    setApMsg(null)
    // [123] 최대 3단계·빈 확인자는 학교/기관 기본값(학교: 담당자·행정실장·교장 / 기관: 담당자·팀장·과장)
    fetchApproval(id ?? '')
      .then((st) => { if (alive) setSteps(st) })
    return () => { alive = false }
  }, [id])

  // 학교 특징·특이사항 로드 — 백엔드 필드(구 localStorage 파사드 승격)
  useEffect(() => {
    let alive = true
    api<{ features: Record<string, boolean> }>(`/schools/${id}/features`)
      .then((d) => { if (alive) setFeat(d.features || {}) })
      .catch(() => { if (alive) setFeat({}) })
    api<{ items: FreeNote[] }>(`/schools/${id}/notes`)
      .then((d) => { if (alive) setNotes(Array.isArray(d.items) ? d.items : []) })
      .catch(() => { if (alive) setNotes([]) })
    return () => { alive = false }
  }, [id])

  // 메일 담당자 로드 — 전체 contacts에서 이 학교 항목만
  useEffect(() => {
    let alive = true
    setCtMsg(null)
    api<{ contacts: Record<string, SchoolContact> }>('/mail/school-contacts')
      .then((d) => {
        if (!alive) return
        const c = d.contacts?.[id || '']
        setContact({ email: c?.email ?? '', name: c?.name ?? '', phone: c?.phone ?? '' })
      })
      .catch(() => { if (alive) setContact({ email: '', name: '', phone: '' }) })
    return () => { alive = false }
  }, [id])

  // 담당자 이력 로드 — API 병렬 구현 중이므로 실패 시 빈 상태
  useEffect(() => {
    let alive = true
    api<unknown>(`/schools/${id}/manager-history`)
      .then((d) => {
        if (!alive) return
        const arr = Array.isArray(d)
          ? d
          : d && typeof d === 'object' && Array.isArray((d as { items?: unknown }).items)
            ? (d as { items: unknown[] }).items
            : []
        setMgrRows(arr as ManagerRow[])
      })
      .catch(() => { if (alive) setMgrRows([]) })
    return () => { alive = false }
  }, [id])

  // 5대 업무 진행이력 — 있는 API만 취합, 실패 항목은 생략
  useEffect(() => {
    let alive = true
    setWorksLoaded(false)
    ;(async () => {
      const [insp, risk, comp, mus, edu] = await Promise.all([
        api<InspRow[]>(`/inspections?school_id=${id}`).catch(() => null),
        api<RiskRow[]>(`/risk?school_id=${id}`).catch(() => null),
        api<CompRow[]>(`/compliance?school_id=${id}`).catch(() => null),
        api<MusRow[]>(`/musculo?school_id=${id}`).catch(() => null),
        api<EduProgress>(`/education/${id}/progress`).catch(() => null),
      ])
      if (!alive) return
      const out: WorkSummary[] = []
      if (Array.isArray(insp)) {
        const done = insp.filter((r) => r.status === 'submitted').length
        out.push({
          key: 'insp', name: '안전점검', summary: `총 ${insp.length}건 · 제출 ${done}건`, date: '—',
          cls: done ? 'ok' : insp.length ? 'doing' : 'todo', label: done ? '제출 완료' : insp.length ? '진행중' : '기록 없음',
        })
      }
      if (Array.isArray(risk)) {
        const done = risk.filter((r) => r.status === 'completed').length
        out.push({
          key: 'risk', name: '위험성평가', summary: `총 ${risk.length}건 · 완료 ${done}건`, date: latestDate(risk.map((r) => r.created_at)),
          cls: done ? 'ok' : risk.length ? 'doing' : 'todo', label: done ? '완료' : risk.length ? '작성중' : '기록 없음',
        })
      }
      if (Array.isArray(mus)) {
        const burden = mus.some((r) => r.has_burden)
        const sheets = mus.reduce((a, r) => a + (r.sheets || 0), 0)
        out.push({
          key: 'mus', name: '근골격계 유해요인조사', summary: `조사 ${mus.length}건 · 증상조사표 ${sheets}매`, date: '—',
          cls: burden ? 'warn' : mus.length ? 'ok' : 'todo', label: burden ? '부담작업 있음' : mus.length ? '해당 없음' : '기록 없음',
        })
      }
      if (edu && typeof edu === 'object') {
        const pct = edu.total > 0 ? Math.round(edu.avg_progress * 100) : null
        out.push({
          key: 'edu', name: '안전보건교육', summary: pct != null ? `이수 완료 ${edu.completed_count}/${edu.total}명` : '진도 데이터 없음', date: '—',
          cls: pct == null ? 'todo' : pct >= 100 ? 'ok' : 'doing', label: pct != null ? `진도율 ${pct}%` : '기록 없음',
        })
      }
      if (Array.isArray(comp)) {
        const done = comp.filter((r) => r.status === 'submitted').length
        out.push({
          key: 'comp', name: '이행점검', summary: `총 ${comp.length}건 · 제출 ${done}건`, date: latestDate(comp.map((r) => r.created_at)),
          cls: done ? 'ok' : comp.length ? 'doing' : 'todo', label: done ? '제출 완료' : comp.length ? '작성중' : '기록 없음',
        })
      }
      setWorks(out)
      setWorksLoaded(true)
    })()
    return () => { alive = false }
  }, [id])

  // 현장 메모 로드 — 필드 겸용 엔드포인트(로그인 토큰은 그대로 통과)
  useEffect(() => {
    let alive = true
    api<{ memos: FieldMemo[] }>(`/field/school-memos?school_id=${id}`)
      .then((d) => { if (alive) setMemos(Array.isArray(d.memos) ? d.memos : []) })
      .catch(() => { if (alive) setMemos([]) })
    return () => { alive = false }
  }, [id])

  async function addMemo() {
    const text = memoText.trim()
    if (!text || memoBusy) return
    setMemoBusy(true)
    setMemoErr('')
    try {
      const r = await api<{ memo: FieldMemo }>('/field/school-memos', {
        method: 'POST', body: JSON.stringify({ school_id: id, text }),
      })
      setMemos((prev) => [r.memo, ...prev])
      setMemoText('')
    } catch (e) {
      setMemoErr(e instanceof Error ? e.message : '메모 저장 실패')
    } finally {
      setMemoBusy(false)
    }
  }

  // [G-5] 할 일 완료 토글 — 낙관적 반영 후 PATCH, 실패 시 되돌림 (앱과 실시간 공유)
  async function toggleMemoDone(m: FieldMemo) {
    const next = !m.done
    setMemos((prev) => prev.map((x) => (x.id === m.id ? { ...x, done: next } : x)))
    try {
      await api(`/field/school-memos/${m.id}?school_id=${id}`, {
        method: 'PATCH', body: JSON.stringify({ done: next }),
      })
    } catch (e) {
      setMemos((prev) => prev.map((x) => (x.id === m.id ? { ...x, done: m.done } : x)))
      setMemoErr(e instanceof Error ? e.message : '완료 표시 실패')
    }
  }

  async function delMemo(m: FieldMemo) {
    if (!window.confirm('이 메모를 삭제할까요?')) return
    try {
      await api(`/field/school-memos/${m.id}?school_id=${id}`, { method: 'DELETE' })
      setMemos((prev) => prev.filter((x) => x.id !== m.id))
    } catch (e) {
      setMemoErr(e instanceof Error ? e.message : '삭제 실패')
    }
  }

  // 월별 방문 기록 — GET /visits에서 school_id 필터
  useEffect(() => {
    let alive = true
    api<Visit[]>('/visits')
      .then((d) => { if (alive) setVisits((Array.isArray(d) ? d : []).filter((v) => v.school_id === id)) })
      .catch(() => { if (alive) setVisits([]) })
    return () => { alive = false }
  }, [id])

  // 해시(#sd-info 등)로 진입하면 데이터 로드 후 해당 섹션으로 부드럽게 스크롤 [feat#5]
  useEffect(() => {
    if (loading) return
    const sid = loc.hash.replace(/^#/, '')
    if (!sid) return
    const t = window.setTimeout(() => scrollToSection(sid), 60) // 렌더 완료 후 실행
    return () => window.clearTimeout(t)
  }, [loc.hash, loading])

  // [174] 학교 특징 — 편집 중에는 초안만 바꾸고 [저장]에서 한꺼번에 저장
  function toggleFeat(k: string) {
    setFeatDraft((prev) => ({ ...prev, [k]: !prev[k] }))
  }

  function saveNotes(next: FreeNote[]) {
    setNotes(next)
    void api(`/schools/${id}/notes`, {
      method: 'PUT', body: JSON.stringify({ items: next }),
    }).catch(() => {})
  }
  function addNote() {
    if (!noteText.trim()) return
    saveNotes([...notes, { date: noteDate || new Date().toISOString().slice(0, 10), text: noteText.trim() }])
    setNoteDate('')
    setNoteText('')
  }

  // 메일 담당자 저장 — 학교 1건 병합(PUT), 성공 시 저장됨 표시
  async function saveContact() {
    if (!contact.email.trim()) {
      setCtMsg({ ok: false, text: '학교 담당자 이메일을 입력하세요.' })
      return
    }
    setCtBusy(true)
    setCtMsg(null)
    try {
      await api('/mail/school-contacts', {
        method: 'PUT',
        body: JSON.stringify({
          school_id: id,
          email: contact.email.trim(),
          name: contact.name ?? '',
          phone: contact.phone ?? '',
        }),
      })
      setCtMsg({ ok: true, text: '학교 담당자 연락처를 저장했습니다.' })
      window.setTimeout(() => setCtMsg(null), 4000)
    } catch (e) {
      setCtMsg({ ok: false, text: e instanceof Error ? e.message : '저장 실패' })
    } finally {
      setCtBusy(false)
    }
  }

  async function putManagerHistory(rows: ManagerRow[]): Promise<boolean> {
    setMgrBusy(true)
    setMgrErr('')
    try {
      // PUT 전체교체({items} 래핑). 성공 시 재조회 대신 로컬 상태 반영.
      await api(`/schools/${id}/manager-history`, { method: 'PUT', body: JSON.stringify({ items: rows }) })
      setMgrRows(rows)
      return true
    } catch (e) {
      setMgrErr(e instanceof Error ? e.message : '저장 실패')
      return false
    } finally {
      setMgrBusy(false)
    }
  }
  async function saveMgrModal() {
    const rows = mgrEdit.filter((r) => r.name.trim())
    if (await putManagerHistory(rows)) setMgrModal(false)
  }
  function onCsvFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    const reader = new FileReader()
    reader.onload = () => {
      const rows = parseManagerCsv(String(reader.result || ''))
      if (!rows.length) {
        alert('CSV에서 유효한 행을 찾지 못했습니다. 형식: 시작일,종료일,이름[,비고]')
        return
      }
      if (window.confirm(`CSV ${rows.length}건으로 점검자 이력 전체를 교체할까요?`)) {
        void putManagerHistory(rows).then((ok) => { if (!ok) alert('점검자 이력 저장에 실패했습니다.') })
      }
    }
    reader.readAsText(f)
  }

  function setStep(i: number, patch: Partial<ApprovalStep>) {
    setSteps((prev) => prev.map((st, idx) => (idx === i ? { ...st, ...patch } : st)))
  }
  // [118] 1~3단계 제한
  function addStep() {
    setSteps((prev) => (prev.length >= APPROVAL_MAX ? prev : [...prev, { title: '', name: '' }]))
  }
  function removeStep(i: number) {
    setSteps((prev) => (prev.length <= APPROVAL_MIN ? prev : prev.filter((_, idx) => idx !== i)))
  }
  function moveStep(i: number, d: -1 | 1) {
    setSteps((prev) => {
      const j = i + d
      if (j < 0 || j >= prev.length) return prev
      const next = [...prev]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  }
  async function saveApproval() {
    // [118] 저장 전 검증 — 1~3단계, 직책 필수
    const clean = steps.map((st) => ({ title: st.title.trim(), name: st.name.trim() }))
    if (clean.length < APPROVAL_MIN || clean.length > APPROVAL_MAX) {
      setApMsg({ ok: false, text: `확인자는 ${APPROVAL_MIN}~${APPROVAL_MAX}단계로 지정해 주세요.` })
      return
    }
    if (clean.some((st) => !st.title)) {
      setApMsg({ ok: false, text: '모든 단계에 직책을 입력해 주세요.' })
      return
    }
    setApBusy(true)
    setApMsg(null)
    try {
      const r = await api<{ ok: boolean; steps: ApprovalStep[] }>(`/schools/${id}/approval-line`, {
        method: 'PUT',
        body: JSON.stringify({ steps: clean }),
      })
      setSteps(normalizeApproval(r.steps, info))
      setApMsg({ ok: true, text: '확인자를 저장했습니다.' })
      setApEdit(false) // [118] 단독 편집은 저장 후 닫힘
    } catch (e) {
      setApMsg({ ok: false, text: e instanceof Error ? e.message : '저장 실패' })
    } finally {
      setApBusy(false)
    }
  }

  // [174] 칸 편집 — 다른 칸을 편집 중이면 저장하지 않은 변경을 버릴지 확인
  function isDirty(): boolean {
    if (editSec === 'feat') return FEAT_KEYS.some((k) => !!featDraft[k] !== !!feat[k])
    if (editSec === 'info' && infoDraft && info) return JSON.stringify(infoDraft) !== JSON.stringify(info)
    if (editSec === 'staff') return true
    return false
  }
  function openSec(sec: EditSec) {
    if (!data) return
    if (editSec && editSec !== sec && isDirty() && !window.confirm('편집 중인 칸에 저장하지 않은 변경이 있습니다. 버리고 이동할까요?')) return
    setSaveErr(''); setFeatMsg(null)
    if (sec === 'info') {
      const base: FullSchool = info ?? {
        id: data.school.id, name: data.school.name, address: data.school.address,
        is_private: data.school.is_private, education_count: data.school.education_count,
      }
      setInfoDraft({ ...base })
    }
    if (sec === 'staff') {
      setWDraft(WPART_ORDER.map((p) => {
        const f = data.workers.find((w) => w.part === p)
        return { part: p, count: f?.count ?? 0, contact: f?.contact ?? '', is_nutrition_teacher: f?.is_nutrition_teacher ?? false }
      }))
    }
    if (sec === 'feat') setFeatDraft(Object.fromEntries(FEAT_KEYS.map((k) => [k, !!feat[k]])))
    setEditSec(sec)
  }
  const closeSec = () => { setEditSec(null); setSaveErr('') }
  const patchW = (part: string, p: Partial<WRow>) =>
    setWDraft((rs) => rs.map((r) => (r.part === part ? { ...r, ...p } : r)))

  // [174] 학교 정보 저장
  async function saveInfo() {
    if (!infoDraft) return
    if (!infoDraft.name?.trim()) { setSaveErr('학교명을 입력하세요.'); return }
    setSaveBusy(true); setSaveErr('')
    try {
      await api(`/schools/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: infoDraft.name.trim(),
          email: infoDraft.email ?? '',
          address: infoDraft.address ?? '',
          is_private: !!infoDraft.is_private,
          education_count: infoDraft.education_count ?? null,
          school_level: infoDraft.school_level ?? '',
          principal: infoDraft.principal ?? '',
          supervisor: infoDraft.supervisor ?? '',
          manager: infoDraft.manager ?? '',
          inspection_agency: infoDraft.inspection_agency ?? '',
        }),
      })
      setReload((r) => r + 1)
      setEditSec(null)
    } catch (e) {
      setSaveErr(e instanceof Error ? e.message : '저장에 실패했습니다.')
    }
    setSaveBusy(false)
  }
  // [174] 현업종사자 저장
  async function saveStaff() {
    setSaveBusy(true); setSaveErr('')
    try {
      await api(`/schools/${id}/workers`, {
        method: 'PUT',
        body: JSON.stringify({
          workers: wDraft
            .filter((r) => Number(r.count) > 0)
            .map((r) => ({ part: r.part, count: Number(r.count), contact: r.contact, is_nutrition_teacher: r.is_nutrition_teacher })),
        }),
      })
      setReload((r) => r + 1)
      setEditSec(null)
    } catch (e) {
      setSaveErr(e instanceof Error ? e.message : '저장에 실패했습니다.')
    }
    setSaveBusy(false)
  }
  // [174] 학교 특징 저장 — 12개 항목 있음/없음을 모두 확정 저장(이때부터 점검표 자동 해당없음 적용)
  async function saveFeat() {
    setSaveBusy(true); setFeatMsg(null)
    const next = Object.fromEntries(FEAT_KEYS.map((k) => [k, !!featDraft[k]]))
    try {
      await api(`/schools/${id}/features`, { method: 'PUT', body: JSON.stringify({ features: { ...feat, ...next } }) })
      setFeat((f) => ({ ...f, ...next }))
      setEditSec(null)
      setFeatMsg({ ok: true, text: '저장됨' })
    } catch (e) {
      setFeatMsg({ ok: false, text: '저장 실패 — ' + (e instanceof Error ? e.message : '다시 시도하세요') })
    }
    setSaveBusy(false)
  }

  async function handleDelete() {
    const name = data?.school.name ?? '이 학교'
    if (!window.confirm(`'${name}'을(를) 삭제할까요? 되돌릴 수 없습니다.`)) return
    try {
      await api(`/schools/${id}`, { method: 'DELETE' })
      nav('/')
    } catch (e) {
      alert(e instanceof Error ? e.message : '삭제 실패')
    }
  }

  if (loading) return <div className="page"><div className="tstate">불러오는 중…</div></div>
  if (error || !data) return <div className="page"><div className="tstate">오류: {error}</div></div>

  const s = data.school
  return (
    <div className="page rv">
      <div className="breadcrumb"><Link to="/schools">학교</Link> / <b>{s.name}</b></div>
      <div className="bar">
        <h2>{s.name}</h2>
        <span className={'pillx ' + (s.is_private ? 'doing' : 'ok')}>{s.is_private ? '사립' : '국공립'}</span>
        <div className="sp" />
        <Link to="/schools" className="pill"><ChevronLeft size={15} /> 학교 목록으로</Link>
      </div>

      {/* ===== 섹션 바로가기(앵커 칩) — '학교 정보 섹션으로 바로' 등 [feat#5] ===== */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '0 0 20px' }}>
        {SD_SECTIONS.map((sec) => (
          <button
            key={sec.id}
            type="button"
            className="pill"
            style={{ cursor: 'pointer', height: 32 }}
            onClick={() => scrollToSection(sec.id)}
          >
            {sec.label}
          </button>
        ))}
      </div>

      {/* ===== 학교 정보 — 보기: 요약 그리드 · 편집: 인라인 입력 [037] ===== */}
      <div className="ledger" id="sd-info" style={{ marginBottom: 24 }}>
        <div className="lh">
          <h2>학교 정보</h2>
          <div className="sp" />
          <SecBtns on={editSec === 'info'} busy={saveBusy} err={editSec === 'info' ? saveErr : ''}
            onEdit={() => openSec('info')} onCancel={closeSec} onSave={() => { void saveInfo() }} />
        </div>
        <div className="card-body">
          {editSec === 'info' && infoDraft ? (
            <>
            <div className="shub-infogrid">
              <label className="field"><span>학교(기관)명 *</span><input className="input" value={infoDraft.name} onChange={(e) => setInfoDraft({ ...infoDraft, name: e.target.value })} /></label>
              <label className="field"><span>구분</span>
                <select className="input" value={infoDraft.school_level ?? ''} onChange={(e) => setInfoDraft({ ...infoDraft, school_level: e.target.value })}>
                  <option value="">선택 안 함</option>
                  {SCHOOL_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </label>
              <label className="field"><span>설립 구분</span>
                <select className="input" value={infoDraft.is_private ? 'y' : 'n'} onChange={(e) => setInfoDraft({ ...infoDraft, is_private: e.target.value === 'y' })}>
                  <option value="n">국공립</option>
                  <option value="y">사립</option>
                </select>
              </label>
              <label className="field"><span>학교(기관)장</span><input className="input" value={infoDraft.principal ?? ''} onChange={(e) => setInfoDraft({ ...infoDraft, principal: e.target.value })} /></label>
              <label className="field"><span>관리감독자</span><input className="input" value={infoDraft.supervisor ?? ''} onChange={(e) => setInfoDraft({ ...infoDraft, supervisor: e.target.value })} /></label>
              <label className="field"><span>점검자</span><input className="input" value={infoDraft.manager ?? ''} onChange={(e) => setInfoDraft({ ...infoDraft, manager: e.target.value })} /></label>
              <label className="field"><span>안전점검기관</span><input className="input" value={infoDraft.inspection_agency ?? ''} onChange={(e) => setInfoDraft({ ...infoDraft, inspection_agency: e.target.value })} /></label>
              <label className="field"><span>교육생 수</span><input className="input" type="number" min={0} value={infoDraft.education_count ?? ''} onChange={(e) => setInfoDraft({ ...infoDraft, education_count: e.target.value === '' ? null : Number(e.target.value) })} /></label>
              <label className="field"><span>이메일</span><input className="input" value={infoDraft.email ?? ''} onChange={(e) => setInfoDraft({ ...infoDraft, email: e.target.value })} /></label>
              <label className="field shub-info-wide"><span>주소</span><input className="input" value={infoDraft.address ?? ''} onChange={(e) => setInfoDraft({ ...infoDraft, address: e.target.value })} /></label>
            </div>
            <div className="sd-danger">
              <span className="muted">이 학교(기관)와 대장 기록을 삭제합니다. 되돌릴 수 없습니다.</span>
              <button className="btn btn-ghost sd-del" onClick={handleDelete} disabled={saveBusy}>학교 삭제</button>
            </div>
            </>
          ) : (
            <div className="shub-infogrid view">
              <div className="kv"><b>구분</b><span>{info?.school_level || '—'}</span></div>
              <div className="kv"><b>설립 구분</b><span>{(info?.is_private ?? s.is_private) ? '사립' : '국공립'}</span></div>
              <div className="kv"><b>학교(기관)장</b><span>{info?.principal || '—'}</span></div>
              <div className="kv"><b>관리감독자</b><span>{info?.supervisor || '—'}</span></div>
              <div className="kv"><b>점검자</b><span>{info?.manager || '—'}</span></div>
              <div className="kv"><b>안전점검기관</b><span>{info?.inspection_agency || '—'}</span></div>
              <div className="kv"><b>교육생 수</b><span>{(info?.education_count ?? s.education_count) != null ? `${info?.education_count ?? s.education_count}명` : '—'}</span></div>
              <div className="kv"><b>이메일</b><span>{info?.email || '—'}</span></div>
              <div className="kv shub-info-wide"><b>주소</b><span style={{ whiteSpace: 'normal', wordBreak: 'keep-all' }}>{info?.address || s.address || '—'}</span></div>
            </div>
          )}

          {/* 학교 담당자(구 '행정선생님(담당자)') — /mail/school-contacts, 메일 수신자 프리필 + 앱 확인자 결재란 서명자 프리필 */}
          <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
              <b style={{ fontSize: 13.5 }}>학교 담당자 — 메일 수신·확인자 자동 입력</b>
              <InfoTip>메일 쓰기·현장앱 발송의 받는 사람과 앱 점검표 확인자 결재란 이름으로 자동 입력됩니다</InfoTip>
            </div>
            <div className="formrow">
              <label className="field" style={{ minWidth: 240 }}>
                <span>담당자 이메일</span>
                <input className="input" value={contact.email} placeholder="school@example.kr"
                  onChange={(e) => setContact({ ...contact, email: e.target.value })} />
              </label>
              <label className="field" style={{ minWidth: 140 }}>
                <span>담당자 이름</span>
                <input className="input" value={contact.name ?? ''} placeholder="홍길동"
                  onChange={(e) => setContact({ ...contact, name: e.target.value })} />
              </label>
              <label className="field" style={{ minWidth: 160 }}>
                <span>담당자 전화</span>
                <input className="input" value={contact.phone ?? ''} placeholder="010-0000-0000"
                  onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
              </label>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10 }}>
                <button className="btn btn-ghost" onClick={() => void saveContact()} disabled={ctBusy}>
                  {ctBusy ? '저장 중…' : '학교 담당자 저장'}
                </button>
                {ctMsg && <span className={'pillx ' + (ctMsg.ok ? 'ok' : 'late')} style={{ marginBottom: 6 }}>{ctMsg.text}</span>}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ===== 현장 메모 — 앱 플로팅 메모와 동일 문서(/field/school-memos) 열람·작성 ===== */}
      <div className="ledger" id="sd-memos" style={{ marginBottom: 24 }}>
        <div className="lh">
          <h2>현장 메모<InfoTip>점검자 앱의 [메모] 버튼과 실시간 공유 — 종사자 요청·조치 사항 기록</InfoTip></h2>
          <span className="pillx na">{memos.length}건</span>
          <div className="sp" />
        </div>
        <div className="card-body">
          {memoErr && <div className="login-err" style={{ marginBottom: 12 }}>{memoErr}</div>}
          {memos.length
            ? (
              <ul className="shub-notes" style={{ marginBottom: 14 }}>
                {memos.map((m) => {
                  const todo = (m.type ?? 'note') === 'todo'
                  const due = m.due ? MEMO_DUE_LABEL[m.due] : null
                  return (
                    <li key={m.id}>
                      {/* [G-5] 할 일 체크박스 + 유형 배지 + 기한 필 — 앱 메모 시트와 실시간 공유 */}
                      {todo && (
                        <input
                          type="checkbox"
                          checked={!!m.done}
                          onChange={() => void toggleMemoDone(m)}
                          title={m.done ? '미완료로 되돌리기' : '완료 처리'}
                          style={{ accentColor: 'var(--violet)', marginTop: 3, cursor: 'pointer' }}
                        />
                      )}
                      <span className={'pillx ' + (todo ? (m.done ? 'ok' : 'warn') : 'na')} style={{ whiteSpace: 'nowrap' }}>
                        {todo ? (m.done ? '완료' : '할 일') : '메모'}
                      </span>
                      {todo && due && !m.done && <span className="pillx late" style={{ whiteSpace: 'nowrap' }}>{due}</span>}
                      <span className="dt" style={{ whiteSpace: 'nowrap' }}>{fmtMemoTs(m.ts)}{m.by ? ` · ${m.by}` : ''}</span>
                      <span
                        className="tx"
                        style={{
                          whiteSpace: 'pre-wrap',
                          ...(todo && m.done ? { textDecoration: 'line-through', color: 'var(--muted)' } : {}),
                        }}
                      >
                        {m.text}
                      </span>
                      <button className="shub-del" title="삭제" onClick={() => void delMemo(m)}>✕</button>
                    </li>
                  )
                })}
              </ul>
            )
            : <div className="tstate" style={{ marginBottom: 14 }}>아직 현장 메모가 없습니다. 점검자 앱 또는 아래 입력으로 남길 수 있습니다.</div>}
          <div className="shub-noteform">
            <input
              className="input"
              placeholder="메모 입력 (예: 급식실 ○○님 요청 — 안전화 치수표 파일 송부)"
              value={memoText}
              maxLength={2000}
              onChange={(e) => setMemoText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void addMemo() }}
            />
            <button className="btn btn-primary" onClick={() => void addMemo()} disabled={memoBusy || !memoText.trim()}>
              {memoBusy ? '저장 중…' : '메모 추가'}
            </button>
          </div>
        </div>
      </div>

      <div className="ledger" id="sd-workers" style={{ marginBottom: 24 }}>
        <div className="lh">
          <h2>현업종사자</h2>
          <span className="pillx doing">총 {data.worker_total}명</span>
          {staff.length > 0
            ? <span className="pillx ok">명단 {staff.length}명</span>
            : <span className="pillx na">명단 없음</span>}
          <InfoTip>
            학교에서 받은 <b>엑셀 명단</b>을 올리면 사람 단위로 보관하고 파트별 인원수가 자동 계산됩니다.
            명단이 있으면 근골 증상조사표·위험성평가 청취조사 명단도 자리표시자 대신 <b>실명</b>으로 생성됩니다.
            연락처·생년월일은 기본 마스킹(***)이며 [개인정보 표시]를 켠 로그인 계정만 원문을 봅니다.
          </InfoTip>
          <div className="sp" />
          <label className="row" style={{ gap: 8, fontSize: 12.5, fontWeight: 600, color: 'var(--ink-2)', cursor: 'pointer' }}>
            <input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} /> 개인정보 표시
          </label>
          <button className="btn btn-ghost" onClick={() => setStaffModal(true)}>명단 업로드</button>
          {staff.length === 0 && (
            <SecBtns on={editSec === 'staff'} busy={saveBusy} err={editSec === 'staff' ? saveErr : ''}
              onEdit={() => openSec('staff')} onCancel={closeSec} onSave={() => { void saveStaff() }} />
          )}
        </div>
        <div className="twrap">
          {staff.length > 0 ? (
            <table className="tbl">
              <thead><tr>
                <th className="c" style={{ width: 44 }}>No</th>
                <th>성명</th><th>파트</th><th>현업업무</th><th>연락처</th>
                <th>생년월일</th><th className="c">60세 이상</th><th>특이사항</th>
              </tr></thead>
              <tbody>
                {staff.map((w, i) => (
                  <tr key={w.id} style={w.active ? undefined : { opacity: 0.55 }}>
                    <td className="c muted">{w.seq || i + 1}</td>
                    <td>
                      <b>{w.name}</b>
                      {w.is_nutrition_teacher && <span className="pillx warn" style={{ marginLeft: 6 }}>영양교사</span>}
                      {!w.active && <span className="pillx na" style={{ marginLeft: 6 }}>퇴사</span>}
                    </td>
                    <td><span className="pillx doing">{PART_LABEL[w.part] || w.part}</span></td>
                    <td>{w.job || <span className="muted">—</span>}</td>
                    <td className="muted">{w.contact || '—'}</td>
                    <td className="muted">{w.birth || '—'}</td>
                    <td className="c">{w.senior ? <span className="pillx warn">60세 이상</span> : <span className="muted">—</span>}</td>
                    <td className="muted">{w.note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
          <table className="tbl">
            <thead><tr><th>파트</th><th className="c">인원</th><th>연락처</th><th className="c">{editSec === 'staff' ? '영양교사' : '구분'}</th></tr></thead>
            <tbody>
              {editSec === 'staff'
                ? wDraft.map((r) => (
                  <tr key={r.part}>
                    <td><b>{PART_LABEL[r.part] || r.part}</b></td>
                    <td className="c">
                      <input className="input" type="number" min={0} value={r.count} style={{ width: 80 }} disabled={saveBusy}
                        onChange={(e) => patchW(r.part, { count: Number(e.target.value) })} />
                    </td>
                    <td>
                      <input className="input" type="text" value={r.contact} placeholder="연락처" disabled={saveBusy}
                        onChange={(e) => patchW(r.part, { contact: e.target.value })} style={{ maxWidth: 260 }} />
                    </td>
                    <td className="c">
                      <input type="checkbox" checked={r.is_nutrition_teacher} disabled={saveBusy}
                        onChange={(e) => patchW(r.part, { is_nutrition_teacher: e.target.checked })} />
                    </td>
                  </tr>
                ))
                : (
                  <>
                    {data.workers.map((w) => (
                      <tr key={w.id}>
                        <td><b>{PART_LABEL[w.part] || w.part}</b></td>
                        <td className="c">{w.count}</td>
                        <td>{w.contact || '—'}</td>
                        <td className="c">{w.is_nutrition_teacher ? <span className="pillx warn">영양교사</span> : <span className="muted">—</span>}</td>
                      </tr>
                    ))}
                    {data.workers.length === 0 && <tr><td colSpan={4}><div className="tstate">등록된 종사자가 없습니다. 이 칸의 [편집]에서 바로 입력하세요.</div></td></tr>}
                  </>
                )}
            </tbody>
          </table>
          )}
        </div>
      </div>

      <div className="grid2" style={{ marginBottom: 24 }}>
        <div className="ledger">
          <div className="lh">
            <h2>학교 특징</h2>
            <span className="pillx doing">해당 {FEAT_KEYS.filter((k) => (editSec === 'feat' ? featDraft : feat)[k]).length} / {FEAT_KEYS.length}항목</span>
            {featMsg && editSec !== 'feat' && <span className={'pillx ' + (featMsg.ok ? 'ok' : 'late')}>{featMsg.ok ? '✓ ' : ''}{featMsg.text}</span>}
            <div className="sp" />
            <SecBtns on={editSec === 'feat'} busy={saveBusy} err={editSec === 'feat' && featMsg && !featMsg.ok ? featMsg.text : ''}
              onEdit={() => openSec('feat')} onCancel={closeSec} onSave={() => { void saveFeat() }} />
          </div>
          <div className="card-body">
            {!FEAT_KEYS.some((k) => k in feat) && (
              <div className="sd-warn">이 학교의 학교 특징은 아직 저장되지 않았습니다 — 점검표 자동 해당없음이 적용되지 않습니다. [편집] → 있음/없음 확인 → [저장]을 누르면 적용됩니다.</div>
            )}
            {Object.entries(FEAT_GROUPS).map(([g, keys]) => (
              <div className="shub-fg" key={g}>
                <div className="t">{g} {editSec === 'feat' && <span className="auto">클릭하여 있음/없음 전환</span>}</div>
                <div className="shub-feat">
                  {keys.map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={'shub-f ' + ((editSec === 'feat' ? featDraft : feat)[k] ? 'yes' : 'no')}
                      onClick={editSec === 'feat' ? () => toggleFeat(k) : undefined}
                      title={editSec === 'feat' ? '클릭하여 있음/없음 전환' : undefined}
                      style={editSec === 'feat' ? undefined : { cursor: 'default' }}
                    >
                      <i /><span className="fk">{k}</span><b className="fv">{(editSec === 'feat' ? featDraft : feat)[k] ? '있음' : '없음'}</b>
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <div className="shub-fnote">
              <b>없음 {FEAT_KEYS.filter((k) => !(editSec === 'feat' ? featDraft : feat)[k]).length}항목</b>은 종사자 안전보건점검표(웹·현장앱)에서 관련 항목이 자동 '해당없음' 처리됩니다.
            </div>
          </div>
        </div>

        <div className="ledger">
          <div className="lh"><h2>특이사항</h2><span className="pillx na">{notes.length}건</span><div className="sp" />
            {editSec === 'notes'
              ? <button className="btn btn-primary sd-xs" onClick={closeSec}>완료</button>
              : <button className="btn btn-ghost sd-xs" onClick={() => openSec('notes')}><Pencil size={13} /> 편집</button>}
          </div>
          <div className="card-body">
            {notes.length
              ? (
                <ul className="shub-notes">
                  {notes.map((n, i) => (
                    <li key={i}>
                      <span className="dt">{n.date}</span>
                      <span className="tx">{n.text}</span>
                      {editSec === 'notes' && <button className="shub-del" title="삭제" onClick={() => saveNotes(notes.filter((_, idx) => idx !== i))}>✕</button>}
                    </li>
                  ))}
                </ul>
              )
              : <div className="tstate">기록된 특이사항이 없습니다.</div>}
            {editSec === 'notes' && (
            <div className="shub-noteform">
              <input className="input dt" type="date" value={noteDate} onChange={(e) => setNoteDate(e.target.value)} />
              <input
                className="input"
                placeholder="특이사항 메모 (예: 급식 덤웨이터 신규 설치 — 협착 위험 등록)"
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') addNote() }}
              />
              <button className="btn btn-ghost" onClick={addNote}>추가</button>
            </div>
            )}
          </div>
        </div>
      </div>

      <div className="ledger" id="sd-approval" style={{ marginBottom: 24 }}>
        <div className="lh">
          <h2>확인자</h2>
          <div className="sp" />
          {apEdit && (
            <button className="btn btn-ghost" onClick={() => { setSteps(defaultApproval(info)); setApMsg(null) }}>
              기본값({approvalLabel(info)})
            </button>
          )}
          {/* [118] 결재선 섹션 단독 [결재선 편집] — 페이지 [편집]을 누르지 않아도 바로 수정 */}
          <button className={apEdit ? 'btn btn-ghost sd-xs' : 'btn btn-ghost sd-xs'} onClick={() => { setApEdit((v) => !v); setApMsg(null) }}>
            {apEdit ? '편집 닫기' : <><Pencil size={13} /> 편집</>}
          </button>
        </div>
        <div className="card-body">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 16 }}>
            {steps.length
              ? steps.map((st, i) => (
                <span key={i} style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                  {i > 0 && <span style={{ color: 'var(--ink-2)', fontWeight: 700 }}>→</span>}
                  <span className="pillx">{st.title || '직책'}{st.name ? ` ${st.name}` : ''}</span>
                </span>
              ))
              : <span className="muted">등록된 확인자가 없습니다.</span>}
          </div>
          {/* 편집 영역은 적정 폭으로 제한 — 와이드 화면에서 입력칸이 무한정 늘어나지 않게 */}
          {apEdit && (
          <div style={{ maxWidth: 640 }}>
            {/* [118] 직책(추천 목록 + 직접 입력)·성명·순서 이동·삭제 — 1~3단계 */}
            <datalist id="approval-title-suggest">
              {APPROVAL_TITLE_SUGGEST.map((t) => <option key={t} value={t} />)}
            </datalist>
            {steps.map((st, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '32px 180px 1fr 36px 36px 42px', gap: 8, alignItems: 'center', marginBottom: 10 }}>
                <span className="pillx">{i + 1}</span>
                <input className="input" list="approval-title-suggest" placeholder="직책 (예: 행정실장)" value={st.title} onChange={(e) => setStep(i, { title: e.target.value })} />
                <input className="input" placeholder="성명" value={st.name} onChange={(e) => setStep(i, { name: e.target.value })} />
                <button className="btn btn-ghost" title="위로" disabled={i === 0} onClick={() => moveStep(i, -1)} style={{ padding: 0, width: 36 }}>↑</button>
                <button className="btn btn-ghost" title="아래로" disabled={i === steps.length - 1} onClick={() => moveStep(i, 1)} style={{ padding: 0, width: 36 }}>↓</button>
                <button className="btn btn-ghost" title={steps.length <= APPROVAL_MIN ? '최소 1단계는 필요합니다' : '삭제'} disabled={steps.length <= APPROVAL_MIN} onClick={() => removeStep(i)} style={{ padding: 0, width: 42 }}><Trash2 size={15} /></button>
              </div>
            ))}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 6 }}>
              <button className="btn btn-ghost" onClick={addStep} disabled={steps.length >= APPROVAL_MAX} title={steps.length >= APPROVAL_MAX ? '최대 3단계까지 지정할 수 있습니다' : ''}>＋ 단계 추가</button>
              <span className="muted" style={{ fontSize: 12 }}>{steps.length}/{APPROVAL_MAX}단계</span>
              <div style={{ flex: 1 }} />
              {apMsg && <span style={{ fontSize: 12.5, fontWeight: 600, color: apMsg.ok ? 'var(--ok)' : 'var(--red)' }}>{apMsg.text}</span>}
              <button className="btn btn-primary" onClick={saveApproval} disabled={apBusy}>{apBusy ? '저장 중…' : '저장'}</button>
            </div>
          </div>
          )}
        </div>
      </div>

      {/* [197] 기계·기구 및 설비 — 위험성평가 유해위험정보로 연동 */}
      {id && <SchoolEquipCard sid={id} />}

      <div className="grid2">
        <div className="ledger">
          <div className="lh"><h2>MSDS<InfoTip>공정(급식·시설·미화·통학·당직)별 취급 화학물질입니다. 위험성평가 [유해위험정보]의 유해화학물질에 자동으로 불러옵니다.</InfoTip></h2><div className="sp" /><button className="btn btn-ghost sd-xs" onClick={() => setMsdsModal(true)}><Plus size={13} /> 추가</button></div>
          <div className="card-body">
            {data.msds.length
              ? data.msds.map((m) => <div className="kv" key={m.id}><b>{m.area}</b><span>{m.substances.join(', ') || '—'}</span></div>)
              : <div className="tstate">등록된 MSDS가 없습니다.</div>}
          </div>
        </div>
        <div className="ledger">
          <div className="lh"><h2>산재 현황</h2><div className="sp" /><button className="btn btn-ghost sd-xs" onClick={() => setAccidentModal(true)}><Plus size={13} /> 추가</button></div>
          <div className="card-body">
            {data.accidents.length
              ? data.accidents.map((a) => <div className="kv" key={a.id}><b>{a.date}</b><span>{a.description}{a.part ? ` · ${PART_LABEL[a.part] || a.part}` : ''}</span></div>)
              : <div className="tstate">산재 이력이 없습니다.</div>}
          </div>
        </div>
      </div>

      <div className="ledger" id="sd-history" style={{ marginTop: 24 }}>
        <div className="lh">
          <h2>점검자 이력</h2>
          <span className="pillx na">{mgrRows.length}건</span>
          <div className="sp" />
          <input ref={csvRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={onCsvFile} />
          {(
            <>
              <button className="btn btn-ghost sd-xs" onClick={() => csvRef.current?.click()} disabled={mgrBusy}>CSV 업로드</button>
              <button className="btn btn-ghost sd-xs" onClick={() => { setMgrEdit(mgrRows.length ? mgrRows.map((r) => ({ ...r })) : [{ start: '', end: '', name: '', note: '' }]); setMgrErr(''); setMgrModal(true) }}><Pencil size={13} /> 편집</button>
            </>
          )}
        </div>
        <div className="card-body">
          {mgrErr && <div className="login-err" style={{ marginBottom: 12 }}>{mgrErr}</div>}
          {mgrRows.length
            ? (
              <div className="shub-mh">
                {[...mgrRows]
                  .sort((a, b) => (b.start || '').localeCompare(a.start || ''))
                  .map((r, i) => (
                    <div className={'shub-mh-row' + (!r.end ? ' now' : '')} key={i}>
                      <span className="term">{r.start || '—'} ~ {r.end || '현재'}</span>
                      <span className="nm">{r.name}</span>
                      {!r.end && <span className="pillx ok">현재 담당</span>}
                      {r.note && <span className="note">{r.note}</span>}
                    </div>
                  ))}
              </div>
            )
            : <div className="tstate">점검자 이력이 없습니다. 편집 또는 CSV 업로드로 등록하세요. (CSV 형식: 시작일,종료일,이름,비고)</div>}
        </div>
      </div>

      <div className="grid2" id="sd-works" style={{ marginTop: 24 }}>
        <div className="ledger">
          <div className="lh"><h2>5대 업무 진행이력</h2><div className="sp" /><span className="pillx doing">실데이터 연동</span></div>
          <div className="card-body shub-works">
            {!worksLoaded && <div className="tstate">불러오는 중…</div>}
            {worksLoaded && works.length === 0 && <div className="tstate">조회 가능한 업무 데이터가 없습니다.</div>}
            {worksLoaded && works.length > 0 && (
              <>
                <div className="hrow head"><span>업무</span><span>진행 요약</span><span>최근 일자</span><span className="st">상태</span></div>
                {works.map((w) => (
                  <div className="hrow" key={w.key}>
                    <span className="task">{w.name}</span>
                    <span className="sum">{w.summary}</span>
                    <span className={'dt' + (w.date === '—' ? ' none' : '')}>{w.date}</span>
                    <span className="st"><span className={'pillx ' + w.cls}>{w.label}</span></span>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>

        <div className="ledger">
          <div className="lh"><h2>월별 방문 기록</h2><div className="sp" /><span className="pillx na">{visits.length}회</span></div>
          <div className="card-body">
            {visits.length
              ? (
                <div className="shub-visits">
                  {[...visits]
                    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
                    .map((v) => (
                      <div className="shub-vrow" key={v.id}>
                        <span className="mo">{(v.date || '').slice(0, 7).replace('-', '.')}</span>
                        <span className="tx">{(v.date || '').slice(8, 10)}일 · {v.visitor || '방문'} <small>{v.purpose}</small></span>
                      </div>
                    ))}
                </div>
              )
              : <div className="tstate">등록된 방문 기록이 없습니다.</div>}
          </div>
        </div>
      </div>

      <div className="ledger" style={{ marginTop: 24 }}>
        <div className="lh"><h2>월별 진행 이력</h2><div className="sp" /><button className="btn btn-ghost sd-xs" onClick={() => setHistoryModal(true)}><Plus size={13} /> 추가</button></div>
        <div className="card-body">
          {data.histories.length
            ? (
              <div className="tl">
                {data.histories.map((h) => (
                  <div className="row" key={h.id}>
                    <div className="mo">{h.month}</div>
                    <div><b>{h.content || '—'}</b>{h.memo && <span className="muted"> · {h.memo}</span>}</div>
                  </div>
                ))}
              </div>
            )
            : <div className="tstate">진행 이력이 없습니다.</div>}
        </div>
      </div>

      {staffModal && (
        <StaffRosterModal
          schoolId={id || ''}
          schoolName={data?.school.name}
          onClose={() => setStaffModal(false)}
          onSaved={() => setReload((r) => r + 1)}
        />
      )}
      {msdsModal && (
        <MsdsFormModal
          schoolId={id || ''}
          onClose={() => setMsdsModal(false)}
          onSaved={() => setReload((r) => r + 1)}
        />
      )}
      {accidentModal && (
        <AccidentFormModal
          schoolId={id || ''}
          onClose={() => setAccidentModal(false)}
          onSaved={() => setReload((r) => r + 1)}
        />
      )}
      {historyModal && (
        <HistoryFormModal
          schoolId={id || ''}
          onClose={() => setHistoryModal(false)}
          onSaved={() => setReload((r) => r + 1)}
        />
      )}
      {mgrModal && (
        <Modal
          title="점검자 이력 편집"
          wide
          onClose={() => setMgrModal(false)}
          footer={(
            <>
              <button className="btn btn-ghost" onClick={() => setMgrModal(false)} disabled={mgrBusy}>취소</button>
              <button className="btn btn-primary" onClick={saveMgrModal} disabled={mgrBusy}>{mgrBusy ? '저장 중…' : '전체 저장'}</button>
            </>
          )}
        >
          {mgrErr && <div className="login-err" style={{ marginBottom: 12 }}>{mgrErr}</div>}
          <p className="muted" style={{ marginTop: 0 }}>저장 시 전체 이력이 교체됩니다. 종료일이 비어 있으면 현재 점검자로 표시됩니다.</p>
          <div style={{ display: 'grid', gridTemplateColumns: '150px 150px 1fr 1fr 42px', gap: 8, alignItems: 'center', marginBottom: 8, fontSize: 11.5, fontWeight: 700, color: 'var(--muted)' }}>
            <span>시작일</span><span>종료일</span><span>이름</span><span>비고</span><span />
          </div>
          {mgrEdit.map((r, i) => (
            <div key={i} style={{ display: 'grid', gridTemplateColumns: '150px 150px 1fr 1fr 42px', gap: 8, alignItems: 'center', marginBottom: 8 }}>
              <input className="input" type="date" value={r.start} onChange={(e) => setMgrEdit((prev) => prev.map((x, idx) => idx === i ? { ...x, start: e.target.value } : x))} />
              <input className="input" type="date" value={r.end} onChange={(e) => setMgrEdit((prev) => prev.map((x, idx) => idx === i ? { ...x, end: e.target.value } : x))} />
              <input className="input" placeholder="점검자 이름" value={r.name} onChange={(e) => setMgrEdit((prev) => prev.map((x, idx) => idx === i ? { ...x, name: e.target.value } : x))} />
              <input className="input" placeholder="비고 (선택)" value={r.note ?? ''} onChange={(e) => setMgrEdit((prev) => prev.map((x, idx) => idx === i ? { ...x, note: e.target.value } : x))} />
              <button className="btn btn-ghost" title="행 삭제" style={{ padding: 0, width: 42 }} onClick={() => setMgrEdit((prev) => prev.filter((_, idx) => idx !== i))}><Trash2 size={15} /></button>
            </div>
          ))}
          <button className="btn btn-ghost" onClick={() => setMgrEdit((prev) => [...prev, { start: '', end: '', name: '', note: '' }])}>＋ 행 추가</button>
        </Modal>
      )}
    </div>
  )
}

/* [174] 칸 머리 버튼 — 보기: [편집] / 편집 중: [취소] [저장] */
function SecBtns({ on, busy, err, onEdit, onCancel, onSave }: {
  on: boolean; busy: boolean; err?: string; onEdit: () => void; onCancel: () => void; onSave: () => void
}) {
  if (!on) return <button className="btn btn-ghost sd-xs" onClick={onEdit}><Pencil size={13} /> 편집</button>
  return (
    <span className="sd-secbtns">
      {err && <span className="sd-err">{err}</span>}
      <button className="btn btn-ghost sd-xs" onClick={onCancel} disabled={busy}>취소</button>
      <button className="btn btn-primary sd-xs" onClick={onSave} disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
    </span>
  )
}
