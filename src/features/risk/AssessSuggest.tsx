// [217] 위험성평가표 작성 사례 추천 — 점검자들이 2026 정기 위험성평가에서 실제로 작성한 평가표(391개교 엑셀)를 모은 DB.
//  · 데이터: src/data/assessCorpus.json — 공정별 { 위험발생 상황, 세부작업, 위험분류, 법적근거, 쓴 학교 수, 가능성·중대성,
//            현재 안전보건조치 사례[문구, 건수], 감소대책 사례[문구, 건수], 청취조사 의견 사례 } (학교·근로자 이름은 넣지 않음). 화면을 열 때만 불러온다.
//  · 행별 [추천]: 이 행의 위험발생 상황과 같거나 비슷한 사례 → 현재 조치·감소대책 문구를 골라 [적용]
//  · [작성 사례에서 행 추가]: 공정의 사례를 검색해 행으로 추가
import { useEffect, useMemo, useState } from 'react'
import { Lightbulb, Plus, Search } from 'lucide-react'
import { Modal } from '../../components/Modal'

export type CorpusItem = { s: string; t: string; f: string; law: string; n: number; ls: [number, number]; m: [string, number][]; r: [string, number][]; o?: string[] }
export type Corpus = Record<string, CorpusItem[]>

let cache: Promise<Corpus> | null = null
export function loadCorpus(): Promise<Corpus> {
  if (!cache) cache = import('../../data/assessCorpus.json').then((m) => (m.default ?? m) as unknown as Corpus)
  return cache
}
export function useCorpus(): Corpus | null {
  const [c, setC] = useState<Corpus | null>(null)
  useEffect(() => { let alive = true; loadCorpus().then((d) => { if (alive) setC(d) }).catch(() => {}); return () => { alive = false } }, [])
  return c
}

const squash = (t: string) => t.replace(/\s+/g, '')
function grams(t: string): Set<string> {
  const s = squash(t)
  const g = new Set<string>()
  for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2))
  return g
}
function sim(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0
  let n = 0
  a.forEach((x) => { if (b.has(x)) n++ })
  return n / (a.size + b.size - n)
}
/** 위험발생 상황이 같거나 비슷한 사례(최대 n개) — 같은 문구가 맨 위 */
export function similarItems(items: CorpusItem[], situation: string, n = 5): (CorpusItem & { score: number })[] {
  const q = grams(situation)
  if (!q.size) return []
  return items
    .map((it) => ({ ...it, score: squash(it.s) === squash(situation) ? 1.01 : sim(q, grams(it.s)) }))
    .filter((x) => x.score >= 0.18)
    .sort((a, b) => b.score - a.score || b.n - a.n)
    .slice(0, n)
}

type RowLike = { task: string; factor_class: string; legal_basis: string; situation: string; measure_current: string; reduction: string; likelihood: number; severity: number }
export type ApplyPatch = Partial<RowLike>

/** 행별 추천 — 현재 조치·감소대책 문구 사례 */
export function RowSuggestModal({ items, row, no, onApply, onClose }: {
  items: CorpusItem[]; row: RowLike; no: number; onApply: (p: ApplyPatch) => void; onClose: () => void
}) {
  const list = useMemo(() => similarItems(items, row.situation), [items, row.situation])
  const [sel, setSel] = useState(0)
  const [done, setDone] = useState('')
  const it = list[sel]
  const apply = (p: ApplyPatch, what: string) => { onApply(p); setDone(what) }
  return (
    <Modal title={<>작성 사례 추천 · 평가표 {no}번</>} onClose={onClose} width={900}
      footer={<button className="btn" onClick={onClose}>닫기</button>}>
      <div className="as-wrap">
        <div className="as-q"><span>이 행의 위험발생 상황</span>{row.situation || <i>비어 있음</i>}</div>
        {list.length === 0 ? (
          <div className="as-empty">비슷한 작성 사례가 없습니다. 위험발생 상황을 먼저 적거나 [작성 사례에서 행 추가]로 찾아보세요.</div>
        ) : (
          <>
            <div className="as-cap">비슷한 사례 — 다른 점검자들이 쓴 위험발생 상황</div>
            <div className="as-list">
              {list.map((x, i) => (
                <button key={i} className={'as-item' + (i === sel ? ' on' : '')} onClick={() => { setSel(i); setDone('') }}>
                  <span className="tx">{x.s}</span>
                  <span className="n">{x.score > 1 ? '같은 문구 · ' : ''}{x.n}개교</span>
                </button>
              ))}
            </div>
            {it && (
              <div className="as-detail">
                <div className="as-sec">
                  <div className="as-sec-h"><b>현재의 안전보건조치</b><span>많이 쓴 순</span></div>
                  {it.m.map(([t, c], i) => (
                    <div key={i} className="as-opt">
                      <div className="tx">{t}</div>
                      <span className="c">{c}건</span>
                      <button className="btn btn-ghost" onClick={() => apply({ measure_current: t }, `현재 조치 ${i + 1}`)}>적용</button>
                    </div>
                  ))}
                </div>
                <div className="as-sec">
                  <div className="as-sec-h"><b>위험성 감소대책</b><span>많이 쓴 순</span></div>
                  {it.r.map(([t, c], i) => (
                    <div key={i} className="as-opt">
                      <div className="tx">{t}</div>
                      <span className="c">{c}건</span>
                      <button className="btn btn-ghost" onClick={() => apply({ reduction: t }, `감소대책 ${i + 1}`)}>적용</button>
                    </div>
                  ))}
                </div>
                {it.o && it.o.length > 0 && (
                  <div className="as-sec as-ops">
                    <div className="as-sec-h"><b>청취조사에서 나온 근로자 의견</b><span>다른 학교 사례 — 위험발생 상황을 구체적으로 적을 때 참고</span></div>
                    {it.o.map((o, i) => <div key={i} className="as-op">· {o}</div>)}
                  </div>
                )}
                <div className="as-all">
                  <button className="btn btn-ghost" onClick={() => apply({
                    situation: it.s, task: row.task || it.t, factor_class: it.f || row.factor_class, legal_basis: it.law || row.legal_basis,
                    measure_current: it.m[0]?.[0] ?? row.measure_current, reduction: it.r[0]?.[0] ?? row.reduction,
                  }, '사례 전체')}>이 사례로 행 채우기(상황·조치·감소대책)</button>
                  {done && <span className="ok">{done} 적용됨</span>}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}

/** 공정 사례 검색 → 행 추가 */
export function AddFromCorpusModal({ items, partLabel, has, onAdd, onClose }: {
  items: CorpusItem[]; partLabel: string; has: (situation: string) => boolean; onAdd: (it: CorpusItem) => void; onClose: () => void
}) {
  const [q, setQ] = useState('')
  const [added, setAdded] = useState<string[]>([])
  const list = useMemo(() => {
    const s = squash(q)
    return items.filter((it) => !s || squash(it.s + it.t).includes(s)).slice(0, 80)
  }, [items, q])
  return (
    <Modal title={<>작성 사례에서 행 추가 · {partLabel}</>} onClose={onClose} width={900}
      footer={<button className="btn" onClick={onClose}>닫기</button>}>
      <div className="as-wrap">
        <div className="as-search"><Search size={14} /><input autoFocus value={q} placeholder="위험발생 상황·세부작업 검색 (예: 화상, 사다리, 감전)" onChange={(e) => setQ(e.target.value)} /></div>
        <div className="as-cap">2026 정기 위험성평가 {partLabel} 작성 사례 {items.length}개 중 {list.length}개 · 많이 쓴 순</div>
        <div className="as-rows">
          {list.map((it, i) => {
            const in_ = has(it.s) || added.includes(it.s)
            return (
              <div key={i} className="as-row">
                <span className="t">{it.t}</span>
                <span className="tx">{it.s}</span>
                <span className="n">{it.n}개교</span>
                <button className="btn btn-ghost" disabled={in_} onClick={() => { onAdd(it); setAdded((a) => [...a, it.s]) }}>
                  {in_ ? '표에 있음' : <><Plus size={12} /> 추가</>}
                </button>
              </div>
            )
          })}
          {list.length === 0 && <div className="as-empty">검색 결과가 없습니다.</div>}
        </div>
      </div>
    </Modal>
  )
}

export const SuggestIcon = Lightbulb

/* ===== [218] 감소대책(3-3 불안전한 행동 · 3-4 불안전한 상태) 작성 사례 — 점검자 결과보고서(hwp 287개)에서 모음 =====
 *  src/data/reduceCorpus.json = { beh|st: { [공정]: [{ t: 단위작업명, a: 재해형태, x: [[감소대책 문구, 건수]], n: 건수 }] } } (이름 없음) */
export type ReduceItem = { t: string; a: string; x: [string, number][]; n: number }
export type ReduceCorpus = { beh: Record<string, ReduceItem[]>; st: Record<string, ReduceItem[]> }
let rcache: Promise<ReduceCorpus> | null = null
export function loadReduce(): Promise<ReduceCorpus> {
  if (!rcache) rcache = import('../../data/reduceCorpus.json').then((m) => (m.default ?? m) as unknown as ReduceCorpus)
  return rcache
}
export function useReduce(): ReduceCorpus | null {
  const [c, setC] = useState<ReduceCorpus | null>(null)
  useEffect(() => { let alive = true; loadReduce().then((d) => { if (alive) setC(d) }).catch(() => {}); return () => { alive = false } }, [])
  return c
}

/** [219] 단위작업명 → 작업 낱말(입고/검수작업 → 입고·검수). 같은 뜻 낱말은 하나로 모은다 */
const SYN: [RegExp, string][] = [[/설거지/g, '세척'], [/운반/g, '이동'], [/보행/g, '이동'], [/전정/g, '예초'], [/조경/g, '예초'], [/말비계|고소/g, '사다리'], [/작업\s*공간/g, '작업공간']]
const STOP = new Set(['작업', '급식실', '급식', '시설관리', '시설', '관리', '비정형', '기타'])
export function workTokens(task: string): string[] {
  let t = task
  for (const [re, to] of SYN) t = t.replace(re, to)
  return [...new Set(t.split(/[\/·,.()\s]+/).map((w) => w.replace(/작업$/, '').trim()).filter((w) => w.length >= 2 && !STOP.has(w)))]
}
const tokHit = (a: string[], b: string[]) => a.some((x) => b.some((y) => x.includes(y) || y.includes(x)))

/** [220] 평가표 위험발생 상황 → 재해 형태 낱말(근골격계·화상·넘어짐 …). 사례의 재해 형태와 맞춰 본다 */
const HAZ: [RegExp, string[], string][] = [
  [/근골격|손목|허리|중량물|반복/, ['근골격'], '근골격계 질환'],
  [/화상|뜨거운|가열|스팀|증기|고온수/, ['화상'], '화상'],
  [/넘어짐|미끄러|걸려|전도/, ['넘어짐', '미끄러짐'], '넘어짐'],
  [/떨어짐|추락|고소|사다리|말비계/, ['추락', '떨어짐'], '추락'],
  [/감전|누전|전원부|콘센트/, ['감전'], '감전'],
  [/끼임/, ['끼임'], '끼임'],
  [/베임|절단|칼날|날카로운/, ['베임'], '베임'],
  [/흄|호흡기|분진|폐\s*질환/, ['호흡기', '폐질환'], '호흡기질환'],
  [/부딪힘|충돌/, ['부딪힘'], '부딪힘'],
  [/맞음|낙하|떨어져\s*맞/, ['맞음', '낙하'], '맞음'],
  [/비래|파편|튀/, ['비래'], '비래'],
]
export function hazardsOf(situation: string): { keys: string[]; label: string }[] {
  return HAZ.filter(([re]) => re.test(situation)).map(([, keys, label]) => ({ keys, label }))
}

export type FitItem = { text: string; c: number; t: string; a: string; acc: string; score: number; same: boolean }
/** [220] 평가표 행(작업·위험발생 상황)에 맞는 감소대책 — 재해 형태가 맞는 사례, 같은 작업 사례가 있으면 그것만 */
export function fitReduce(rc: ReduceCorpus, kind: 'beh' | 'st', part: string, src: { task: string; situation: string }, ownOnly = false): FitItem[] {
  const haz = hazardsOf(src.situation)
  if (!haz.length) return []
  const stoks = workTokens(src.task)
  const sg = grams(src.situation)
  const out: FitItem[] = []
  const pool = ownOnly ? (rc[kind][part] ?? []) : [...(rc[kind][part] ?? []), ...(rc[kind === 'beh' ? 'st' : 'beh'][part] ?? [])]
  for (const it of pool) {
    const ia = squash(it.a)
    const h = haz.find((x) => x.keys.some((k) => ia.includes(k)))
    if (!h) continue
    const same = stoks.length ? tokHit(stoks, workTokens(it.t)) : true
    for (const [text, c] of it.x) {
      if (out.some((o) => squash(o.text) === squash(text))) continue
      out.push({ text, c, t: it.t, a: it.a, acc: it.a || h.label, same, score: (same ? 2 : 0) + sim(sg, grams(text)) + Math.min(c, 200) / 2000 })
    }
  }
  const sameOnes = out.filter((o) => o.same)
  return (sameOnes.length ? sameOnes : out).sort((a, b) => b.score - a.score).slice(0, 5)
}
/** [221] 미리 채울 감소대책 — 같은 작업·같은 재해 형태 사례 중 점검자들이 가장 많이 쓴 것(없으면 null) */
export function topReduce(rc: ReduceCorpus, kind: 'beh' | 'st', part: string, src: { task: string; situation: string }): FitItem | null {
  const list = fitReduce(rc, kind, part, src, true).filter((o) => o.same)
  return list.length ? list.reduce((a, b) => (b.c > a.c ? b : a)) : null
}

/** 3-3·3-4 행별 감소대책 추천 — 이 행의 단위작업·재해형태·내용과 비슷한 사례 순(같은 표 사례 먼저, 다른 표 사례는 아래) */
export function ReduceSuggestModal({ kind, rc, part, row, src, onApply, onClose }: {
  kind: 'beh' | 'st'; rc: ReduceCorpus; part: string; row: { task: string; accident_type: string; text: string }
  src?: { no: number; task: string; situation: string } // [220] 이 행이 넘어온 평가표 행
  onApply: (text: string, accident?: string) => void; onClose: () => void
}) {
  const [done, setDone] = useState('')
  const [q, setQ] = useState('')
  const [all, setAll] = useState(false) // [219] 관련 없는 작업의 사례까지 보기
  const rowToks = useMemo(() => workTokens(row.task), [row.task])
  const list = useMemo(() => {
    // 재해 형태가 같으면 우선, 다음 단위작업명, 마지막으로 내용이 비슷한 순
    const acc = squash(row.accident_type)
    const tg = grams(row.task)
    const xg = grams(row.text)
    const pool = [
      ...(rc[kind][part] ?? []).map((it) => ({ ...it, other: false })),
      ...(rc[kind === 'beh' ? 'st' : 'beh'][part] ?? []).map((it) => ({ ...it, other: true })),
    ]
    const out: { text: string; c: number; t: string; a: string; other: boolean; score: number }[] = []
    // [219] 이 행의 단위작업(입고·검수 등)과 같은 작업의 사례만 — 단위작업명이 없으면 재해 형태가 같은 사례만
    const related = (it: ReduceItem) => (rowToks.length ? tokHit(rowToks, workTokens(it.t)) : !!acc && squash(it.a).includes(acc))
    for (const it of pool) if (all || related(it)) for (const [text, c] of it.x) {
      if (out.some((o) => squash(o.text) === squash(text))) continue
      const ia = squash(it.a)
      const accHit = acc && ia && (ia.includes(acc) || acc.includes(ia)) ? 1 : 0
      const score = accHit + sim(tg, grams(it.t)) * 0.6 + sim(xg, grams(text)) * 0.3 + (it.other ? -0.5 : 0)
      out.push({ text, c, t: it.t, a: it.a, other: it.other, score })
    }
    const s = squash(q)
    return out.filter((o) => !s || squash(o.text + o.t + o.a).includes(s)).sort((a, b) => b.score - a.score || b.c - a.c).slice(0, 30)
  }, [rc, kind, part, row.task, row.accident_type, row.text, q, all, rowToks])
  const label = kind === 'beh' ? '불안전한 행동' : '불안전한 상태'
  // [220] 평가표 N번의 위험발생 상황에 맞는 재해 형태 + 감소대책 — 같은 작업이면서 재해 형태가 맞는 사례
  const haz = useMemo(() => (src ? hazardsOf(src.situation) : []), [src])
  const fit = useMemo(() => (src ? fitReduce(rc, kind, part, src) : []), [src, rc, kind, part])
  return (
    <Modal title={<>감소대책 작성 사례 · {label}</>} onClose={onClose} width={860}
      footer={<button className="btn" onClick={onClose}>닫기</button>}>
      <div className="as-wrap">
        <div className="as-q"><span>이 행</span>{[row.task, row.accident_type].filter(Boolean).join(' · ') || <i>단위작업명·재해 형태 없음</i>}</div>
        {src && (
          <div className="as-fit">
            <div className="as-fit-h">
              <b>평가표 {src.no}번에 맞는 추천</b>
              <span>{src.situation}</span>
              {haz.length > 0 && <em>재해 형태: {haz.map((h) => h.label).join(' · ')}</em>}
            </div>
            {fit.length === 0 ? <div className="as-empty">평가표 {src.no}번의 위험발생 상황에 맞는 사례가 없습니다 — 아래 작업 관련 사례를 참고하세요.</div> : fit.map((o, i) => (
              <div key={i} className="as-row as-rrow">
                <span className="t">{o.t}<small className="acc">{o.acc}</small></span>
                <span className="tx">{o.text}</span>
                <span className="n">{o.c}건</span>
                <button className="btn btn-primary" onClick={() => { onApply(o.text, o.acc); setDone(`재해 형태 '${o.acc}'·감소대책 적용`) }}>적용</button>
              </div>
            ))}
          </div>
        )}
        <div className="as-search"><Search size={14} /><input value={q} placeholder="낱말로 찾기 (예: 사다리, 화상, 넘어짐)" onChange={(e) => setQ(e.target.value)} /></div>
        <div className="as-cap as-capx">
          <span>{all ? '모든 작업의 감소대책 사례' : rowToks.length ? <>‘{rowToks.join('·')}’ 작업 관련 감소대책만</> : '재해 형태가 같은 감소대책만'} — 2026 정기 위험성평가 결과보고서{done && <b className="as-okc"> · {done}</b>}</span>
          <label><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> 다른 작업 사례도 보기</label>
        </div>
        <div className="as-rows">
          {list.map((o, i) => (
            <div key={i} className="as-row as-rrow">
              <span className="t">{o.t}{o.a && <small>{o.a}</small>}{o.other && <small className="oth">{kind === 'beh' ? '3-4 사례' : '3-3 사례'}</small>}</span>
              <span className="tx">{o.text}</span>
              <span className="n">{o.c}건</span>
              <button className="btn btn-ghost" onClick={() => { onApply(o.text); setDone('적용했습니다') }}>적용</button>
            </div>
          ))}
          {list.length === 0 && <div className="as-empty">{all ? '사례가 없습니다.' : '이 작업과 관련된 감소대책 사례가 없습니다 — 직접 작성하거나 [다른 작업 사례도 보기]를 켜 보세요.'}</div>}
        </div>
      </div>
    </Modal>
  )
}
