// ① 학교 현황 (보고서 PART 1) — 정기 위험성평가 결과보고서의 1-1 학교 현황 · 1-2 재해발생 현황 (0806 요청).
// 학교명·학교장·소재지·현업종사원수는 학교 목록·대장에서 자동 프리필(수정 가능).
// 저장은 부모 조사표 문서(PUT /risk/survey)에 report_info로 실림 — 백엔드 계약 변경 없음.
import { type CSSProperties, useEffect, useState } from 'react'
import { api } from '../../lib/api'

export type AccYearRow = { year: string; workers: string; disease: string; injury: string; death: string }
export type ReportInfoData = {
  report_ym: string // 보고서 작성 연월 (표지)
  principal: string // 학교장
  address: string // 소재지
  worker_total: string // 현업종사원 수
  industry: string // 업종
  members: string // 위험성평가 구성원
  period: string // 평가 기간
  assessors: string // 평가자
  acc_years: AccYearRow[] // 재해발생 현황 (최근 3년)
  eval_kind?: 'initial' // [225] 최초 위험성평가(신설 학교) — 없으면 정기. 작성 내용은 같고 보고서 이름만 다르다
  auto_rev?: number // [194] 평가 연도 기준 자동값(평가 기간·작성 연월·재해 연도) 맞춤 적용 표시 — 1회만 맞추고 이후엔 수정값 존중
}

type SchoolLite = { id: string; name: string; principal?: string; address?: string }
type Ledger = { worker_total: number }

const SEC: CSSProperties = { border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px', marginTop: 14, background: 'var(--card)' }
const SEC_H: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 800, marginBottom: 10 }
const HINT: CSSProperties = { fontSize: 11.5, color: 'var(--muted)', fontWeight: 600 }
const GRID: CSSProperties = { display: 'grid', gridTemplateColumns: '150px 1fr', gap: 0, border: '1px solid var(--line)', borderRadius: 12, overflow: 'hidden' }
const LBL: CSSProperties = { background: 'var(--card-2)', padding: '9px 14px', fontSize: 12.5, fontWeight: 800, borderBottom: '1px solid var(--line-2)', display: 'flex', alignItems: 'center' }
const VAL: CSSProperties = { padding: '5px 8px', borderBottom: '1px solid var(--line-2)' }
const TH: CSSProperties = { fontSize: 11.5, fontWeight: 800, color: 'var(--muted)', padding: '7px 6px', textAlign: 'center', borderBottom: '1px solid var(--line)' }
const TD: CSSProperties = { padding: '4px 4px', textAlign: 'center' }
const IN_C: CSSProperties = { width: '100%', textAlign: 'center', padding: '6px 6px', fontSize: 12.5 }

function currentYear(): number {
  return new Date().getFullYear()
}
// [194] 평가 연도(당해년도) 기준 자동값 — 평가 기간 = 그해 4월~6월, 보고서 작성 연월 = 그해 6월,
//       재해발생 현황 = 직전 3개년(2026년 평가면 2025·2024·2023). 연도는 보고서 작성 연월 앞 4자리로 판단.
export const periodOf = (y: number) => `${y}년 4월 ~ 6월`
export const reportYmOf = (y: number) => `${y}. 06`
export const yearOfInfo = (v?: ReportInfoData) => Number((v?.report_ym || '').slice(0, 4)) || currentYear()
/** 연도에 맞춰 재해 3개년 행을 다시 짠다 — 같은 연도 행의 입력값은 유지, 새 연도 행은 빈 값 */
function accRowsOf(y: number, prev: AccYearRow[], workers: string): AccYearRow[] {
  return [y - 1, y - 2, y - 3].map((n) => {
    const old = prev.find((r) => r.year.trim() === String(n))
    return old ?? { year: String(n), workers, disease: '0', injury: '0', death: '0' }
  })
}
/** 평가 연도를 바꾸거나 처음 맞출 때 — 평가 기간·작성 연월·재해 연도 행을 그 연도로 */
export function withYear(v: ReportInfoData, y: number): ReportInfoData {
  return { ...v, period: periodOf(y), report_ym: reportYmOf(y), acc_years: accRowsOf(y, v.acc_years ?? [], v.worker_total || ''), auto_rev: 1 }
}
export function emptyReportInfo(): ReportInfoData {
  const y = currentYear()
  return {
    report_ym: reportYmOf(y),
    principal: '', address: '', worker_total: '', industry: '교육서비스업',
    members: '관리감독자, 산업안전보건 담당자, 현업종사원',
    period: periodOf(y),
    assessors: '관리감독자, 업무 담당자(행정,급식), 한국산업안전협회',
    acc_years: accRowsOf(y, [], ''),
    auto_rev: 1,
  }
}

export function ReportInfo(p: {
  sid: string
  school: SchoolLite | undefined
  value: ReportInfoData | undefined
  onChange: (v: ReportInfoData) => void
  onSave: () => void
  busy: boolean
  msg: string
  onNext?: () => void // 다음 탭으로 이동 (하단 우측 버튼)
}) {
  const { sid, school, value } = p

  // 대장 연동 — 현업종사원 수 (undefined = 불러오는 중, null = 실패)
  const [ledger, setLedger] = useState<Ledger | null | undefined>(undefined)
  useEffect(() => {
    if (!sid) return
    let alive = true
    setLedger(undefined)
    api<Ledger>(`/schools/${sid}/ledger`)
      .then((d) => { if (alive) setLedger(d) })
      .catch(() => { if (alive) setLedger(null) })
    return () => { alive = false }
  }, [sid])

  // [194] 학교 정보·대장 연동 — 학교와 대장을 다 불러온 뒤에 맞춘다(예전엔 불러오기 전에 빈 값으로 굳어 학교장·종사원 수가 비었음).
  //  · 학교장·소재지·현업종사원 수: 비어 있거나 0이면 학교 정보·대장 값으로 채움(직접 고친 값은 유지)
  //  · 재해 현황의 종사원 수 칸도 비어 있으면 같은 값으로
  //  · 예전에 저장된 보고서는 평가 연도 기준 자동값(평가 기간·작성 연월·재해 연도)을 한 번 맞춤
  useEffect(() => {
    if (!school || ledger === undefined) return
    const base = value ?? emptyReportInfo()
    let next = value?.auto_rev ? base : withYear(base, yearOfInfo(value))
    const wt = ledger && ledger.worker_total > 0 ? String(ledger.worker_total) : ''
    const fill: Partial<ReportInfoData> = {}
    if (!next.principal.trim() && school.principal?.trim()) fill.principal = school.principal.trim()
    if (!next.address.trim() && school.address?.trim()) fill.address = school.address.trim()
    if ((!next.worker_total.trim() || next.worker_total.trim() === '0') && wt) fill.worker_total = wt
    const workers = fill.worker_total ?? next.worker_total
    if (workers && workers !== '0' && next.acc_years.some((r) => !r.workers.trim() || r.workers.trim() === '0')) {
      fill.acc_years = next.acc_years.map((r) => (!r.workers.trim() || r.workers.trim() === '0' ? { ...r, workers } : r))
    }
    next = { ...next, ...fill }
    if (!value || next !== base || Object.keys(fill).length) p.onChange(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, school, ledger])

  const v = value ?? emptyReportInfo()
  const patch = (next: Partial<ReportInfoData>) => p.onChange({ ...v, ...next })
  const year = yearOfInfo(v)
  const yearOpts = [...new Set([currentYear() + 1, currentYear(), currentYear() - 1, currentYear() - 2, year])].sort((a, b) => b - a)

  const FIELDS: [string, keyof ReportInfoData, string][] = [
    ['학교장', 'principal', '학교장 성명'],
    ['소재지', 'address', '학교 주소'],
    ['현업종사원 수', 'worker_total', '학교 대장 종사자 수 (예: 8)'],
    ['업종', 'industry', ''],
    ['위험성평가 구성원', 'members', ''],
    ['평가 기간', 'period', ''],
    ['평가자', 'assessors', ''],
    ['보고서 작성 연월', 'report_ym', '예) 2026. 06'],
  ]

  return (
    <div>
      <div style={HINT}>
        보고서 표지·PART 1에 들어가는 내용입니다. 학교장·소재지·종사원 수는 학교 정보·대장에서 자동으로 채워지며 수정할 수 있습니다.
      </div>

      {/* 1-1 학교 현황 */}
      <div style={SEC}>
        <div style={SEC_H}>1-1 학교 현황
          <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, ...HINT }}>
            평가 연도
            <select className="select" style={{ height: 32, fontSize: 12.5, fontWeight: 700 }} value={year}
              onChange={(e) => p.onChange(withYear(v, Number(e.target.value)))}>
              {yearOpts.map((y) => <option key={y} value={y}>{y}년</option>)}
            </select>
            <span>평가 기간·작성 연월·재해 연도가 함께 바뀝니다</span>
          </span>
        </div>
        <div style={GRID}>
          <div style={LBL}>학교명</div>
          <div style={{ ...VAL, display: 'flex', alignItems: 'center', padding: '9px 14px', fontSize: 13, fontWeight: 700 }}>
            {school?.name ?? '—'} <span style={{ ...HINT, marginLeft: 8 }}>(선택된 학교 자동)</span>
          </div>
          {FIELDS.map(([label, key, ph]) => (
            <FragmentRow key={key} label={label} value={String(v[key] ?? '')} placeholder={ph} onChange={(s) => patch({ [key]: s } as Partial<ReportInfoData>)} />
          ))}
        </div>
      </div>

      {/* 1-2 재해발생 현황 */}
      <div style={SEC}>
        <div style={SEC_H}>1-2 재해발생 현황 <span style={HINT}>최근 3년 · 재해율(%) = 계 ÷ 현업종사원 수 × 100 (자동 계산)</span></div>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <th style={{ ...TH, width: 110 }}>구분(년도)</th>
              <th style={{ ...TH, width: 130 }}>현업종사원 수</th>
              <th style={TH}>질병</th>
              <th style={TH}>부상</th>
              <th style={TH}>사망</th>
              <th style={{ ...TH, width: 70 }}>계</th>
              <th style={{ ...TH, width: 90 }}>재해율(%)</th>
            </tr>
          </thead>
          <tbody>
            {v.acc_years.map((r, i) => {
              const total = (Number(r.disease) || 0) + (Number(r.injury) || 0) + (Number(r.death) || 0)
              const workers = Number(r.workers) || 0
              const rate = workers > 0 ? Math.round((total / workers) * 1000) / 10 : 0
              const set = (next: Partial<AccYearRow>) => patch({ acc_years: v.acc_years.map((x, j) => (j === i ? { ...x, ...next } : x)) })
              return (
                <tr key={i}>
                  <td style={TD}><input className="input" style={{ ...IN_C, fontWeight: 800 }} value={r.year} onChange={(e) => set({ year: e.target.value })} /></td>
                  <td style={TD}><input className="input" style={IN_C} value={r.workers} onChange={(e) => set({ workers: e.target.value })} /></td>
                  <td style={TD}><input className="input" style={IN_C} value={r.disease} onChange={(e) => set({ disease: e.target.value })} /></td>
                  <td style={TD}><input className="input" style={IN_C} value={r.injury} onChange={(e) => set({ injury: e.target.value })} /></td>
                  <td style={TD}><input className="input" style={IN_C} value={r.death} onChange={(e) => set({ death: e.target.value })} /></td>
                  <td style={{ ...TD, fontSize: 13, fontWeight: 800 }}>{total}</td>
                  <td style={{ ...TD, fontSize: 13, fontWeight: 800, color: total > 0 ? 'var(--red-ink)' : 'var(--ok-ink)' }}>{rate}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div style={{ ...HINT, marginTop: 6 }}>※ 산재 등록 이력이 있으면 산업재해 메뉴의 데이터를 참고해 입력하세요.</div>
      </div>

      <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
        <button className="btn btn-primary" onClick={p.onSave} disabled={!sid || p.busy}>{p.busy ? '저장 중…' : '저장'}</button>
        {p.msg && <span style={{ fontSize: 12.5, color: 'var(--ok-ink)', fontWeight: 700 }}>{p.msg}</span>}
        {p.onNext && (
          <button className="btn" style={{ marginLeft: 'auto', fontWeight: 800 }} onClick={p.onNext}>다음 →</button>
        )}
      </div>
    </div>
  )
}

function FragmentRow(p: { label: string; value: string; placeholder: string; onChange: (s: string) => void }) {
  return (
    <>
      <div style={LBL}>{p.label}</div>
      <div style={VAL}>
        <input className="input" style={{ width: '100%', fontSize: 12.5 }} value={p.value} placeholder={p.placeholder} onChange={(e) => p.onChange(e.target.value)} />
      </div>
    </>
  )
}

/** [225] 보고서 종류 이름 — 최초(신설 학교) / 정기 */
export const evalKindLabel = (v?: { eval_kind?: string } | null) => (v?.eval_kind === 'initial' ? '최초' : '정기')
