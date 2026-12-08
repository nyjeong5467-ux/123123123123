// 오늘의 할 일 히어로 — 홈 최상단 (0724 요청).
// 오늘 방문 예정/완료 학교(Home의 todayItems: 캘린더 계획 + /visits 실적 병합)를 받아,
// 학교별 미완 업무를 4개 API(inspections·risk·compliance·musculo)로 병렬 조회해 칩으로 표시.
// 조회 실패 시 해당 칩만 생략(화면은 항상 렌더).
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Activity, AlertTriangle, BookOpen, CheckCircle2, ChevronRight, ClipboardCheck, FileCheck2, ListTodo, StickyNote } from 'lucide-react'
import { api } from '../lib/api'
import { schoolLabel } from '../lib/schoolLabel'
import { useAuth } from '../lib/auth'
import { hasMusDraft } from '../lib/musDraft'

export type TodayItem = { key: string; name: string; school_id?: string; done: boolean }
type SchoolLite = { id: string; name: string; school_level?: string; manager?: string }

// [G-5] 현장 할 일 — 점검자 앱 메모(type=todo) 전 학교 집계 (/field/school-memos/todos)
type FieldTodo = {
  school_id: string; school_name: string; id: string; ts: string
  by: string; text: string; due: 'today' | 'tomorrow' | null; done: boolean
}
const FT_GROUPS: { due: FieldTodo['due']; label: string }[] = [
  { due: 'today', label: '오늘' },
  { due: 'tomorrow', label: '내일' },
  { due: null, label: '기한 없음' },
]

type TaskChip = { label: string; cls: 'warn' | 'doing' | 'bad' | 'muted' }
type InspRow = { status: string; submitted_at?: string | null; signed_at?: string | null; inspector_id?: string }
type StatusRow = { status: string }
type MusRow = { needs_review: number }
// 학교별 업무 요약 — 칩 + 업무별 진행중(이어서 작성 가능) 여부 [058][065]
type SchoolTasks = { chips: TaskChip[]; inspDraft: boolean; riskDoing: boolean; compDraft: boolean }

const pad2 = (n: number) => String(n).padStart(2, '0')
const DOW = ['일', '월', '화', '수', '목', '금', '토']

function deriveTasks(insp: InspRow[], risk: StatusRow[], comp: StatusRow[], mus: MusRow[], ym: string): SchoolTasks {
  const out: TaskChip[] = []
  // 작성중(임시저장) 점검이 있으면 '이어서 작성' 안내가 미실시 경고를 대체 [058]
  const inspDraft = insp.some((r) => r.status === 'draft')
  const inspDone = insp.some((r) => ((r.submitted_at || r.signed_at || '') + '').slice(0, 7) === ym)
  if (inspDraft) out.push({ label: '안전점검 작성중 · 이어서 작성', cls: 'doing' })
  else if (!inspDone) out.push({ label: '안전점검 · 이번 달 미실시', cls: 'warn' })
  const riskDoing = risk.filter((r) => r.status !== 'completed').length
  if (riskDoing > 0) out.push({ label: `위험성평가 진행 ${riskDoing}건`, cls: 'doing' })
  const compDraft = comp.filter((c) => c.status === 'draft').length
  if (compDraft > 0) out.push({ label: '이행점검 작성중', cls: 'doing' })
  const review = mus.reduce((a, m) => a + (m.needs_review || 0), 0)
  if (review > 0) out.push({ label: `증상조사표 검수 ${review}건`, cls: 'bad' })
  if (out.length === 0) out.push({ label: '특이 업무 없음 · 정기 방문', cls: 'muted' })
  return {
    chips: out,
    inspDraft,
    riskDoing: riskDoing > 0,
    compDraft: comp.some((c) => c.status === 'draft'),
  }
}

export function TodayHero(p: {
  today: Date
  items: TodayItem[]
  schools: SchoolLite[]
  unvisited: number
}) {
  const nav = useNavigate()
  const { user } = useAuth()
  const { today, items, schools } = p
  const YM = `${today.getFullYear()}-${pad2(today.getMonth() + 1)}`
  const doneCount = items.filter((i) => i.done).length
  const pending = items.filter((i) => !i.done) // [103] 완료된 방문은 오늘의 할 일 리스트에서 제외 (건수 집계에는 포함)

  const schoolById = useMemo(() => {
    const m = new Map<string, SchoolLite>()
    schools.forEach((s) => m.set(s.id, s))
    return m
  }, [schools])

  // 행 클릭 시 빠른 실행 버튼(안전점검·근골격계·대장) 펼침 [044]
  const [openKey, setOpenKey] = useState<string | null>(null)

  // 학교별 미완 업무 조회 — 오늘 방문 대상 학교만(소수) 병렬 호출
  const [tasks, setTasks] = useState<Record<string, SchoolTasks>>({})
  const idsKey = items.map((i) => i.school_id).filter(Boolean).join(',')
  useEffect(() => {
    let alive = true
    const ids = idsKey ? idsKey.split(',') : []
    if (ids.length === 0) { setTasks({}); return }
    void Promise.all(
      ids.map(async (id) => {
        const [insp, risk, comp, mus] = await Promise.all([
          api<InspRow[]>(`/inspections?school_id=${id}`).catch(() => [] as InspRow[]),
          api<StatusRow[]>(`/risk?school_id=${id}`).catch(() => [] as StatusRow[]),
          api<StatusRow[]>(`/compliance?school_id=${id}`).catch(() => [] as StatusRow[]),
          api<MusRow[]>(`/musculo?school_id=${id}`).catch(() => [] as MusRow[]),
        ])
        // [161] 안전점검 '이어서 작성'은 본인 작성분만 — 작성자 정보가 있는 다른 점검자의 작성중 점검은 제외
        const login = user?.login ?? ''
        const myInsp = insp.filter((r) => !r.inspector_id || r.inspector_id === login)
        return [id, deriveTasks(myInsp, risk, comp, mus, YM)] as const
      }),
    ).then((pairs) => { if (alive) setTasks(Object.fromEntries(pairs)) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, user?.login])

  // [G-5] 현장 할 일 로드 — 점검자 앱 메모 시트의 [할 일]과 실시간 공유
  const [fieldTodos, setFieldTodos] = useState<FieldTodo[]>([])
  useEffect(() => {
    let alive = true
    api<{ todos: FieldTodo[] }>('/field/school-memos/todos')
      .then((d) => { if (alive) setFieldTodos(Array.isArray(d.todos) ? d.todos : []) })
      .catch(() => { if (alive) setFieldTodos([]) })
    return () => { alive = false }
  }, [])

  async function toggleFieldTodo(t: FieldTodo) {
    const next = !t.done
    setFieldTodos((prev) => prev.map((x) => (x.id === t.id ? { ...x, done: next } : x)))
    try {
      await api(`/field/school-memos/${t.id}?school_id=${t.school_id}`, {
        method: 'PATCH', body: JSON.stringify({ done: next }),
      })
    } catch {
      setFieldTodos((prev) => prev.map((x) => (x.id === t.id ? { ...x, done: t.done } : x)))
    }
  }
  const ftOpen = fieldTodos.filter((t) => !t.done).length

  return (
    <div className="hm-card hm-today">
      <div className="hm-strip" />
      <div className="hm-cyc-head">
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2>오늘의 할 일</h2>
          <div className="hm-tagline">
            {today.getMonth() + 1}월 {today.getDate()}일 ({DOW[today.getDay()]}) · 방문 예정 {items.length - doneCount}곳 · 완료 {doneCount}곳
          </div>
        </div>
        <div className="hm-td-sum">
          <div className="n">
            {doneCount}
            <small> / {items.length}곳</small>
          </div>
          <div className={'s' + (items.length > 0 && doneCount === items.length ? ' ok' : '')}>오늘 방문</div>
        </div>
      </div>

      <div className="hm-td-list">
        {items.length === 0 ? (
          <div className="hm-td-empty">
            <ListTodo size={26} strokeWidth={1.6} />
            <b>오늘 방문 일정이 없습니다</b>
            <span>
              아래 캘린더에서 방문 계획을 추가하세요
              {p.unvisited > 0 && <> · 이번 달 미방문 <em>{p.unvisited}개교</em></>}
            </span>
          </div>
        ) : pending.length === 0 ? (
          /* [103] 전부 완료 시 리스트 대신 완료 안내 */
          <div className="hm-td-empty">
            <ListTodo size={26} strokeWidth={1.6} />
            <b>오늘 방문을 모두 완료했습니다</b>
            <span>업무 기록은 각 학교 상세에서 확인하세요</span>
          </div>
        ) : (
          pending.map((it, idx) => {
            const sc = it.school_id ? schoolById.get(it.school_id) : undefined
            const st = it.school_id ? tasks[it.school_id] : undefined
            const chips = st?.chips
            const inspDraft = st?.inspDraft ?? false
            const musDraft = openKey === it.key ? hasMusDraft(it.school_id) : false // 펼친 행만 검사
            const clickable = !!it.school_id
            return (
              <div
                key={it.key}
                className={'hm-td-row' + (it.done ? ' done' : '') + (clickable ? ' hm-clickable' : '') + (openKey === it.key ? ' open' : '')}
                role={clickable ? 'button' : undefined}
                tabIndex={clickable ? 0 : undefined}
                onClick={() => { if (it.school_id) setOpenKey((k) => (k === it.key ? null : it.key)) }}
                onKeyDown={(e) => { if (e.key === 'Enter' && it.school_id) setOpenKey((k) => (k === it.key ? null : it.key)) }}
              >
                <span className={'hm-td-st' + (it.done ? ' ok' : '')}>
                  {it.done ? <CheckCircle2 size={17} strokeWidth={2.2} /> : idx + 1}
                </span>
                <div className="hm-td-main">
                  <div className="t">
                    {it.name}
                    {sc?.school_level && <i>{sc.school_level}</i>}
                    {sc?.manager && <span className="mg">점검자 {sc.manager}</span>}
                  </div>
                  <div className="chips">
                    {it.done ? (
                      <span className="hm-td-chip muted">방문 완료 · 업무 기록은 학교 상세에서 확인</span>
                    ) : chips ? (
                      chips.map((c, i) => (
                        <span key={i} className={'hm-td-chip ' + c.cls}>{c.label}</span>
                      ))
                    ) : it.school_id ? (
                      <span className="hm-td-chip muted">업무 확인 중…</span>
                    ) : (
                      <span className="hm-td-chip muted">방문 예정</span>
                    )}
                  </div>
                  {/* 빠른 실행 — 행 클릭으로 펼침 [044] */}
                  {openKey === it.key && it.school_id && (
                    <div className="hm-td-actions" onClick={(e) => e.stopPropagation()}>
                      {/* [058][065] 업무별 진행중이면 각 버튼이 '이어서 작성하기'로 전환 */}
                      {inspDraft ? (
                        <button className="hm-qbtn hm-qbtn-resume" onClick={() => nav(`/inspection/new?school=${it.school_id}&resumeall=1`)}>
                          <ClipboardCheck size={13} /> 안전점검 이어서 작성하기
                        </button>
                      ) : (
                        <button className="hm-qbtn" onClick={() => nav(`/inspection/new?school=${it.school_id}`)}>
                          <ClipboardCheck size={13} /> 안전점검 작성
                        </button>
                      )}
                      {/* 근골격계 — 보고서 초안(localStorage 자동 저장·복원)이 있으면 이어서 작성 [065] */}
                      {musDraft ? (
                        <button className="hm-qbtn hm-qbtn-resume" onClick={() => nav(`/musculo/report?school=${it.school_id}`)}>
                          <Activity size={13} /> 근골격계 이어서 작성하기
                        </button>
                      ) : (
                        <button className="hm-qbtn" onClick={() => nav(`/musculo/report?school=${it.school_id}`)}>
                          <Activity size={13} /> 근골격계 보고서
                        </button>
                      )}
                      {/* 위험성평가·이행점검 — 진행중일 때만 이어서 작성 버튼 노출 [065] */}
                      {st?.riskDoing && (
                        <button className="hm-qbtn hm-qbtn-resume" onClick={() => nav(`/risk?school=${it.school_id}`)}>
                          <AlertTriangle size={13} /> 위험성평가 이어서 작성하기
                        </button>
                      )}
                      {st?.compDraft && (
                        <button className="hm-qbtn hm-qbtn-resume" onClick={() => nav(`/compliance?school=${it.school_id}`)}>
                          <FileCheck2 size={13} /> 이행점검 이어서 작성하기
                        </button>
                      )}
                      <button className="hm-qbtn" onClick={() => nav('/schools/' + it.school_id)}>
                        <BookOpen size={13} /> 대장 보기
                      </button>
                    </div>
                  )}
                </div>
                <span className={'hm-td-pill' + (it.done ? ' ok' : '')}>{it.done ? '방문 완료' : '방문 예정'}</span>
                {clickable && <ChevronRight size={16} className="hm-td-arr" />}
              </div>
            )
          })
        )}
      </div>

      {/* [G-5] 현장 할 일 — 점검자 앱 메모(할 일)와 실시간 공유, 기한별 그룹 */}
      {fieldTodos.length > 0 && (
        <div className="hm-ft">
          <div className="hm-ft-head">
            <StickyNote size={14} strokeWidth={2} />
            <h3>현장 할 일</h3>
            <span className={'hm-td-chip' + (ftOpen > 0 ? ' warn' : ' muted')}>
              {ftOpen > 0 ? `미완료 ${ftOpen}건` : '모두 완료'}
            </span>
            <span className="hm-ft-src">점검자 앱 [메모 → 할 일]과 실시간 공유</span>
          </div>
          {FT_GROUPS.map((g) => {
            const rows = fieldTodos.filter((t) => (t.due ?? null) === g.due)
            if (rows.length === 0) return null
            return (
              <div className="hm-ft-group" key={g.label}>
                <div className="hm-ft-glabel">{g.label}</div>
                {rows.map((t) => (
                  <label className={'hm-ft-row' + (t.done ? ' done' : '')} key={t.id}>
                    <input
                      type="checkbox"
                      checked={t.done}
                      onChange={() => void toggleFieldTodo(t)}
                    />
                    <span className="sc" role="link" tabIndex={0}
                      onClick={(e) => { e.preventDefault(); nav('/schools/' + t.school_id) }}
                      onKeyDown={(e) => { if (e.key === 'Enter') nav('/schools/' + t.school_id) }}>
                      {schoolLabel(t.school_name, t.school_id)}
                    </span>
                    <span className="tx">{t.text}</span>
                    {t.by && <span className="by">{t.by}</span>}
                  </label>
                ))}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
