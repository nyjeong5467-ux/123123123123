// 홈 — 발주처 프로토타입(school-safety-ledger-pc.html v-home)의 React 포팅.
// 구성: 연간 법정업무 사이클 히어로 · 공지사항 · 산재 알림(익명) · 학교 방문률 ·
//       월간 캘린더(계획=localStorage, 실적=/visits) · 오늘 방문 · 기한 알림 · 담당 학교 표.
// 스타일: 보라 디자인 시스템(tokens.css) 기반 hm- 클래스(home.css) + 기존 .page/.ledger/.tbl 재사용.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Activity,
  AlarmClock,
  BarChart3,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  GripVertical,
  LayoutGrid,
  Megaphone,
  Paperclip,
  Plus,
  Siren,
  StickyNote,
  X,
} from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { HqInboxList, HqPastModal, useHqInbox } from '../features/contact/HqInbox'
import { useTableQuery, type FilterDef } from '../lib/useTableQuery'
import { FilterBar, Pagination, SortableTh } from '../components/table'
import { Modal } from '../components/Modal'
import { NoticeAllModal, NoticeDetailModal, noticePreview } from '../features/notice/NoticeModals'
import { FilePicker } from '../components/FilePicker'
import { SchoolFormModal } from '../components/SchoolFormModal'
import { SchoolScopePicker, type PickSchool } from '../components/SchoolScopePicker'
import { ChosungPicker } from '../components/ChosungPicker'
import { useAffiliationScope } from '../lib/affiliationScope'
import { dedupeStories, groupByIssue, scoreRelevance, withinRetention, type RelevanceTag } from '../lib/accidentRelevance'
import { AY_MONTH_NO, CycleHero, CYCLE_DOC_DEFAULT, migrateCycleDoc, type CycleDoc } from '../components/CycleHero'
import { TodayHero } from '../components/TodayHero'
import { HomePopupGate } from '../components/HomePopup'
import './../styles/home.css'
import { isInspectorAcct, roleIf, seesAll } from '../lib/perms'
import { registerSchools, schoolLabel } from '../lib/schoolLabel'

/* ===================== 타입 ===================== */
type School = {
  id: string
  name: string
  school_level?: string
  manager?: string
  inspection_agency?: string // 소속(국민안전기술원/한국산업안전협회) — 전체학교 스코프
  address?: string
  assigned_inspector_id?: string // 담당 점검자 (로그인 ID)
}
type Visit = { id: string; school_id: string; date: string; visitor?: string; purpose?: string }
type NoticeFile = { name: string }
type Notice = {
  id: string
  title: string
  body?: string
  files?: NoticeFile[]
  pinned?: boolean
  created_at?: string
}
// 산재는 익명 알림 — school_masked 외 학교 식별 필드는 표시하지 않는다(0709 회의 보안 결정).
type Accident = {
  id: string
  school_masked?: string
  date?: string
  description?: string
  summary?: string // [146] 산재내역 '개요' (예: 실습실 절단 사고(경미))
  kind?: 'accident' | 'disease'
  created_at?: string
}
// KOSHA 국내재해사례(공개 사례집) — 홈 산재 알림 기본 노출용.
type KoshaCase = {
  title: string
  contents: string
  business: string
  boardno: string
}
// [137] 산재 관련 뉴스 — 백엔드 GET /accidents/news (학교 업무 관련 기사만, 최신순)
type NewsItem = { source: 'news'; title: string; summary?: string; url: string; date: string; publisher?: string; tags?: RelevanceTag[]; score?: number; related?: number; issue?: string }
const FEED_REFRESH_MS = 10 * 60 * 1000 // 10분마다 갱신
// tasks: 그 학교에서 그날 할 업무(비면 전체). 현장앱 자동세션이 이 문서(visit-plans-{login})를 읽어
// 오늘 방문 학교와 학교별 업무를 구성한다 — 업무는 학교마다 고른다(누락 확인용).
type Plan = { id: string; name: string; school_id?: string; tasks?: string[] }
const PLAN_TASKS: { key: string; label: string }[] = [
  { key: 'inspection', label: '안전점검' }, { key: 'risk', label: '위험성평가' }, { key: 'musculo', label: '근골격계' },
  { key: 'education', label: '교육' }, { key: 'compliance', label: '이행점검' },
]
type HomeAlert = { level: 'danger' | 'warn' | 'info'; title: string; sub: string }

/* ===================== 상수 · 헬퍼 ===================== */
const LS_PLANS = 'hq_home_visit_plans_v1'
const DOW_LABELS = ['일', '월', '화', '수', '목', '금', '토']
const MONTH_EN = ['MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC', 'JAN', 'FEB']

// 연간 법정업무 사이클: 데이터 모델·기본값·인터랙티브 에디터는 components/CycleHero.tsx

const pad2 = (n: number) => String(n).padStart(2, '0')
const toYmd = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
// 학년도 내 월 순서: 3월=0 … 2월=11
const ayIdx = (month: number) => (month + 9) % 12

function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  } catch {
    /* ignore */
  }
  return String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8)
}

// 구 localStorage 계획(v1) — 서버(/ops/docs/visit-plans) 도입 전 데이터를 1회 이관용으로만 읽음
function loadLegacyPlans(): Record<string, Plan[]> {
  try {
    const raw = localStorage.getItem(LS_PLANS)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, Plan[]>) : {}
  } catch {
    return {}
  }
}

/* ===================== 담당 학교 표 설정 (모듈 상수 — 접근자 안정) ===================== */
const LEVELS = ['유', '초', '중', '고', '기타']
const LEVEL_ORDER: Record<string, number> = { 유: 0, 초: 1, 중: 2, 고: 3, 기타: 4 }
const SCH_FILTERS: FilterDef<School>[] = [
  {
    key: 'level',
    label: '구분',
    options: LEVELS.map((l) => ({ value: l, label: l })),
    accessor: (r) => r.school_level ?? '',
  },
]
const SCH_SORTS = {
  name: (r: School) => r.name,
  level: (r: School) => LEVEL_ORDER[r.school_level ?? ''] ?? 99,
  manager: (r: School) => r.manager ?? '',
}

/* ===================== 홈 레이아웃 커스텀 (블록 순서·크기) [031] ===================== */
// 6열 그리드 기준 폭: 2=1/3 · 3=1/2 · 4=2/3 · 6=전체
type HomeBlockId = 'today' | 'notices' | 'accidents' | 'calendar' | 'week' | 'deadlines'
type HomeBlock = { id: HomeBlockId; w: 2 | 3 | 4 | 6 }
const HOME_BLOCK_NAME: Record<HomeBlockId, string> = {
  today: '오늘의 할 일', notices: '공지사항', accidents: '산재 알림',
  calendar: '캘린더', week: '이번 주 방문 예정', deadlines: '기한 알림',
}
const HOME_W_STEPS: HomeBlock['w'][] = [2, 3, 4, 6]
const HOME_W_LABEL: Record<HomeBlock['w'], string> = { 2: '1/3', 3: '1/2', 4: '2/3', 6: '전체' }
const HOME_LAYOUT_DEFAULT: HomeBlock[] = [
  { id: 'today', w: 4 }, { id: 'notices', w: 2 },
  { id: 'calendar', w: 4 }, { id: 'week', w: 2 },
  { id: 'deadlines', w: 3 }, { id: 'accidents', w: 3 },
]
// 서버 문서 → 검증된 레이아웃 (알 수 없는 블록 제거·누락 블록 기본값으로 보충)
function normalizeLayout(raw: unknown): HomeBlock[] {
  const arr = Array.isArray((raw as { blocks?: unknown })?.blocks) ? ((raw as { blocks: unknown[] }).blocks) : []
  const out: HomeBlock[] = []
  for (const b of arr) {
    const cand = b as { id?: string; w?: number }
    if (!cand?.id || !(cand.id in HOME_BLOCK_NAME) || out.some((x) => x.id === cand.id)) continue
    const w = (HOME_W_STEPS as number[]).includes(cand.w ?? 0) ? (cand.w as HomeBlock['w']) : 3
    out.push({ id: cand.id as HomeBlockId, w })
  }
  for (const d of HOME_LAYOUT_DEFAULT) if (!out.some((b) => b.id === d.id)) out.push({ ...d })
  return out
}

/* ===================== 페이지 ===================== */
export function Home() {
  const nav = useNavigate()

  // 오늘 기준값 — 렌더 간 고정.
  const [today] = useState(() => new Date())
  const TODAY_YMD = toYmd(today)
  const CUR_MONTH = today.getMonth() + 1
  const AY = CUR_MONTH >= 3 ? today.getFullYear() : today.getFullYear() - 1
  const curAyIdx = ayIdx(CUR_MONTH)

  // 학년도 12개월(3월~익년 2월) 목록.
  const AY_MONTHS = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const m = ((i + 2) % 12) + 1
        const y = m >= 3 ? AY : AY + 1
        return { y, m, key: `${y}-${pad2(m)}`, label: `${m}월` }
      }),
    [AY],
  )

  /* ---- 데이터 로드 (백엔드 병렬 구현 중 — 실패 시 빈 상태) ---- */
  const [schools, setSchools] = useState<School[]>([])
  const [visits, setVisits] = useState<Visit[]>([])
  const [notices, setNotices] = useState<Notice[]>([])
  const [accidents, setAccidents] = useState<Accident[]>([])
  const [koshaCases, setKoshaCases] = useState<KoshaCase[]>([])
  const [news, setNews] = useState<NewsItem[]>([])
  const [feedAt, setFeedAt] = useState('') // [137] 마지막 갱신 시각(HH:MM)
  const [loading, setLoading] = useState(true)
  const [noticeReload, setNoticeReload] = useState(0)
  const [dataReload, setDataReload] = useState(0)

  useEffect(() => {
    let alive = true
    Promise.all([
      api<School[]>('/schools').then(registerSchools).catch(() => [] as School[]),
      api<Visit[]>('/visits').catch(() => [] as Visit[]),
      api<Accident[]>('/accidents').catch(() => [] as Accident[]),
    ]).then(([s, v, a]) => {
      if (!alive) return
      setSchools(Array.isArray(s) ? s : [])
      setVisits(Array.isArray(v) ? v : [])
      setAccidents(Array.isArray(a) ? a : [])
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [dataReload])

  useEffect(() => {
    let alive = true
    api<Notice[]>('/notices')
      .then((n) => {
        if (alive) setNotices(Array.isArray(n) ? n : [])
      })
      .catch(() => {
        if (alive) setNotices([])
      })
    return () => {
      alive = false
    }
  }, [noticeReload])

  // [137] 산재 알림 실시간 피드 — ① 산재 관련 뉴스(/accidents/news) ② KOSHA 국내재해사례(/accidents/kosha/cases).
  //       둘 다 '학교 업무(급식·조리·시설·미화·통학 등) + 사고 유형'이 함께 있는 것만 노출(lib/accidentRelevance).
  //       외부 연동이라 별도·비차단 로드, 10분마다 갱신. 백엔드에 경로가 없거나 실패하면 해당 출처만 조용히 생략.
  useEffect(() => {
    let alive = true
    const load = () => {
      api<{ items: NewsItem[] }>('/accidents/news?limit=10')
        .then((r) => {
          if (!alive) return
          const list = (Array.isArray(r?.items) ? r.items : [])
            .filter((n) => withinRetention(n.date)) // [143] 보도 3개월 지난 기사는 자동 제외(저장·누적 안 함)
            .map((n) => ({ ...n, rel: scoreRelevance(n.title, n.summary) }))
            .filter((n) => n.rel.ok) // [138] 다른 지역(대전 등) 기사는 여기서 제외 — 전남 + 지역 언급 없는 전국 기사만
            .sort((a, b) => Number(b.rel.region === 'local') - Number(a.rel.region === 'local') || b.date.localeCompare(a.date))
            .map(({ rel, ...n }) => ({ ...n, tags: rel.tags }))
          setNews(groupByIssue(dedupeStories(list)).sort((a, b) => Number((b.issue ?? '').startsWith('전남')) - Number((a.issue ?? '').startsWith('전남')) || b.date.localeCompare(a.date))) // [142] 같은 주제 기사는 1건으로(관련 N건) · 전남 우선 정렬 유지
        })
        .catch(() => { if (alive) setNews([]) })
      api<{ items: KoshaCase[] }>('/accidents/kosha/cases?pageNo=1&numOfRows=50')
        .then((r) => {
          if (!alive) return
          const list = (Array.isArray(r?.items) ? r.items : [])
            .map((k) => ({ k, rel: scoreRelevance(k.title, k.contents, k.business) }))
            .filter((x) => x.rel.ok)
            .sort((a, b) => b.rel.score - a.rel.score)
            .map((x) => x.k)
          setKoshaCases(list)
        })
        .catch(() => { if (alive) setKoshaCases([]) })
        .finally(() => {
          if (!alive) return
          const d = new Date()
          setFeedAt(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)
        })
    }
    load()
    const t = window.setInterval(load, FEED_REFRESH_MS)
    return () => {
      alive = false
      window.clearInterval(t)
    }
  }, [])

  const schoolName = useMemo(() => {
    const m = new Map<string, string>()
    schools.forEach((s) => m.set(s.id, s.name))
    return m
  }, [schools])

  /* ---- 월별 방문률 (같은 달 재방문은 1회로 계산 — 학교 distinct) ---- */
  const monthVisited = useMemo(
    () =>
      AY_MONTHS.map(({ key }) => {
        const ids = new Set<string>()
        visits.forEach((v) => {
          if ((v.date || '').startsWith(key)) ids.add(v.school_id)
        })
        return ids.size
      }),
    [AY_MONTHS, visits],
  )
  const totalSchools = schools.length
  const curVisited = monthVisited[curAyIdx] ?? 0
  const unvisited = Math.max(0, totalSchools - curVisited)
  const curPct = totalSchools ? Math.round((curVisited / totalSchools) * 100) : 0

  /* ---- 연간 법정업무 사이클(서버 문서, 인터랙티브 에디터는 CycleHero) ---- */
  /* ---- 홈 레이아웃 커스텀: 사용자별 서버 문서(/ops/docs/home-layout-{login}) 저장 [031] ---- */
  const { user } = useAuth()

  /* ---- 시간대별 인사말 [033] — 이름은 계정 목록(/users)에서 조회, 실패 시 로그인 ID ---- */
  const [displayName, setDisplayName] = useState('')
  useEffect(() => {
    let alive = true
    const fallback = user ? (user.login === 'admin' ? '관리자' : user.login) : ''
    api<{ login_id?: string; name?: string }[]>('/users/roster')
      .then((list) => {
        if (!alive) return
        const me = Array.isArray(list) ? list.find((u) => u.login_id === user?.login) : null
        setDisplayName(me?.name || fallback)
      })
      .catch(() => { if (alive) setDisplayName(fallback) })
    return () => { alive = false }
  }, [user])
  const greeting = useMemo(() => {
    const h = today.getHours()
    if (h >= 5 && h < 11) return { main: '좋은 아침이에요!', sub: '오늘도 우리 학교들의 안전, 힘차게 지키러 가볼까요?' }
    if (h >= 11 && h < 14) return { main: '맛있는 점심 드셨나요?', sub: '든든하게 충전했으니, 오후 방문길도 안전 운전이에요!' }
    if (h >= 14 && h < 18) return { main: '활기찬 오후예요!', sub: '잠깐 스트레칭 한 번 하고, 남은 점검도 안전하게 마무리해요.' }
    if (h >= 18 && h < 22) return { main: '오늘도 정말 수고 많으셨어요!', sub: '덕분에 학교가 한 뼘 더 안전해진 하루였어요. 편안한 저녁 보내세요.' }
    return { main: '늦은 시간까지 애쓰시네요!', sub: '안전은 충분한 휴식에서 시작돼요. 오늘은 푹 쉬어요.' }
  }, [today])
  const layoutKey = `home-layout-${user?.login ?? 'anon'}`
  // 방문계획은 계정별 문서 — 홈 등록이 전체 직원에게 뜨지 않도록(공유 visit-plans → 계정별).
  const visitPlansKey = `visit-plans-${user?.login ?? 'anon'}`
  const [layout, setLayout] = useState<HomeBlock[]>(HOME_LAYOUT_DEFAULT)
  const [layoutDraft, setLayoutDraft] = useState<HomeBlock[]>(HOME_LAYOUT_DEFAULT)
  const [layoutEdit, setLayoutEdit] = useState(false)
  const [layoutBusy, setLayoutBusy] = useState(false)
  useEffect(() => {
    let alive = true
    api<{ doc: Record<string, unknown> }>(`/ops/docs/${layoutKey}`)
      .then((r) => { if (alive) setLayout(normalizeLayout(r.doc)) })
      .catch(() => {}) // 저장본 없으면 기본 레이아웃
    return () => { alive = false }
  }, [layoutKey])
  // 드래그로 위치 이동 (아이폰 홈처럼 끌어서 재배치 — 지나가는 블록 자리로 즉시 끼워넣기)
  const [dragId, setDragId] = useState<HomeBlockId | null>(null)
  const dragOverBlock = (overId: HomeBlockId) =>
    setLayoutDraft((d) => {
      if (!dragId || dragId === overId) return d
      const from = d.findIndex((b) => b.id === dragId)
      const to = d.findIndex((b) => b.id === overId)
      if (from < 0 || to < 0) return d
      const next = [...d]
      const [m] = next.splice(from, 1)
      next.splice(to, 0, m)
      return next
    })
  const resizeBlock = (i: number, dir: -1 | 1) =>
    setLayoutDraft((d) => {
      const next = [...d]
      const cur = HOME_W_STEPS.indexOf(next[i].w)
      const w = HOME_W_STEPS[Math.min(HOME_W_STEPS.length - 1, Math.max(0, cur + dir))]
      next[i] = { ...next[i], w }
      return next
    })
  const saveLayout = async () => {
    setLayoutBusy(true)
    try {
      await api(`/ops/docs/${layoutKey}`, { method: 'PUT', body: JSON.stringify({ doc: { blocks: layoutDraft } }) })
      setLayout(layoutDraft)
      setLayoutEdit(false)
    } catch { /* 저장 실패 시 편집 모드 유지 */ }
    setLayoutBusy(false)
  }

  const [cycleDoc, setCycleDoc] = useState<CycleDoc>(CYCLE_DOC_DEFAULT)
  useEffect(() => {
    let alive = true
    api<{ doc: Record<string, unknown> }>('/ops/docs/annual-cycle')
      .then((d) => { if (alive) setCycleDoc(migrateCycleDoc(d.doc)) })
      .catch(() => {})
    return () => { alive = false }
  }, [])
  async function saveCycleDoc(doc: CycleDoc) {
    await api('/ops/docs/annual-cycle', { method: 'PUT', body: JSON.stringify({ doc }) })
    setCycleDoc(doc)
  }

  const alerts = useMemo<HomeAlert[]>(() => {
    const out: HomeAlert[] = []
    if (totalSchools > 0 && unvisited > 0) {
      out.push({
        level: today.getDate() >= 20 ? 'danger' : 'warn',
        title: `${CUR_MONTH}월 안전점검 미방문 ${unvisited}개교`,
        sub: '매월 1회 방문 점검 · 월말까지 완료하세요',
      })
    }
    for (const row of cycleDoc.rows) {
      if (!row.auto || !row.bars[0]) continue
      const b = row.bars[0]
      const sM = AY_MONTH_NO[b.s], eM = AY_MONTH_NO[b.e]
      if (curAyIdx === b.e) {
        out.push({
          level: 'danger',
          title: `${row.name} 보고서 제출 마감 (${eM}월)`,
          sub: `${sM}월 착수분 · 이번 달 말까지 제출`,
        })
      } else if (curAyIdx >= b.s && curAyIdx < b.e) {
        out.push({ level: 'warn', title: `${row.name} 진행 중 · ${eM}월 제출`, sub: row.sub })
      } else if (curAyIdx + 1 === b.s) {
        out.push({ level: 'info', title: `${row.name} 다음 달(${sM}월) 착수`, sub: `${row.sub} · 사전 준비` })
      }
    }
    out.push({
      level: 'info',
      title: '이행점검 · 교육청 공지 시 시행',
      sub: '반기 1회 (상·하반기) · 공지 하달 시 즉시 안내',
    })
    return out
    // curAyIdx/CUR_MONTH/today는 렌더 간 고정
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalSchools, unvisited, cycleDoc])

  /* ---- 캘린더: 계획(/ops/docs/visit-plans 서버 저장) + 실적(/visits) 하이브리드 ---- */
  const [plans, setPlans] = useState<Record<string, Plan[]>>({})
  const [plansReady, setPlansReady] = useState(false)
  useEffect(() => {
    let alive = true
    setPlansReady(false)   // 계정 전환 시 이전 계정 계획을 새 계정 문서로 덮어쓰지 않도록
    api<{ doc: Record<string, Plan[]> }>('/ops/docs/' + visitPlansKey)
      .then((d) => {
        if (!alive) return
        setPlans(d.doc && Object.keys(d.doc).length ? d.doc : {})
        setPlansReady(true)
      })
      .catch(() => { if (alive) { setPlans(loadLegacyPlans()); setPlansReady(true) } })
    return () => { alive = false }
  }, [visitPlansKey])
  useEffect(() => {
    if (!plansReady) return   // 초기 로드 전 빈 상태로 서버를 덮어쓰지 않도록 가드
    void api('/ops/docs/' + visitPlansKey, {
      method: 'PUT', body: JSON.stringify({ doc: plans }),
    }).catch(() => { /* 저장 실패는 무시 — 세션 내 상태로 동작 */ })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans, visitPlansKey])

  // 점검 일정(schedules) 오버레이 — 로그인 점검자 '본인 이름'으로 홈 캘린더에 표시.
  // 점검자는 /users 권한이 없어 로그인ID로 표시되므로, /auth/me 의 실제 이름으로 매칭한다.
  const [myName, setMyName] = useState('')
  const [myRole, setMyRole] = useState('')
  type SchedDoc = Record<string, Record<string, Record<string, { schools?: string[]; note?: string; region?: string }>>>
  const [sched, setSched] = useState<SchedDoc>({})
  useEffect(() => {
    api<{ name?: string; role?: string }>('/auth/me').then((d) => { setMyName(d.name || ''); setMyRole(roleIf(seesAll(d))) }).catch(() => {})
    api<{ doc: SchedDoc | null }>('/ops/docs/schedules').then((d) => setSched(d.doc || {})).catch(() => {})
  }, [])

  /* ---- 홈 하단: 현장 메모 피드 [H-10] — 서버가 본인 작성분만 반환(개인 메모) ---- */
  /*      현장 앱 APK 다운로드는 자료실로 이동(2026-10-08 요청 — 홈 카드 제거).   */
  type FeedMemo = { school_id: string; school_name: string; id: string; ts: string; by: string; text: string; type: string; due?: string | null; done: boolean }
  const [memoFeed, setMemoFeed] = useState<FeedMemo[]>([])
  useEffect(() => {
    let alive = true
    api<{ memos: FeedMemo[] }>('/field/school-memos/feed')
      .then((d) => { if (alive) setMemoFeed(Array.isArray(d.memos) ? d.memos : []) })
      .catch(() => {})
    return () => { alive = false }
  }, [dataReload])

  // [167] 본사 전달 — 관리자가 [보내기]한 학교·기관 연락(내 현장 메모 맨 위)
  const hqInbox = useHqInbox(user?.login || '', myName, dataReload)
  const [hqPast, setHqPast] = useState(false)

  async function toggleMemoDone(m: FeedMemo) {
    const next = !m.done
    setMemoFeed((list) => list.map((x) => (x.id === m.id && x.school_id === m.school_id ? { ...x, done: next } : x)))
    try {
      await api(`/field/school-memos/${m.id}?school_id=${m.school_id}`, {
        method: 'PATCH', body: JSON.stringify({ done: next }),
      })
    } catch {
      setMemoFeed((list) => list.map((x) => (x.id === m.id && x.school_id === m.school_id ? { ...x, done: m.done } : x)))
    }
  }

  // 캘린더 근무표 오버레이 대상 선택 — 본사(hq_admin·executive)는 점검자별 일정을 골라 볼 수 있다.
  // 점검자는 본인 일정만(현행 유지). '' = 내 일정(myName).
  const isHqUser = myRole === 'hq_admin' || myRole === 'executive'
  const [schedNames, setSchedNames] = useState<string[]>([]) // 본사용: 전체 점검자 이름
  const [schedWho, setSchedWho] = useState('')               // 선택된 점검자(빈 값=본인)
  useEffect(() => {
    if (!isHqUser) return
    api<{ name?: string; role?: string }[]>('/users/roster')
      .then((list) => setSchedNames(
        Array.isArray(list) ? list.filter((u) => isInspectorAcct(u) && u.name).map((u) => u.name as string) : [],
      ))
      .catch(() => setSchedNames([])) // 조회 권한 없으면(403 등) 내 일정만
  }, [isHqUser])
  const schedTarget = schedWho || myName

  const [calY, setCalY] = useState(today.getFullYear())
  const [calM, setCalM] = useState(today.getMonth() + 1) // 1~12
  const [editCal, setEditCal] = useState(false)
  const [addDate, setAddDate] = useState<string | null>(null)

  function moveMonth(delta: number) {
    const d = new Date(calY, calM - 1 + delta, 1)
    setCalY(d.getFullYear())
    setCalM(d.getMonth() + 1)
    setAddDate(null)
  }

  // 날짜별 방문 실적(학교 distinct).
  const visitsByDate = useMemo(() => {
    const m = new Map<string, { school_id: string; name: string }[]>()
    visits.forEach((v) => {
      const d = (v.date || '').slice(0, 10)
      if (!d) return
      const list = m.get(d) ?? []
      if (!list.some((x) => x.school_id === v.school_id)) {
        list.push({ school_id: v.school_id, name: schoolName.get(v.school_id) ?? '학교' })
      }
      m.set(d, list)
    })
    return m
  }, [visits, schoolName])

  // 점검 일정(선택 대상) 날짜별 — 홈 캘린더 오버레이(현재 표시 달 · 선택 점검자 기준)
  const schedByDate = useMemo(() => {
    const m = new Map<string, { schools: string[]; note?: string }>()
    const ym = `${calY}-${pad2(calM)}`
    const byName = (sched[ym] || {})[schedTarget] || {}
    for (const [date, v] of Object.entries(byName)) {
      m.set(date, { schools: v.schools || [], note: v.note })
    }
    return m
  }, [sched, calY, calM, schedTarget])

  // 학교명 → id 매칭(정확→시작일치→포함) — 점검 일정의 학교명으로 대장 연결 [feat#5]
  const findSid = useMemo(() => {
    return (nm: string): string | undefined => {
      const n = nm.trim()
      return (
        schools.find((s) => s.name === n) ||
        schools.find((s) => s.name.startsWith(n) || n.startsWith(s.name)) ||
        schools.find((s) => s.name.includes(n) || n.includes(s.name))
      )?.id
    }
  }, [schools])

  // [227] 그 달에 이미 방문 계획에 넣은 학교 — 다른 날짜에서 학교를 고를 때 목록에서 뺀다(한 학교는 한 달에 한 번)
  function plannedInMonth(date: string): string[] {
    const ym = date.slice(0, 7)
    const out = new Set<string>()
    for (const [d, list] of Object.entries(plans)) if (d.startsWith(ym)) for (const p of list) if (p.school_id) out.add(p.school_id)
    return [...out]
  }
  function addPlan(date: string, schoolId: string) {
    const s = schools.find((x) => x.id === schoolId)
    if (!s) return
    setPlans((prev) => ({
      ...prev,
      [date]: [...(prev[date] ?? []), { id: newId(), name: s.name, school_id: s.id }],
    }))
    setAddDate(null)
  }
  // [228] 지난달 일정 불러오기 — 지난달 방문 계획을 이번 달 '같은 주차·같은 요일'로 옮겨 담는다
  //       (예: 지난달 둘째 주 화요일 → 이번 달 둘째 주 화요일, 다섯째 주가 없으면 마지막 주). 이 달에 이미 넣은 학교는 건너뜀
  function importPrevMonth() {
    const prev = new Date(calY, calM - 2, 1)
    const pym = `${prev.getFullYear()}-${pad2(prev.getMonth() + 1)}`
    const src = Object.entries(plans).filter(([d]) => d.startsWith(pym)).sort(([a], [b]) => a.localeCompare(b))
    if (!src.length) { window.alert(`${prev.getMonth() + 1}월에 등록한 방문 계획이 없습니다.`); return }
    const curYm = `${calY}-${pad2(calM)}`
    const daysCur = new Date(calY, calM, 0).getDate()
    const mapDate = (d: string) => {
      const day = Number(d.slice(8, 10))
      const dow = new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, day).getDay()
      const nth = Math.floor((day - 1) / 7) // 0=첫째 주
      const first = new Date(calY, calM - 1, 1).getDay()
      let t = 1 + ((dow - first + 7) % 7) + nth * 7
      while (t > daysCur) t -= 7
      return `${curYm}-${pad2(t)}`
    }
    const taken = new Set(plannedInMonth(`${curYm}-01`))
    // 이번 달에 이미 방문 완료한 학교도 건너뜀
    for (const [d, vs] of visitsByDate) if (d.startsWith(curYm)) for (const v of vs) taken.add(v.school_id)
    const add: Record<string, Plan[]> = {}
    let n = 0, skipped = 0, past = 0
    for (const [d, list] of src) {
      const td = mapDate(d)
      if (td < TODAY_YMD) { past += list.length; continue } // 이미 지난 날짜로 옮겨지는 일정은 넣지 않음(미이행 표시 방지)
      for (const p of list) {
        if (p.school_id) {
          if (taken.has(p.school_id)) { skipped++; continue }
          taken.add(p.school_id)
        } else if ([...(plans[td] ?? []), ...(add[td] ?? [])].some((x) => !x.school_id && x.name === p.name)) { skipped++; continue }
        ;(add[td] ??= []).push({ ...p, id: newId(), tasks: p.tasks ? [...p.tasks] : undefined })
        n++
      }
    }
    const why = [skipped ? `이번 달에 이미 있거나 방문한 ${skipped}건` : '', past ? `이미 지난 날짜로 옮겨지는 ${past}건` : ''].filter(Boolean).join(', ')
    if (!n) { window.alert(`불러올 ${prev.getMonth() + 1}월 일정이 없습니다.${why ? `\n(${why}은 건너뜀)` : ''}`); return }
    if (!window.confirm(`${prev.getMonth() + 1}월 방문 계획 ${n}건을 ${calM}월 같은 주차·같은 요일로 불러올까요?${why ? `\n(${why}은 건너뜁니다)` : ''}`)) return
    setPlans((prevPlans) => {
      const next = { ...prevPlans }
      for (const [d, list] of Object.entries(add)) next[d] = [...(next[d] ?? []), ...list]
      return next
    })
  }
  // 학교별 업무 토글 — 비면 '전체 업무'
  function togglePlanTask(date: string, planId: string, task: string) {
    setPlans((prev) => ({
      ...prev,
      [date]: (prev[date] ?? []).map((p) => {
        if (p.id !== planId) return p
        const cur = p.tasks ?? []
        const next = cur.includes(task) ? cur.filter((t) => t !== task) : [...cur, task]
        return { ...p, tasks: next }
      }),
    }))
  }
  function removePlan(date: string, planId: string) {
    setPlans((prev) => {
      const list = (prev[date] ?? []).filter((p) => p.id !== planId)
      const next = { ...prev }
      if (list.length) next[date] = list
      else delete next[date]
      return next
    })
  }
  // 자유 일정(학교 무관 메모형 일정 — school_id 없음)
  function addFreePlan(date: string, text: string) {
    const name = text.trim()
    if (!name) return
    setPlans((prev) => ({
      ...prev,
      [date]: [...(prev[date] ?? []), { id: newId(), name }],
    }))
  }

  // 날짜 클릭 → 일정 추가/편집 모달 (편집 모드 토글 없이 바로)
  const [dayModal, setDayModal] = useState<string | null>(null)
  const [dayFree, setDayFree] = useState('')
  const [daySchool, setDaySchool] = useState('')

  // 학교 등록 모달(홈에서 바로 등록)
  const [schoolModal, setSchoolModal] = useState(false)

  // 달력 셀 배열.
  const calCells = useMemo(() => {
    const startDow = new Date(calY, calM - 1, 1).getDay()
    const days = new Date(calY, calM, 0).getDate()
    const cells: (number | null)[] = []
    for (let i = 0; i < startDow; i++) cells.push(null)
    for (let d = 1; d <= days; d++) cells.push(d)
    while (cells.length % 7 !== 0) cells.push(null)
    return cells
  }, [calY, calM])

  /* ---- 오늘 방문: 실적 + 계획 병합 ---- */
  // 로그인 담당자의 담당 학교 집합 — 담당 배정이 있으면 오늘의 할 일을 담당 학교로 한정 [044]
  // 담당자는 schools.manager(이름)로 관리됨(assigned_inspector_id는 미사용/공란) → manager 로 매칭.
  const myIds = useMemo(() => {
    const mine = schools.filter((s) => s.manager && s.manager === myName)
    return mine.length > 0 ? new Set(mine.map((s) => s.id)) : null // null = 담당 배정 없음 → 전체 표시
  }, [schools, myName])

  // 로그인 사용자의 소속(담당 학교들의 최빈 소속) — 홈 학교 picker '전체학교' 스코프.
  const myAffil = useMemo(() => {
    const cnt: Record<string, number> = {}
    for (const s of schools) if (s.manager === myName && s.inspection_agency) cnt[s.inspection_agency] = (cnt[s.inspection_agency] || 0) + 1
    let best = ''; let bc = 0
    for (const [k, v] of Object.entries(cnt)) if (v > bc) { best = k; bc = v }
    return best
  }, [schools, myName])
  const schoolsLite = useMemo<PickSchool[]>(
    () => schools.map((s) => ({ id: s.id, name: s.name, manager: s.manager, agency: s.inspection_agency })),
    [schools],
  )
  // 소속 격리 — 'admin'(슈퍼)만 전체, 그 외는 자기 소속 학교만 화면에 노출.
  const scope = useAffiliationScope()
  const scopedSchools = useMemo(
    () => schools.filter((s) => scope.visible({ id: s.id, name: s.name })),
    [schools, scope],
  )

  // 근무표(점검 일정)에서 특정 날짜의 방문 학교를 꺼낸다 — 캘린더와 동일 연동 규칙 [H-6b]:
  // 점검자 선택(schedWho) 시 그 사람, 점검자 계정은 본인, 본사 관리자 미선택 시 전체 점검자 합산.
  const schedSchoolsOn = useCallback((key: string): { school: string; who: string }[] => {
    const month = sched[key.slice(0, 7)] || {}
    const pickOne = (nm: string) =>
      ((month[nm] || {})[key]?.schools ?? []).map((s) => ({ school: s, who: nm }))
    if (schedWho) return pickOne(schedWho)
    if (!isHqUser) return pickOne(myName)
    const out: { school: string; who: string }[] = []
    for (const [nm, days] of Object.entries(month)) {
      for (const s of (days[key]?.schools ?? [])) out.push({ school: s, who: nm })
    }
    return out
  }, [sched, schedWho, isHqUser, myName])

  const todayItems = useMemo(() => {
    const isMine = (id?: string) => !myIds || !id || myIds.has(id) // 학교 미연결(자유 입력) 계획은 유지
    const done = (visitsByDate.get(TODAY_YMD) ?? []).filter((d) => isMine(d.school_id))
    const doneIds = new Set(done.map((d) => d.school_id))
    const planned = (plans[TODAY_YMD] ?? []).filter((p) => isMine(p.school_id) && (!p.school_id || !doneIds.has(p.school_id)))
    // 점검 일정(근무표)의 오늘 학교도 포함 — 캘린더 선택 대상과 동일 규칙 [H-6b]
    const schedToday = schedSchoolsOn(TODAY_YMD)
    const seen = new Set([...done.map((d) => d.name), ...planned.map((p) => p.name)])
    // 점검 일정은 학교명만 있음 → 학교 목록에서 id 매칭(정확→시작일치→포함)해 업무 상태를 불러올 수 있게 함
    return [
      ...done.map((d) => ({ key: 'v-' + d.school_id, name: d.name, school_id: d.school_id as string | undefined, done: true, who: '' })),
      ...planned.map((p) => ({ key: 'p-' + p.id, name: p.name, school_id: p.school_id, done: false, who: '' })),
      ...schedToday.filter((e) => !seen.has(e.school)).map((e, i) => ({
        key: 's-' + i,
        name: e.school + (isHqUser && !schedWho ? ` — ${e.who}` : ''),
        school_id: findSid(e.school),
        done: false,
        // 담당자(점검자)별 그룹핑 키 — 본사에서 전체 점검자 일정을 볼 때만 이름이 채워진다. [visit-fold]
        who: isHqUser && !schedWho ? e.who : '',
      })),
    ]
  }, [visitsByDate, plans, TODAY_YMD, myIds, schedSchoolsOn, isHqUser, schedWho, findSid])

  // 담당자(점검자)별 그룹 — 본사에서 전체 점검자 일정을 볼 때 목록이 길어지므로 접이식으로 묶는다. [visit-fold]
  // 방문 완료(done) 건은 목록에서 제외(TodayHero와 동일 규칙). '기타' = 담당자 미상(자유 계획 등).
  const todayGroups = useMemo(() => {
    const pending = todayItems.filter((i) => !i.done)
    const map = new Map<string, typeof pending>()
    for (const it of pending) {
      const k = it.who || '기타'
      const arr = map.get(k) ?? []
      arr.push(it)
      map.set(k, arr)
    }
    return Array.from(map.entries())
      .map(([who, items]) => ({ who, items }))
      .sort((a, b) => (a.who === '기타' ? 1 : b.who === '기타' ? -1 : a.who.localeCompare(b.who)))
  }, [todayItems])

  /* ---- 이번 주 방문 예정: 내일부터 7일간 — 캘린더 계획 + 근무표(점검 일정) 병합.
     근무표 대상은 캘린더와 동일 연동(점검자 선택 시 그 사람, 본사 미선택 시 전원 합산) [H-6b] ---- */
  const weekPlans = useMemo(() => {
    const out: { ymd: string; label: string; entries: Plan[] }[] = []
    // 오늘 포함 7일 — 캘린더에 오늘 업무가 있으면 위젯에도 바로 보인다 [H-6c]
    for (let i = 0; i <= 6; i++) {
      const d = new Date(today)
      d.setDate(today.getDate() + i)
      const key = toYmd(d)
      const planned = plans[key] ?? []
      const seen = new Set(planned.map((p) => p.name))
      const entries: Plan[] = [
        ...planned,
        ...schedSchoolsOn(key).filter((e) => !seen.has(e.school)).map((e, j) => (
          {
            id: `sched-${key}-${j}`,
            name: e.school + (isHqUser && !schedWho ? ` — ${e.who}` : ''),
            school_id: findSid(e.school),
          } as Plan
        )),
      ]
      if (entries.length) {
        const base = `${d.getMonth() + 1}/${d.getDate()} (${DOW_LABELS[d.getDay()]})`
        out.push({ ymd: key, label: i === 0 ? `오늘 · ${base}` : base, entries })
      }
    }
    return out
    // today는 렌더 간 고정
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans, schedSchoolsOn, isHqUser, schedWho, findSid])
  const weekCount = weekPlans.reduce((a, d) => a + d.entries.length, 0)

  /* ---- 공지 등록 모달 (본사 관리자) ---- */
  const [noticeOpen, setNoticeOpen] = useState(false)
  const [nTitle, setNTitle] = useState('')
  const [nBody, setNBody] = useState('')
  const [nFiles, setNFiles] = useState<NoticeFile[]>([])
  const [nPinned, setNPinned] = useState(false)
  const [nSaving, setNSaving] = useState(false)
  const [nErr, setNErr] = useState('')

  function resetNoticeForm() {
    setNTitle('')
    setNBody('')
    setNFiles([])
    setNPinned(false)
    setNErr('')
  }

  async function submitNotice() {
    if (!nTitle.trim()) {
      setNErr('제목을 입력하세요.')
      return
    }
    setNSaving(true)
    setNErr('')
    try {
      // 파일은 이름만 전송(회의 결정 — 실파일 업로드는 추후).
      await api('/notices', {
        method: 'POST',
        body: JSON.stringify({ title: nTitle.trim(), body: nBody.trim(), files: nFiles, pinned: nPinned }),
      })
      resetNoticeForm()
      setNoticeOpen(false)
      setNoticeReload((n) => n + 1)
    } catch (e) {
      setNErr(e instanceof Error ? e.message : '등록에 실패했습니다.')
    } finally {
      setNSaving(false)
    }
  }

  // [172] 공지 상세·전체 보기. 등록·필독·삭제는 본사 관리자·경영진(isHqUser)만
  const [noticeView, setNoticeView] = useState<Notice | null>(null)
  const [noticeAll, setNoticeAll] = useState(false)
  const [nvBusy, setNvBusy] = useState(false)
  async function toggleNoticePin(n: Notice) {
    setNvBusy(true)
    try {
      await api(`/notices/${n.id}`, { method: 'PUT', body: JSON.stringify({ title: n.title, body: n.body || '', files: n.files ?? [], pinned: !n.pinned }) })
      setNoticeView({ ...n, pinned: !n.pinned })
      setNoticeReload((x) => x + 1)
    } catch { window.alert('필독 변경에 실패했습니다.') } finally { setNvBusy(false) }
  }
  async function deleteNotice(n: Notice) {
    setNvBusy(true)
    try {
      await api(`/notices/${n.id}`, { method: 'DELETE' })
      setNoticeView(null)
      setNoticeReload((x) => x + 1)
    } catch { window.alert('삭제에 실패했습니다.') } finally { setNvBusy(false) }
  }

  const sortedNotices = useMemo(
    () =>
      [...notices].sort((a, b) => {
        if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1
        return (b.created_at ?? '').localeCompare(a.created_at ?? '')
      }),
    [notices],
  )

  // 산재 알림 피드 — 회사 자체 산재(빨강) → 관련 뉴스 → KOSHA 사례. 최대 6건.
  // [137] 출처별 기본 몫(회사 2·뉴스 3·KOSHA 1)을 먼저 채우고, 남는 칸은 회사 → 뉴스 → KOSHA 순으로 보충.
  type FeedItem = { kind: 'company'; a: Accident } | { kind: 'news'; n: NewsItem } | { kind: 'kosha'; k: KoshaCase }
  const accidentFeed = useMemo(() => {
    const company: FeedItem[] = [...accidents]
      .sort((a, b) => (b.date ?? b.created_at ?? '').localeCompare(a.date ?? a.created_at ?? ''))
      .map((a) => ({ kind: 'company' as const, a }))
    const newsItems: FeedItem[] = news.map((n) => ({ kind: 'news' as const, n }))
    const kosha: FeedItem[] = koshaCases.map((k) => ({ kind: 'kosha' as const, k }))
    const MAX = 6
    const out: FeedItem[] = [...company.slice(0, 2), ...newsItems.slice(0, 3), ...kosha.slice(0, 1)]
    for (const rest of [company.slice(2), newsItems.slice(3), kosha.slice(1)]) {
      for (const it of rest) { if (out.length >= MAX) break; out.push(it) }
    }
    const rank = { company: 0, news: 1, kosha: 2 }
    return out.slice(0, MAX).sort((a, b) => rank[a.kind] - rank[b.kind])
  }, [accidents, news, koshaCases])

  /* ---- 담당 학교 표 (소속 격리 적용) ---- */
  const q = useTableQuery(scopedSchools, {
    searchFields: [(r) => r.name, (r) => r.manager ?? ''],
    filters: SCH_FILTERS,
    sortAccessors: SCH_SORTS,
    searchPlaceholder: '학교명·점검자',
  })

  /* ---- 사이클 히어로: 안전점검 월 세그먼트 ---- */
  const inspSegs = AY_MONTHS.map((_, i) => {
    if (i === curAyIdx) return { cls: 'now', label: '진행' }
    if (i > curAyIdx) return { cls: 'plan', label: '' }
    if (visits.length === 0) return { cls: 'plan', label: '—' }
    return monthVisited[i] > 0 ? { cls: 'done', label: '완료' } : { cls: 'miss', label: '미실시' }
  })
  // nowline 가로 위치: gantt 좌우 패딩 20px + 라벨 150px + 상태열 132px 제외한
  // 12칸 트랙 영역에서 (현재월 + 0.5)/12 지점. left 기준은 패딩 박스라 20px을 더한다.
  const nowlineLeft = `calc(170px + (100% - 322px) * ${(curAyIdx + 0.5) / 12})`

  const ALERT_ICON: Record<HomeAlert['level'], string> = { danger: '!', warn: '!', info: 'i' }

  /* ---- 방문 위젯 접이식 폴드 상태 (localStorage 기억 · 기본 접힘) [visit-fold] ---- */
  const [folds, setFolds] = useState<Record<string, boolean>>({})
  const readFold = (key: string) => {
    try { return localStorage.getItem(key) === '1' } catch { return false }
  }
  const isOpen = (key: string) => folds[key] ?? readFold(key)
  const toggleFold = (key: string) =>
    setFolds((f) => {
      const next = !(f[key] ?? readFold(key))
      try { localStorage.setItem(key, next ? '1' : '0') } catch { /* ignore */ }
      return { ...f, [key]: next }
    })

  /* ---- 홈 블록 렌더 (레이아웃 커스텀용 조각) [031] ---- */
  const renderBlock = (id: HomeBlockId) => {
    switch (id) {
      case 'today': {
        // 담당자(점검자) 그룹이 하나뿐이면(점검자 로그인 또는 특정 점검자 선택) 기존 리치 뷰 유지.
        // 여러 명이면(본사에서 전체 점검자 일정 열람) 담당자별 접이식 폴드로 묶어 목록 과밀을 해소한다. [visit-fold]
        if (todayGroups.length <= 1) {
          return <TodayHero today={today} items={todayItems} schools={schools} unvisited={unvisited} />
        }
        const doneCount = todayItems.filter((i) => i.done).length
        const pendingCount = todayItems.length - doneCount
        return (
          <div className="hm-card hm-today">
            <div className="hm-strip" />
            <div className="hm-cyc-head">
              <div style={{ flex: 1, minWidth: 0 }}>
                <h2>오늘의 할 일</h2>
                <div className="hm-tagline">
                  {today.getMonth() + 1}월 {today.getDate()}일 ({DOW_LABELS[today.getDay()]}) · 점검자 {todayGroups.length}명 · 방문 예정 {pendingCount}곳 · 완료 {doneCount}곳
                </div>
              </div>
              <div className="hm-td-sum">
                <div className="n">
                  {doneCount}
                  <small> / {todayItems.length}곳</small>
                </div>
                <div className="s">오늘 방문</div>
              </div>
            </div>
            <div className="hm-td-list">
              {todayGroups.map((g) => {
                const fkey = 'hm-visitfold-' + g.who
                const open = isOpen(fkey)
                const gname = g.who === '기타' ? '기타 일정' : g.who
                return (
                  <div key={g.who}>
                    {/* 폴드 헤더 — 담당자 이름 + 건수 배지 · 클릭 시 펼침/접힘 (기본 접힘) */}
                    <div
                      className="hm-td-row hm-clickable"
                      role="button"
                      tabIndex={0}
                      aria-expanded={open}
                      onClick={() => toggleFold(fkey)}
                      onKeyDown={(e) => { if (e.key === 'Enter') toggleFold(fkey) }}
                    >
                      <span className="hm-td-st">{open ? <ChevronDown size={17} /> : <ChevronRight size={17} />}</span>
                      <div className="hm-td-main">
                        <div className="t" style={{ fontWeight: 800 }}>{gname}</div>
                      </div>
                      <span className="hm-td-pill">{g.items.length}곳</span>
                    </div>
                    {open &&
                      g.items.map((it, idx) => {
                        const sc = it.school_id ? schools.find((s) => s.id === it.school_id) : undefined
                        const label =
                          it.who && it.name.endsWith(' — ' + it.who)
                            ? it.name.slice(0, it.name.length - (' — ' + it.who).length)
                            : it.name
                        const clickable = !!it.school_id
                        return (
                          <div
                            key={it.key}
                            className={'hm-td-row' + (clickable ? ' hm-clickable' : '')}
                            role={clickable ? 'button' : undefined}
                            tabIndex={clickable ? 0 : undefined}
                            onClick={() => { if (it.school_id) nav('/schools/' + it.school_id) }}
                            onKeyDown={(e) => { if (e.key === 'Enter' && it.school_id) nav('/schools/' + it.school_id) }}
                            style={{ paddingLeft: 34 }}
                          >
                            <span className="hm-td-st">{idx + 1}</span>
                            <div className="hm-td-main">
                              <div className="t">
                                {label}
                                {sc?.school_level && <i>{sc.school_level}</i>}
                                {sc?.manager && <span className="mg">점검자 {sc.manager}</span>}
                              </div>
                            </div>
                            <span className="hm-td-pill">방문 예정</span>
                            {clickable && <ChevronRight size={16} className="hm-td-arr" />}
                          </div>
                        )
                      })}
                  </div>
                )
              })}
            </div>
          </div>
        )
      }
      case 'notices':
        return (
          <div className="hm-card">
            <div className="hm-ch">
              <span className="hm-ic v"><Megaphone size={16} /></span>
              <h3>공지사항</h3>
              <div className="hm-r">
                {isHqUser && (
                  <button className="hm-qbtn" onClick={() => setNoticeOpen(true)}>
                    <Plus size={13} /> 공지 등록
                  </button>
                )}
              </div>
            </div>
            <div className="hm-nlist">
              {sortedNotices.length === 0 && (
                <div className="hm-empty">{loading ? '불러오는 중…' : '등록된 공지가 없습니다.'}</div>
              )}
              {sortedNotices.slice(0, 6).map((n) => (
                <div className="hm-n hm-clickable" key={n.id} role="button" tabIndex={0}
                  onClick={() => setNoticeView(n)} onKeyDown={(e) => { if (e.key === 'Enter') setNoticeView(n) }}>
                  <span className={'hm-pin' + (n.pinned ? '' : ' g')}>{n.pinned ? '필독' : '안내'}</span>
                  <div className="hm-nbody" style={{ flex: 1 }}>
                    <div className="b">{n.title}</div>
                    {noticePreview(n) && <div className="hm-npv">{noticePreview(n)}</div>}
                    <div className="m">
                      {n.created_at && <span className="dt">{n.created_at.slice(0, 10)}</span>}
                      {(n.files ?? []).length > 0 && (
                        <span className="hm-nfile">
                          <Paperclip size={11} />
                          {(n.files ?? []).map((f) => f.name).join(' · ')}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="hm-ngo">›</span>
                </div>
              ))}
            </div>
            {sortedNotices.length > 6 && (
              <button className="hm-nall" onClick={() => setNoticeAll(true)}>전체 공지 보기 ({sortedNotices.length}건) ›</button>
            )}
          </div>
        )
      case 'accidents':
        return (
          <div className="hm-card">
            <div className="hm-ch">
              <span className="hm-ic r"><Siren size={16} /></span>
              <h3>산재 알림</h3>
              <div className="hm-r">
                {feedAt && <span className="hm-live" title="산재 관련 뉴스·KOSHA 사례를 10분마다 갱신합니다 (학교 업무 관련만)"><i />실시간 · {feedAt}</span>}
                <button className="hm-link" onClick={() => nav('/accidents')}>전체 보기</button>
              </div>
            </div>
            <div className="hm-nlist">
              {accidentFeed.length === 0 && (
                <div className="hm-empty">{loading ? '불러오는 중…' : '표시할 산재 알림이 없습니다.'}</div>
              )}
              {accidentFeed.map((it, i) =>
                it.kind === 'company' ? (
                  // 산재내역(학교·기관 실제 발생) — 빨간색 강조(좌측 빨간 막대 + 빨간 핀).
                  <div
                    className="hm-n hm-clickable"
                    key={`c-${it.a.id}`}
                    role="button"
                    tabIndex={0}
                    style={{ borderLeft: '3px solid #e5484d', background: 'rgba(229,72,77,0.06)' }}
                    onClick={() => nav('/accidents')}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') nav('/accidents')
                    }}
                  >
                    <span className="hm-pin" style={{ background: '#e5484d', color: '#fff' }}>산재</span>
                    <div className="hm-nbody">
                      {/* [146] 학교명 + 산재내역 '개요' 함께 표시 */}
                      <div className="b" style={{ color: '#c0341d' }} title={it.a.summary || it.a.description || ''}>
                        {it.a.school_masked || '학교 비공개'}
                        {(it.a.summary || it.a.description) && (
                          <span className="hm-acc-sum"> · {it.a.summary || it.a.description}</span>
                        )}
                      </div>
                      <div className="m">
                        {(it.a.date || it.a.created_at) && (
                          <span className="dt">{(it.a.date ?? it.a.created_at ?? '').slice(0, 10)}</span>
                        )}
                        {it.a.kind && <span>{it.a.kind === 'disease' ? '질병성' : '사고성'}</span>}
                      </div>
                    </div>
                  </div>
                ) : it.kind === 'news' ? (
                  // [137] 산재 관련 뉴스 — 클릭 시 기사 원문(새 창)
                  <a
                    className="hm-n hm-clickable hm-news"
                    key={`n-${it.n.url || i}`}
                    href={it.n.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={it.n.summary || it.n.title}
                  >
                    <span className="hm-pin hm-pin-news">뉴스</span>
                    <div className="hm-nbody">
                      <div className="b">{it.n.issue && <span className="hm-issue">{it.n.issue}</span>}{it.n.title}</div>
                      <div className="m">
                        {it.n.date && <span className="dt">{it.n.date.slice(0, 10)}</span>}
                        {it.n.publisher && <span>{it.n.publisher}{it.n.related ? ` · 관련 ${it.n.related}건` : ''}</span>}
                        {(it.n.tags ?? []).map((t) => <span key={t.label} className={'hm-tag' + (t.kind === 'type' ? ' ty' : '')}>{t.label}</span>)}
                      </div>
                    </div>
                  </a>
                ) : (
                  // KOSHA 국내재해사례 — 학교 업무 관련 사례만(참고용).
                  <div
                    className="hm-n hm-clickable"
                    key={`k-${it.k.boardno || i}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => nav('/accidents')}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') nav('/accidents')
                    }}
                  >
                    <span className="hm-pin g">KOSHA</span>
                    <div className="hm-nbody">
                      <div className="b">{it.k.title || '제목 없음'}</div>
                      <div className="m">
                        {it.k.business && <span className="dt">{it.k.business}</span>}
                        {scoreRelevance(it.k.title, it.k.contents, it.k.business).tags.map((t) => <span key={t.label} className={'hm-tag' + (t.kind === 'type' ? ' ty' : '')}>{t.label}</span>)}
                      </div>
                    </div>
                  </div>
                ),
              )}
            </div>
          </div>
        )
      case 'calendar':
        return (
          <div className="hm-card">
          <div className="hm-calhead">
            <div className="hm-navb">
              <button onClick={() => moveMonth(-1)} aria-label="이전 달"><ChevronLeft size={15} /></button>
              <button onClick={() => moveMonth(1)} aria-label="다음 달"><ChevronRight size={15} /></button>
            </div>
            <h3>{calY}년 {calM}월</h3>
            <div className="hm-callegend">
              <span><i className="sw-done" />방문 완료</span>
              <span><i className="sw-now" />방문 예정</span>
              <span><i className="sw-miss" />미이행</span>
            </div>
            {isHqUser && schedNames.length > 0 && (
              <select
                className="lselect"
                value={schedWho}
                onChange={(e) => setSchedWho(e.target.value)}
                title="근무표를 볼 점검자 선택"
                style={{ marginLeft: 4 }}
              >
                <option value="">내 일정</option>
                {schedNames.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            )}
            <div className="hm-editbar">
              {editCal ? (
                <>
                  <button className="btn btn-ghost hm-btn-sm" onClick={importPrevMonth} title="지난달 방문 계획을 이번 달 같은 주차·같은 요일로 불러옵니다">
                    지난달 일정 불러오기
                  </button>
                  <button className="btn btn-primary hm-btn-sm" onClick={() => { setEditCal(false); setAddDate(null) }}>
                    편집 완료
                  </button>
                </>
              ) : (
                <button className="btn btn-ghost hm-btn-sm" onClick={() => setEditCal(true)}>일정 편집</button>
              )}
            </div>
          </div>
          <div className="hm-cal">
            {DOW_LABELS.map((d) => (
              <div className="hm-dow" key={d}>{d}</div>
            ))}
            {calCells.map((d, idx) => {
              if (d === null) return <div className="hm-cell off" key={'e' + idx} />
              const dateKey = `${calY}-${pad2(calM)}-${pad2(d)}`
              const dow = idx % 7
              const isToday = dateKey === TODAY_YMD
              const done = visitsByDate.get(dateKey) ?? []
              const dayPlans = plans[dateKey] ?? []
              const doneIds = new Set(done.map((x) => x.school_id))
              return (
                <div
                  key={dateKey}
                  className={
                    'hm-cell' +
                    (dow === 0 ? ' sun' : dow === 6 ? ' sat' : '') +
                    (isToday ? ' now' : '')
                  }
                  role="button"
                  tabIndex={0}
                  style={{ cursor: 'pointer' }}
                  title="클릭하여 일정 추가/편집"
                  onClick={() => { setDaySchool(''); setDayFree(''); setDayModal(dateKey) }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { setDaySchool(''); setDayFree(''); setDayModal(dateKey) } }}
                >
                  <div className="d">{d}</div>
                  {done.map((v) => (
                    <button
                      key={'v' + v.school_id}
                      className="hm-ev done"
                      onClick={(e) => { e.stopPropagation(); nav('/schools/' + v.school_id + '#sd-info') }}
                      title={v.name + ' · 방문 완료'}
                    >
                      {v.name}
                    </button>
                  ))}
                  {dayPlans
                    .filter((p) => !p.school_id || !doneIds.has(p.school_id))
                    .map((p) => {
                      const missed = dateKey < TODAY_YMD
                      return (
                        <button
                          key={p.id}
                          className={'hm-ev ' + (missed ? 'miss' : 'plan')}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (editCal) return
                            if (p.school_id) nav('/schools/' + p.school_id + '#sd-info')
                          }}
                          title={p.name + (missed ? ' · 미이행' : ' · 방문 예정')}
                        >
                          <span className="tx">{p.name}</span>
                          {editCal && (
                            <span
                              className="hm-x"
                              role="button"
                              tabIndex={0}
                              aria-label="삭제"
                              onClick={(e) => {
                                e.stopPropagation()
                                removePlan(dateKey, p.id)
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.stopPropagation()
                                  removePlan(dateKey, p.id)
                                }
                              }}
                            >
                              ×
                            </span>
                          )}
                        </button>
                      )
                    })}
                  {(() => {
                    const sd = schedByDate.get(dateKey)
                    if (!sd) return null
                    return (
                      <>
                        {sd.schools.map((nm, i) => {
                          const sid = findSid(nm)
                          if (!sid)
                            return (
                              <span key={'sc' + i} className="hm-ev plan" style={{ cursor: 'default' }} title={nm + ' · 점검 일정'}>
                                <span className="tx">{nm}</span>
                              </span>
                            )
                          return (
                            <button
                              key={'sc' + i}
                              className="hm-ev plan"
                              onClick={(e) => { e.stopPropagation(); nav('/schools/' + sid + '#sd-info') }}
                              title={nm + ' · 점검 일정 · 학교 정보 열기'}
                            >
                              <span className="tx">{nm}</span>
                            </button>
                          )
                        })}
                        {sd.note && (
                          <span className="hm-ev miss" style={{ cursor: 'default' }} title="점검 일정">
                            <span className="tx">{sd.note}</span>
                          </span>
                        )}
                      </>
                    )
                  })()}
                  {editCal && addDate !== dateKey && (
                    <button className="hm-addbtn" onClick={(e) => { e.stopPropagation(); setAddDate(dateKey) }}>+ 학교</button>
                  )}
                  {editCal && addDate === dateKey && (() => {
                    // [229] 초성(ㄱㄴㄷ…) 탭·검색으로 고르고 가나다순 — 빠른 추가 = 담당학교 우선(없으면 전체), 이 달에 이미 넣은 학교는 빼기
                    const mine = schools.filter((s) => s.manager === myName)
                    const taken = new Set(plannedInMonth(dateKey))
                    const items = (mine.length ? mine : schools).filter((s) => !taken.has(s.id)).map((s) => ({ id: s.id, name: s.name, label: schoolLabel(s.name, s.id) }))
                    return <ChosungPicker items={items} alignRight={dow >= 4} onPick={(id) => addPlan(dateKey, id)} onClose={() => setAddDate(null)} />
                  })()}
                </div>
              )
            })}
          </div>
        </div>
        )
      case 'week': {
        // 접이식 폴드 — 헤더 클릭으로 목록 펼침/접힘 (localStorage 기억 · 기본 접힘) [visit-fold]
        const wkKey = 'hm-visitfold-__week__'
        const wkOpen = isOpen(wkKey)
        return (
          <div className="hm-card">
            <div
              className="hm-ch hm-clickable"
              role="button"
              tabIndex={0}
              aria-expanded={wkOpen}
              style={{ cursor: 'pointer' }}
              onClick={() => toggleFold(wkKey)}
              onKeyDown={(e) => { if (e.key === 'Enter') toggleFold(wkKey) }}
            >
              <span className="hm-ic y"><CalendarDays size={16} /></span>
              <h3>이번 주 방문 예정</h3>
              <div className="hm-r" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {weekCount}건
                {wkOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </div>
            </div>
            {wkOpen && (
              <>
                {weekCount === 0 && (
                  <div className="hm-empty">다가오는 7일간 방문 계획이 없습니다. 캘린더 또는 업무 &gt; 근무표에서 일정을 추가하세요.</div>
                )}
                {weekPlans.map((day) => (
                  <div key={day.ymd}>
                    <div className="hm-wk-day">{day.label}</div>
                    {day.entries.map((p) => (
                      <div
                        className="hm-todo"
                        key={p.id}
                        role={p.school_id ? 'button' : undefined}
                        tabIndex={p.school_id ? 0 : undefined}
                        onClick={() => {
                          if (p.school_id) nav('/schools/' + p.school_id)
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && p.school_id) nav('/schools/' + p.school_id)
                        }}
                      >
                        <div className="hm-todo-main">
                          <div className="nm">{p.name}</div>
                        </div>
                        {p.school_id && <span className="hm-go">대장 →</span>}
                      </div>
                    ))}
                  </div>
                ))}
              </>
            )}
          </div>
        )
      }
      case 'deadlines':
        return (
          <div className="hm-card">
            <div className="hm-ch">
              <span className="hm-ic r"><AlarmClock size={16} /></span>
              <h3>기한 알림</h3>
              <div className="hm-r">{alerts.length}건</div>
            </div>
            {alerts.map((a, i) => (
              <div className={'hm-alert ' + a.level} key={i}>
                <i className="ic">{ALERT_ICON[a.level]}</i>
                <div>
                  <b>{a.title}</b>
                  <span>{a.sub}</span>
                </div>
              </div>
            ))}
          </div>
        )
    }
  }

  return (
    <div className="page rv">
      <HomePopupGate />
      {/* ===== 인사말 + 홈 편집 바 [033] ===== */}
      <div className="hm-custombar">
        <div className="hm-greet">
          <h1>{displayName ? `${displayName}님, ` : ''}{greeting.main}</h1>
          <p>{greeting.sub}</p>
        </div>
        <span className="sp" />
        {layoutEdit ? (
          <>
            <span className="hm-hint">블록을 끌어서 위치 이동 · − ＋ 크기 조절</span>
            <button className="btn btn-ghost hm-btn-sm" onClick={() => setLayoutDraft(HOME_LAYOUT_DEFAULT.map((b) => ({ ...b })))} disabled={layoutBusy}>기본 배치</button>
            <button className="btn btn-ghost hm-btn-sm" onClick={() => setLayoutEdit(false)} disabled={layoutBusy}>취소</button>
            <button className="btn btn-primary hm-btn-sm" onClick={() => { void saveLayout() }} disabled={layoutBusy}>{layoutBusy ? '저장 중…' : '저장'}</button>
          </>
        ) : (
          <button className="btn btn-ghost hm-btn-sm" onClick={() => { setLayoutDraft(layout.map((b) => ({ ...b }))); setLayoutEdit(true) }}>
            <LayoutGrid size={13} style={{ verticalAlign: -2 }} /> 홈 편집
          </button>
        )}
      </div>

      <div className="hm-grid">
        {(layoutEdit ? layoutDraft : layout).map((b, i) => (
          <div
            key={b.id}
            className={'hm-block' + (layoutEdit ? ' editing' : '') + (dragId === b.id ? ' dragging' : '')}
            style={{ gridColumn: `span ${b.w}` }}
            draggable={layoutEdit}
            onDragStart={layoutEdit ? (e) => { setDragId(b.id); e.dataTransfer.effectAllowed = 'move' } : undefined}
            onDragOver={layoutEdit ? (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; dragOverBlock(b.id) } : undefined}
            onDrop={layoutEdit ? (e) => { e.preventDefault(); setDragId(null) } : undefined}
            onDragEnd={layoutEdit ? () => setDragId(null) : undefined}
          >
            {layoutEdit && (
              <div className="hm-block-ctl" title="끌어서 위치 이동">
                <GripVertical size={13} className="grip" />
                <b>{HOME_BLOCK_NAME[b.id]}</b>
                <span className="w">{HOME_W_LABEL[b.w]}</span>
                <span className="sp" />
                <button title="크기 줄이기" disabled={b.w === HOME_W_STEPS[0]} onClick={() => resizeBlock(i, -1)}>−</button>
                <button title="크기 늘리기" disabled={b.w === 6} onClick={() => resizeBlock(i, 1)}>＋</button>
              </div>
            )}
            {renderBlock(b.id)}
          </div>
        ))}
      </div>

      {/* ===== 홈 하단: 현장 메모 피드 [H-10] — 본인 작성분만 표시(개인 메모) ===== */}
      <div className="hm-bottom hm-bottom-single">
        <div className="hm-card hm-bottom-memos">
          <div className="hm-ch">
            <span className="hm-ic v"><StickyNote size={16} /></span>
            <h3>내 현장 메모</h3>
            {hqInbox.open.length > 0 && <span className="ct-hqb" style={{ marginLeft: 2 }}>본사 전달 {hqInbox.open.length}</span>}
            <div className="hm-r">{memoFeed.length + hqInbox.open.length}건 · 내가 등록한 메모{hqInbox.open.length > 0 ? ' + 본사 전달' : '만 표시'}</div>
          </div>
          <HqInboxList inbox={hqInbox} onSchool={(id) => nav('/schools/' + id)} />
          {memoFeed.length === 0 && hqInbox.open.length === 0 && (
            <div className="hm-empty">아직 내 현장 메모가 없습니다. 점검자 앱의 [메모] 버튼으로 남기면 여기에 표시됩니다(본인에게만 보입니다).</div>
          )}
          {memoFeed.slice(0, 12).map((m) => (
            <div className="hm-todo" key={m.school_id + m.id} style={{ alignItems: 'flex-start' }}>
              {m.type === 'todo' ? (
                <input type="checkbox" checked={m.done} style={{ accentColor: 'var(--violet)', marginTop: 3 }}
                  onChange={() => { void toggleMemoDone(m) }} title="할 일 완료 체크" />
              ) : (
                <span style={{ width: 13, flex: 'none' }} />
              )}
              <div className="hm-todo-main" style={{ minWidth: 0 }}>
                <div className="nm" style={{ textDecoration: m.type === 'todo' && m.done ? 'line-through' : undefined, opacity: m.type === 'todo' && m.done ? 0.55 : 1 }}>
                  {m.text}
                </div>
                <div className="muted" style={{ fontSize: 11 }}>
                  {schoolLabel(m.school_name, m.school_id)} · {m.by} · {m.ts.slice(5, 16).replace('T', ' ')}
                  {m.type === 'todo' && (
                    <b style={{ marginLeft: 6, color: m.due === 'today' ? 'var(--red, #c0392b)' : 'var(--violet, #2b4c9b)' }}>
                      {m.due === 'today' ? '오늘 할 일' : m.due === 'tomorrow' ? '내일 할 일' : '할 일'}
                    </b>
                  )}
                </div>
              </div>
              <span className="hm-go" role="button" tabIndex={0}
                onClick={() => nav('/schools/' + m.school_id)}
                onKeyDown={(e) => { if (e.key === 'Enter') nav('/schools/' + m.school_id) }}>학교 →</span>
            </div>
          ))}
          {hqInbox.past.length > 0 && <button className="ct-past" onClick={() => setHqPast(true)}>지난 본사 전달 보기 (최근 30일 · {hqInbox.past.length}건) ›</button>}
          {hqPast && <HqPastModal inbox={hqInbox} onClose={() => setHqPast(false)} />}
        </div>
      </div>

      {/* ===== [172] 공지 상세 · 전체 보기 ===== */}
      {noticeView && (
        <NoticeDetailModal notice={noticeView} canManage={isHqUser} busy={nvBusy} onClose={() => setNoticeView(null)}
          onTogglePin={() => void toggleNoticePin(noticeView)} onDelete={() => void deleteNotice(noticeView)} />
      )}
      {noticeAll && !noticeView && (
        <NoticeAllModal notices={sortedNotices} onClose={() => setNoticeAll(false)} onOpen={(n) => setNoticeView(n as Notice)} />
      )}

      {/* ===== 공지 등록 모달 ===== */}
      {noticeOpen && isHqUser && (
        <Modal
          title="공지 등록"
          onClose={() => {
            setNoticeOpen(false)
            resetNoticeForm()
          }}
          footer={
            <>
              <button
                className="btn btn-ghost"
                onClick={() => {
                  setNoticeOpen(false)
                  resetNoticeForm()
                }}
                disabled={nSaving}
              >
                취소
              </button>
              <button className="btn btn-primary" onClick={submitNotice} disabled={nSaving}>
                {nSaving ? '등록 중…' : '등록'}
              </button>
            </>
          }
        >
          {nErr && <div className="login-err">{nErr}</div>}
          <label className="field">
            <span>제목 *</span>
            <input
              className="input"
              value={nTitle}
              onChange={(e) => setNTitle(e.target.value)}
              placeholder="예: 상반기 이행점검 시행 안내"
            />
          </label>
          <label className="field">
            <span>내용</span>
            <textarea
              className="input hm-ta"
              value={nBody}
              onChange={(e) => setNBody(e.target.value)}
              placeholder="공지 내용을 입력하세요"
            />
            <small className="hm-nhint">번호마다 Enter로 줄을 바꾸면 홈에서도 그대로 줄이 나뉘어 보입니다.</small>
          </label>
          <label className="field">
            <span>파일 첨부 (파일명만 전송)</span>
            <FilePicker
              multiple
              resetAfter
              buttonLabel="파일 선택"
              fileName={nFiles.length ? `${nFiles.length}개 첨부됨` : undefined}
              onPick={(fl) => {
                const picked: NoticeFile[] = fl ? Array.from(fl).map((f) => ({ name: f.name })) : []
                if (picked.length) setNFiles((prev) => [...prev, ...picked])
              }}
            />
          </label>
          {nFiles.length > 0 && (
            <div className="hm-files">
              {nFiles.map((f, i) => (
                <span className="hm-file" key={f.name + i}>
                  <Paperclip size={12} />
                  {f.name}
                  <button
                    className="rm"
                    aria-label="첨부 제거"
                    onClick={() => setNFiles((prev) => prev.filter((_, j) => j !== i))}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <label className="hm-pincheck">
            <input type="checkbox" checked={nPinned} onChange={(e) => setNPinned(e.target.checked)} />
            필독 공지로 상단 고정
          </label>
        </Modal>
      )}

      {/* ===== 날짜 클릭 → 일정 추가/편집 모달 ===== */}
      {dayModal && (
        <Modal
          title={`${dayModal} 일정`}
          onClose={() => setDayModal(null)}
          footer={<button className="btn btn-primary" onClick={() => setDayModal(null)}>닫기</button>}
        >
          {(visitsByDate.get(dayModal) ?? []).length > 0 && (
            <>
              <b style={{ fontSize: 13 }}>방문 완료</b>
              <ul className="shub-notes" style={{ marginBottom: 12 }}>
                {(visitsByDate.get(dayModal) ?? []).map((v, i) => (
                  <li key={i}>
                    <span className="dt">완료</span>
                    <span className="tx">{v.name}</span>
                    <button
                      type="button"
                      title="학교 정보 섹션 열기"
                      style={{ border: 0, background: 'transparent', color: 'var(--violet)', fontWeight: 700, fontSize: 11.5, cursor: 'pointer', whiteSpace: 'nowrap', flex: 'none' }}
                      onClick={() => { setDayModal(null); nav('/schools/' + v.school_id + '#sd-info') }}
                    >학교 정보 →</button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <b style={{ fontSize: 13 }}>방문 예정 · 일정</b>
          {(plans[dayModal] ?? []).length === 0 && (
            <div className="muted" style={{ fontSize: 12.5, margin: '6px 0 10px' }}>등록된 일정이 없습니다.</div>
          )}
          {(plans[dayModal] ?? []).length > 0 && (
            <ul className="shub-notes" style={{ marginBottom: 10 }}>
              {(plans[dayModal] ?? []).map((p) => (
                <li key={p.id} style={{ flexWrap: 'wrap' }}>
                  <span className="dt">{p.school_id ? '학교' : '일정'}</span>
                  <span className="tx">{p.name}</span>
                  {p.school_id && (
                    <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap', flex: 'none' }} title="이 학교에서 할 업무 — 비워 두면 앱에 전체 업무가 뜹니다">
                      {PLAN_TASKS.map((t) => {
                        const on = (p.tasks ?? []).includes(t.key)
                        return (
                          <button key={t.key} type="button" onClick={() => togglePlanTask(dayModal, p.id, t.key)}
                            className={'pillx ' + (on ? 'doing' : 'na')}
                            style={{ cursor: 'pointer', border: 0, padding: '1px 7px', fontSize: 11, opacity: on ? 1 : 0.55 }}>
                            {t.label}
                          </button>
                        )
                      })}
                    </span>
                  )}
                  {p.school_id && (
                    <button
                      type="button"
                      title="학교 정보 섹션 열기"
                      style={{ border: 0, background: 'transparent', color: 'var(--violet)', fontWeight: 700, fontSize: 11.5, cursor: 'pointer', whiteSpace: 'nowrap', flex: 'none' }}
                      onClick={() => { setDayModal(null); nav('/schools/' + p.school_id + '#sd-info') }}
                    >학교 정보 →</button>
                  )}
                  <button className="shub-del" title="삭제" onClick={() => removePlan(dayModal, p.id)}>✕</button>
                </li>
              ))}
            </ul>
          )}
          <div className="field" style={{ marginTop: 8 }}>
            <span>학교 방문 추가 <span className="muted" style={{ fontWeight: 400, fontSize: 11 }}>
              ({myName || '점검자'}{myAffil ? ` · ${myAffil}` : ''} · 담당/전체(소속)/모든 탭 · 클릭해서 추가)</span></span>
            <SchoolScopePicker
              schools={schoolsLite}
              scopeName={myName}
              scopeAffil={myAffil}
              showAll={scope.isSuper}
              excludeIds={plannedInMonth(dayModal)} // [227] 이 달에 이미 방문 계획에 넣은 학교는 빼기
              onPick={(s) => addPlan(dayModal, s.id)}
            />
          </div>
          <div className="formrow" style={{ marginTop: 8 }}>
            <label className="field" style={{ flex: 1 }}>
              <span>자유 일정 추가 (교육·회의 등)</span>
              <input className="input" value={dayFree} placeholder="예: 안전보건 교육 준비"
                onChange={(e) => setDayFree(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { addFreePlan(dayModal, dayFree); setDayFree('') } }} />
            </label>
            <button className="btn btn-ghost" style={{ alignSelf: 'flex-end' }}
              onClick={() => { addFreePlan(dayModal, dayFree); setDayFree('') }}>추가</button>
          </div>
          <div className="muted" style={{ marginTop: 10, fontSize: 11.5 }}>
            이 방문계획은 <b>내 계정에만</b> 저장됩니다(다른 직원에게는 보이지 않음). 학교 일정은 방문 완료 기록 시 완료 표시로 바뀝니다.
            <br />등록한 학교는 <b>그날 현장앱에 로그인하면 자동으로 뜹니다</b>(근무표와 합쳐짐). 학교 옆 업무 칩을 켜 두면 앱에서 그 업무가 먼저 보입니다.
          </div>
        </Modal>
      )}

      {/* ===== 홈에서 학교 등록 ===== */}
      {schoolModal && (
        <SchoolFormModal onClose={() => setSchoolModal(false)} onSaved={() => setDataReload((n) => n + 1)} />
      )}
    </div>
  )
}
