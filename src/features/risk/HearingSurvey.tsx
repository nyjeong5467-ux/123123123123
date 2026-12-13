// 청취조사에 의한 유해·위험요인 조사표 (개인별) — 위험성평가 사전조사 2단계 (0806 요청).
// 좌측: 부서별 종사자 명단(학교 대장 연동 + 수동 추가) · 우측: 개인별 조사표.
// 양식(실물 기준): 실시방법(고정 문구) · 수행자·근로자·실시일 · 경험담 1~3(서술 + 원인·판단) ·
//                  근로자 의견(유해·위험 경험의 원인과 판단) · 점검자 의견(개선에 대한 조건).
// [205] 다섯 공종 항상 표시 · 실시방법 빈칸 · 점검자 성명 · 근로자 성명은 그 공종 종사자에서 선택 · 이전 작성 내용(예시) 보기.
// 작년 작성분(hearing_prev)을 프리필하고, 저장은 부모 조사표 문서(PUT /risk/survey)에 hearing으로 실림.
import { useEffect, useMemo, useState } from 'react'
import { BookOpen, CheckCircle2, ChevronLeft, ChevronRight, Plus, UserRound, Users } from 'lucide-react'
import { Modal } from '../../components/Modal'
import { api } from '../../lib/api'
import { loadCorpus } from './AssessSuggest'
import { useAuth } from '../../lib/auth'
import '../../styles/hearing.css'

/* ===================== 데이터 모델 (sections.hearing) ===================== */
export type HearingExp = { text: string; cause: string } // 경험담 서술 + (원인·판단)
export type HearingSheet = {
  part: string
  worker_name: string
  surveyor: string
  date: string
  exps: HearingExp[] // 경험담 1~3
  worker_opinion: string // 근로자 의견 — 유해·위험 경험의 원인과 판단
  improve_cond: string // 수행자 의견 — 개선에 대한 조건
  method?: string // [205] 실시방법(빈칸 — 점검자가 적는다)
  done: boolean
}
export type HearingDoc = Record<string, HearingSheet>

const PARTS: [string, string, string][] = [
  // [part, 부서 라벨, 기본 호칭]
  ['catering', '급식', '조리'], ['facility', '시설', '시설'], ['cleaning', '미화', '미화'],
  ['commute', '통학', '통학'], ['night_duty', '당직', '당직'],
]

function emptyExps(): HearingExp[] {
  return [{ text: '', cause: '' }, { text: '', cause: '' }, { text: '', cause: '' }]
}
function todayYmd(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/* ===================== 대장 연동 ===================== */
type Worker = { part: string; count: number; names?: string[] }
type Ledger = { workers: Worker[] }
// [204] 학교 대장 현업종사자 개인 명단(GET /schools/{id}/staff) — 있으면 실명·직종으로 종사자별 조사표를 만든다
type Staff = { id: string; part: string; name: string; job: string; active: boolean; seq: number }
type Person = { part: string; name: string; job: string }

export function HearingSurvey(p: {
  sid: string
  value: HearingDoc | undefined
  prev: HearingDoc | undefined
  onChange: (doc: HearingDoc) => void
  onSave: () => void
  busy: boolean
  msg: string
  onNext?: () => void // 다음 탭으로 이동 (하단 우측 버튼)
}) {
  const { sid, value, prev } = p
  const { user } = useAuth()
  const defaultSurveyor = user ? (user.login === 'admin' ? '관리자' : user.login) : ''

  // 대장에서 부서별 인원수 → 명단 생성 기반
  const [ledger, setLedger] = useState<Ledger | null>(null)
  const [staff, setStaff] = useState<Staff[] | null>(null) // [204] 개인 명단 (null = 불러오는 중)
  useEffect(() => {
    if (!sid) return
    let alive = true
    setLedger(null); setStaff(null)
    api<Ledger>(`/schools/${sid}/ledger`)
      .then((d) => { if (alive) setLedger(d) })
      .catch(() => { if (alive) setLedger({ workers: [] }) })
    api<Staff[]>(`/schools/${sid}/staff`)
      .then((d) => { if (alive) setStaff(Array.isArray(d) ? d : []) })
      .catch(() => { if (alive) setStaff([]) })
    return () => { alive = false }
  }, [sid])

  // [204] 학교 대장 종사자 — 개인 명단(실명·직종) 우선, 없으면 부서별 인원수로 자리표시자
  const roster = useMemo<Person[]>(() => {
    if (!ledger || !staff) return []
    const out: Person[] = []
    for (const [part, , job] of PARTS) {
      const named = staff.filter((x) => x.part === part && x.active !== false).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
      if (named.length) { named.forEach((x) => out.push({ part, name: x.name, job: x.job || job })); continue }
      const w = ledger.workers.find((x) => x.part === part)
      const names = w?.names ?? []
      for (let i = 1; i <= (w?.count ?? 0); i++) out.push({ part, name: names[i - 1] || `${job}${i}`, job })
    }
    return out
  }, [ledger, staff])
  const newSheet = (who: Person, pv?: HearingSheet): HearingSheet => (pv
    ? { ...pv, part: who.part, worker_name: who.name, exps: pv.exps.map((e) => ({ ...e })), date: todayYmd(), surveyor: defaultSurveyor || pv.surveyor, done: false }
    : { part: who.part, worker_name: who.name, surveyor: defaultSurveyor, date: todayYmd(), exps: emptyExps(), worker_opinion: '', improve_cond: '', done: false, method: '' })

  // 올해 문서 초기화: 대장 종사자 한 명당 조사표 1장 × 작년 작성분 프리필(같은 이름) — 실시일=오늘, 수행자=로그인 사용자, 완료=해제
  useEffect(() => {
    if (value || !ledger || !staff) return
    const init: HearingDoc = {}
    const prevList = Object.values(prev ?? {})
    const seq: Record<string, number> = {}
    for (const who of roster) {
      seq[who.part] = (seq[who.part] ?? 0) + 1
      const key = `${who.part}-${seq[who.part]}`
      const pv = prevList.find((x) => x.part === who.part && x.worker_name === who.name) ?? prev?.[key]
      init[key] = newSheet(who, pv)
    }
    // 작년 문서에만 있는 인원(퇴사자 등)은 프리필하지 않음 — 필요 시 수동 추가
    p.onChange(init)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, ledger, staff, prev, roster])

  const doc = value ?? {}
  const keys = Object.keys(doc)
  const [sel, setSel] = useState('')
  const selKey = sel && doc[sel] ? sel : keys[0] ?? ''
  const sheet = doc[selKey]

  const doneCount = keys.filter((k) => doc[k].done).length
  // [204] 대장 명단에 새로 생긴 종사자(조사표가 아직 없는 사람) → 한 번에 추가
  const missingPeople = roster.filter((who) => !keys.some((k) => doc[k].part === who.part && doc[k].worker_name === who.name))
  function addMissing() {
    const next = { ...doc }
    for (const who of missingPeople) {
      let n = 1
      while (next[`${who.part}-${n}`]) n++
      next[`${who.part}-${n}`] = newSheet(who)
    }
    p.onChange(next)
  }
  const grouped = useMemo(
    // [205] 다섯 공종을 늘 보여준다 — 한 공종에 인원을 추가해도 다른 공종을 계속 고르고 추가할 수 있게
    () => PARTS.map(([part, label]) => ({ part, label, items: keys.filter((k) => doc[k].part === part) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [keys.join(','), doc],
  )

  function patchSheet(next: Partial<HearingSheet>) {
    if (!selKey) return
    p.onChange({ ...doc, [selKey]: { ...doc[selKey], ...next } })
  }
  function addPerson(part: string, job: string) {
    let n = 1
    while (doc[`${part}-x${n}`]) n++
    const key = `${part}-x${n}`
    // [205] 그 공종 종사자 중 아직 조사표가 없는 사람을 먼저 넣는다(없으면 자리표시자 — 근로자 성명에서 고름)
    const free = roster.find((w) => w.part === part && !Object.values(doc).some((x) => x.part === part && x.worker_name === w.name))
    p.onChange({
      ...doc,
      [key]: { part, worker_name: free?.name ?? `${job}(추가)`, surveyor: defaultSurveyor, date: todayYmd(), exps: emptyExps(), worker_opinion: '', improve_cond: '', done: false, method: '' },
    })
    setSel(key)
  }

  // [205] 이전 작성 내용 보기 — 모든 학교의 청취조사(올해·작년) 중 같은 공종 경험담을 예시로만 보여준다(보고서에는 넣지 않음)
  const [exOpen, setExOpen] = useState(false)
  const [exList, setExList] = useState<{ part: string; text: string; cause: string; opinion: string; improve: string; src?: string }[] | null>(null)
  const [exQ, setExQ] = useState('')
  const [exDone, setExDone] = useState('') // [206] 방금 적용한 안내
  // [206] 예시를 이 조사표의 경험담 칸(1~3)에 넣는다 — 내용·원인·판단만, 넣은 뒤엔 자유롭게 고친다
  function applyExample(slot: number, x: { text: string; cause: string }) {
    if (!sheet) return
    const cur = sheet.exps[slot]
    if ((cur?.text || '').trim() && !window.confirm(`경험담 ${slot + 1}에 이미 내용이 있습니다. 바꿀까요?`)) return
    patchSheet({ exps: sheet.exps.map((e, j) => (j === slot ? { text: x.text, cause: x.cause } : e)) })
    setExDone(`경험담 ${slot + 1}에 적용했습니다`)
    window.setTimeout(() => setExDone(''), 1800)
  }
  function openExamples() {
    setExOpen(true)
    if (exList) return
    type Ex = { part: string; text: string; cause: string; opinion: string; improve: string; src?: string }
    const fromServer = api<Record<string, { sections?: { hearing?: HearingDoc; hearing_prev?: HearingDoc } }>>('/risk/survey/summary')
      .then((bySchool) => {
        const out: Ex[] = []
        for (const r of Object.values(bySchool ?? {})) {
          for (const d of [r.sections?.hearing, r.sections?.hearing_prev]) {
            for (const sh of Object.values(d ?? {})) {
              for (const e of sh.exps ?? []) {
                const t = (e.text || '').trim()
                if (t && !out.some((x) => x.part === sh.part && x.text === t)) out.push({ part: sh.part, text: t, cause: (e.cause || '').trim(), opinion: (sh.worker_opinion || '').trim(), improve: (sh.improve_cond || '').trim() })
              }
            }
          }
        }
        return out
      })
      .catch(() => [] as Ex[])
    // [218] 2026 정기 위험성평가(점검자 엑셀 391개교)의 청취조사 의견 — 경험담 예시로 함께(원인·판단 = 그 평가표의 위험발생 상황, 이름 없음)
    const fromCorpus = loadCorpus()
      .then((c) => {
        const out: Ex[] = []
        for (const [pt, items] of Object.entries(c)) for (const it of items) for (const o of it.o ?? []) {
          if (!out.some((x) => x.part === pt && x.text === o)) out.push({ part: pt, text: o, cause: it.s, opinion: '', improve: '', src: '2026 정기 위험성평가' })
        }
        return out
      })
      .catch(() => [] as Ex[])
    Promise.all([fromServer, fromCorpus]).then(([a, b]) => setExList([...a, ...b.filter((x) => !a.some((y) => y.part === x.part && y.text === x.text))]))
  }

  const prevSheet = prev?.[selKey]
  // [204] 이전·다음 종사자 이동 — 명단 순서(부서 순)
  const order = grouped.flatMap((g) => g.items)
  const idx = order.indexOf(selKey)
  const go = (d: number) => { const k = order[idx + d]; if (k) setSel(k) }
  const jobOf = (k: string) => roster.find((w) => w.part === doc[k]?.part && w.name === doc[k]?.worker_name)?.job

  return (
    <div className="hs">
      <div className="hs-top">
        <span className="hs-title">청취조사에 의한 유해·위험요인 조사표</span>
        <span className="hs-hint">학교 대장의 현업종사자 한 명당 1장씩 작성합니다</span>
        <span className="hs-prog">
          작성 완료 <b className={doneCount === keys.length && keys.length > 0 ? 'ok' : ''}>{doneCount}</b> / {keys.length}명
          <i style={{ width: `${keys.length ? (doneCount / keys.length) * 100 : 0}%` }} />
        </span>
      </div>
      {missingPeople.length > 0 && (
        <div className="hs-missing">
          <Users size={14} /> 학교 대장 명단에 조사표가 없는 종사자 {missingPeople.length}명: {missingPeople.slice(0, 6).map((w) => w.name).join(', ')}{missingPeople.length > 6 ? ' 외' : ''}
          <button className="btn btn-primary" onClick={addMissing}>조사표 추가</button>
        </div>
      )}

      <div className="hs-wrap">
        {/* ── 좌측: 부서별 종사자 명단 ── */}
        <div className="hs-list">
          {keys.length === 0 && <div className="hs-empty">학교 대장에 현업종사자가 없습니다 — 학교 대장의 종사자 명단을 먼저 등록하거나 공종별 [인원 추가]로 넣으세요.</div>}
          {grouped.map((g) => {
            const gDone = g.items.filter((k) => doc[k].done).length
            const job = PARTS.find(([pt]) => pt === g.part)?.[2] ?? g.part
            return (
              <div key={g.part} className="hs-grp">
                <div className="hs-grp-h"><b>{g.label}</b><span>{gDone}/{g.items.length}</span></div>
                {g.items.map((k) => (
                  <button key={k} className={'hs-person' + (k === selKey ? ' on' : '') + (doc[k].done ? ' done' : '')} onClick={() => setSel(k)}>
                    {doc[k].done ? <CheckCircle2 size={15} className="ic ok" /> : <UserRound size={15} className="ic" />}
                    <span className="nm">{doc[k].worker_name}</span>
                    {jobOf(k) && <span className="jb">{jobOf(k)}</span>}
                    {prev && Object.values(prev).some((x) => x.part === doc[k].part && x.worker_name === doc[k].worker_name) && <span className="py">작년</span>}
                  </button>
                ))}
                <button className="hs-addp" onClick={() => addPerson(g.part, job)}><Plus size={11} /> 인원 추가</button>
              </div>
            )
          })}
        </div>

        {/* ── 우측: 종사자 개인별 조사표 (종이 양식 형태) ── */}
        {sheet ? (
          <div className="hs-sheet">
            <div className="hs-sheet-h">
              <b>{sheet.worker_name}</b>
              <span>{PARTS.find(([pt]) => pt === sheet.part)?.[1]}{jobOf(selKey) ? ` · ${jobOf(selKey)}` : ''}</span>
              {sheet.done && <span className="hs-donetag"><CheckCircle2 size={12} /> 작성 완료</span>}
              <span className="sp" />
              <button className="btn btn-ghost hs-nav" disabled={idx <= 0} onClick={() => go(-1)}><ChevronLeft size={14} /> 이전</button>
              <span className="hs-pos">{idx + 1} / {order.length}</span>
              <button className="btn btn-ghost hs-nav" disabled={idx >= order.length - 1} onClick={() => go(1)}>다음 <ChevronRight size={14} /></button>
            </div>

            <table className="hs-form">
              <colgroup><col className="h" /><col /><col className="h" /><col /><col className="h" /><col /></colgroup>
              <tbody>
                <tr><th>실시방법</th><td colSpan={5}><input value={sheet.method ?? ''} onChange={(e) => patchSheet({ method: e.target.value })} /></td></tr>
                <tr>
                  <th>점검자 성명</th><td><input value={sheet.surveyor} onChange={(e) => patchSheet({ surveyor: e.target.value })} /></td>
                  <th>근로자 성명</th><td>
                    {/* [205] 이 학교의 같은 공종 종사자 목록에서 고른다(목록에 없으면 직접 입력) */}
                    {(() => {
                      const opts = roster.filter((w) => w.part === sheet.part).map((w) => w.name)
                      const inList = opts.includes(sheet.worker_name)
                      return (
                        <select className="hs-sel" value={inList ? sheet.worker_name : '__custom'}
                          onChange={(e) => { if (e.target.value !== '__custom') patchSheet({ worker_name: e.target.value }); else patchSheet({ worker_name: '' }) }}>
                          {opts.map((n) => <option key={n} value={n}>{n}{roster.find((w) => w.part === sheet.part && w.name === n)?.job ? ` (${roster.find((w) => w.part === sheet.part && w.name === n)?.job})` : ''}</option>)}
                          <option value="__custom">{inList ? '직접 입력…' : sheet.worker_name || '직접 입력…'}</option>
                        </select>
                      )
                    })()}
                    {!roster.filter((w) => w.part === sheet.part).some((w) => w.name === sheet.worker_name) && (
                      <input className="hs-custom" value={sheet.worker_name} placeholder="근로자 성명 직접 입력" onChange={(e) => patchSheet({ worker_name: e.target.value })} />
                    )}
                  </td>
                  <th>수행일</th><td><input type="date" value={sheet.date} onChange={(e) => patchSheet({ date: e.target.value })} /></td>
                </tr>
                <tr><th colSpan={6} className="sec">경험한 내용 <span>※ 육하원칙(누가·언제·어디서·무엇을·어떻게·왜)에 따라 작성</span>
                  <button type="button" className="hs-exbtn" onClick={openExamples}><BookOpen size={12} /> 이전 작성 내용 보기</button></th></tr>
                {sheet.exps.map((exp, i) => (
                  <tr key={i}>
                    <th className="exp">경험담 {i + 1}</th>
                    <td colSpan={5}>
                      <textarea rows={2} value={exp.text}
                        onChange={(e) => patchSheet({ exps: sheet.exps.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
                      <div className="cause">
                        <span>(원인·판단)</span>
                        <input value={exp.cause}
                          onChange={(e) => patchSheet({ exps: sheet.exps.map((x, j) => (j === i ? { ...x, cause: e.target.value } : x)) })} />
                      </div>
                    </td>
                  </tr>
                ))}
                <tr>
                  <th colSpan={3} className="sec half">근로자 의견 <span>유해·위험 경험의 원인과 판단</span></th>
                  <th colSpan={3} className="sec half">점검자 의견 <span>개선에 대한 조건</span></th>
                </tr>
                <tr>
                  <td colSpan={3}><textarea rows={3} value={sheet.worker_opinion} onChange={(e) => patchSheet({ worker_opinion: e.target.value })} /></td>
                  <td colSpan={3}><textarea rows={3} value={sheet.improve_cond} onChange={(e) => patchSheet({ improve_cond: e.target.value })} /></td>
                </tr>
              </tbody>
            </table>
            {prevSheet && <div className="hs-prevnote">작년 작성분이 미리 채워져 있습니다 — 올해 면담 내용으로 검토·수정하세요.</div>}

            <div className="hs-acts">
              <button className="btn btn-primary" onClick={p.onSave} disabled={!sid || p.busy}>{p.busy ? '저장 중…' : '저장'}</button>
              <button className={'btn' + (sheet.done ? ' hs-done-on' : '')} onClick={() => patchSheet({ done: !sheet.done })}>
                <CheckCircle2 size={14} /> {sheet.done ? '작성 완료됨 (해제)' : `${sheet.worker_name} 작성 완료`}
              </button>
              {!sheet.done && idx < order.length - 1 && (
                <button className="btn btn-ghost" onClick={() => { patchSheet({ done: true }); go(1) }}>완료하고 다음 종사자 <ChevronRight size={14} /></button>
              )}
              {p.msg && <span className="hs-msg">{p.msg}</span>}
              {p.onNext && <button className="btn hs-next" onClick={p.onNext}>다음 단계 →</button>}
            </div>
          </div>
        ) : (
          <div className="hs-sheet hs-none">좌측 명단에서 공종별 종사자를 선택하거나 [인원 추가]를 누르세요.</div>
        )}
      </div>

      {exOpen && (() => {
        const part = sheet?.part ?? ''
        const label = PARTS.find(([pt]) => pt === part)?.[1] ?? ''
        const q = exQ.trim()
        const list = (exList ?? []).filter((x) => x.part === part)
          .filter((x) => !q || x.text.includes(q) || x.cause.includes(q) || x.opinion.includes(q) || x.improve.includes(q))
        return (
          <Modal title={`이전 작성 내용 — ${label} 경험담 예시`} width={680} onClose={() => setExOpen(false)}
            footer={<button className="btn btn-primary" onClick={() => setExOpen(false)}>닫기</button>}>
            <div className="hs-ex">
              <div className="hs-ex-note">지금까지 작성된 청취조사에서 모은 예시입니다. [경험담에 적용]을 누르면 이 조사표의 경험담 칸에 넣고, 넣은 뒤 학교 상황에 맞게 고치면 됩니다.{exDone && <b className="hs-ex-done">{exDone}</b>}</div>
              <input className="input" value={exQ} placeholder="낱말로 찾기 (예: 계단, 화상, 미끄러짐)" onChange={(e) => setExQ(e.target.value)} />
              {exList === null && <div className="hs-ex-empty">불러오는 중…</div>}
              {exList !== null && list.length === 0 && <div className="hs-ex-empty">{q ? '찾는 예시가 없습니다.' : `아직 쌓인 ${label} 경험담이 없습니다 — 작성·저장한 청취조사가 예시로 모입니다.`}</div>}
              {list.map((x, i) => (
                <div key={i} className="hs-ex-item">
                  <div className="t">{x.text}{x.src && <span className="hs-ex-src">{x.src}</span>}</div>
                  {x.cause && <div className="c">(원인·판단) {x.cause}</div>}
                  {(x.opinion || x.improve) && (
                    <div className="o">{x.opinion && <span><b>근로자 의견</b> {x.opinion}</span>}{x.improve && <span><b>점검자 의견</b> {x.improve}</span>}</div>
                  )}
                  {sheet && (() => {
                    const firstEmpty = sheet.exps.findIndex((e) => !(e.text || '').trim())
                    return (
                      <div className="ap">
                        <button className="btn btn-primary" onClick={() => applyExample(firstEmpty >= 0 ? firstEmpty : sheet.exps.length - 1, x)}>
                          경험담에 적용{firstEmpty >= 0 ? ` (경험담 ${firstEmpty + 1})` : ''}
                        </button>
                        <span>다른 칸:</span>
                        {sheet.exps.map((e, j) => (
                          <button key={j} className={'slot' + ((e.text || '').trim() ? ' full' : '')} title={(e.text || '').trim() ? '내용 있음 — 바꾸기' : '빈 칸'}
                            onClick={() => applyExample(j, x)}>{j + 1}</button>
                        ))}
                      </div>
                    )
                  })()}
                </div>
              ))}
            </div>
          </Modal>
        )
      })()}
    </div>
  )
}
