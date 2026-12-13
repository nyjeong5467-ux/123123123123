// ⑤ 위험성평가 참여자 (보고서 3-5) — 시작회의·평가결과 교육 참여자 서명지 (0806 요청).
// 산업안전보건법 제36조 2항 — 근로자 참여 기록. 청취조사 명단에서 한 번에 불러올 수 있음.
// [223][224] 시작회의 서명·일시 칸 삭제, 결과 교육 서명은 안전점검처럼 칸을 눌러 서명패드로 받는다(PNG dataURL 저장).
//       저장은 조사표 문서(PUT /risk/survey)의 participants — 백엔드 계약 변경 없음.
import { type CSSProperties, useState } from 'react'
import { createPortal } from 'react-dom'
import { SignaturePadModal } from '../../components/SignaturePadModal'
import '../../styles/assess.css'
import { Plus, Trash2, UsersRound } from 'lucide-react'
import type { HearingDoc } from './HearingSurvey'

export type ParticipantRow = {
  id: string
  part: string // 소속공정(부서)
  name: string // 성명
  kickoff_date: string // 시작회의 일시
  kickoff_signed: boolean // 시작회의 서명
  result_date: string // 결과 교육 일시
  result_signed: boolean // 결과 교육 서명
  result_sign?: string // [223] 결과 교육 서명 이미지(서명패드 PNG dataURL) — 비어 있고 result_signed면 이름만 서명
  note: string // 비고
}

const PART_LABEL: Record<string, string> = { catering: '급식', facility: '시설', cleaning: '미화', commute: '통학', night_duty: '당직' }
const PARTS = Object.entries(PART_LABEL)

const HINT: CSSProperties = { fontSize: 11.5, color: 'var(--muted)', fontWeight: 600 }
const SEC: CSSProperties = { border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px', marginTop: 14, background: 'var(--card)' }
const TH: CSSProperties = { fontSize: 11.5, fontWeight: 800, color: 'var(--muted)', padding: '7px 6px', textAlign: 'center', borderBottom: '1px solid var(--line)', whiteSpace: 'nowrap' }
const TD: CSSProperties = { padding: '4px 4px', textAlign: 'center', verticalAlign: 'middle' }
const IN: CSSProperties = { width: '100%', padding: '6px 8px', fontSize: 12.5 }

function rid(): string {
  return Math.random().toString(36).slice(2, 10)
}

export function Participants(p: {
  sid: string
  value: ParticipantRow[] | undefined
  hearing: HearingDoc | undefined
  hearingPrev: HearingDoc | undefined // ③ 탭 미방문 시 작년 명단으로 폴백
  onChange: (rows: ParticipantRow[]) => void
  onSave: () => void
  busy: boolean
  msg: string
}) {
  const rows = p.value ?? []
  const set = (next: ParticipantRow[]) => p.onChange(next)

  function importFromHearing() {
    // 올해 청취조사 명단 우선, 없으면 작년 명단으로 폴백
    const src = Object.values(p.hearing ?? {}).length > 0 ? p.hearing : p.hearingPrev
    const existing = new Set(rows.map((r) => r.part + '|' + r.name))
    const add: ParticipantRow[] = []
    for (const sheet of Object.values(src ?? {})) {
      const key = sheet.part + '|' + sheet.worker_name
      if (existing.has(key)) continue
      existing.add(key)
      add.push({ id: rid(), part: sheet.part, name: sheet.worker_name, kickoff_date: '', kickoff_signed: false, result_date: '', result_signed: false, note: '' })
    }
    if (add.length) set([...rows, ...add])
  }

  const signedResult = rows.filter((r) => r.result_signed).length
  const [padFor, setPadFor] = useState<string | null>(null) // 서명패드를 연 행 id
  const padRow = rows.find((r) => r.id === padFor)
  const patchRow = (id: string, next: Partial<ParticipantRow>) => set(rows.map((x) => (x.id === id ? { ...x, ...next } : x)))

  return (
    <div>
      <div style={HINT}>
        「산업안전보건법」 제36조 2항에 따라 위험성평가 전 과정에 근로자를 참여시키고 그 기록을 남깁니다.
        평가결과 교육(공유) 참여 일시를 기록하고, 결과 교육 서명은 서명 칸을 눌러 받습니다.
      </div>

      <div style={SEC}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13.5, fontWeight: 800 }}>3-5 위험성평가 참여자 명단</span>
          <button className="btn" style={{ fontSize: 12 }} onClick={importFromHearing}>
            <UsersRound size={13} /> 청취조사 명단 불러오기
          </button>
          <span style={{ marginLeft: 'auto', ...HINT }}>
            {rows.length}명 · 결과교육 서명 {signedResult}
          </span>
        </div>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <th style={{ ...TH, width: 44 }}>구분</th>
              <th style={{ ...TH, width: 110 }}>소속공정(부서)</th>
              <th style={{ ...TH, width: 130 }}>성명</th>
              <th style={{ ...TH, width: 170 }}>결과 교육 일시</th>
              <th style={{ ...TH, width: 170 }}>결과 교육 서명</th>
              <th style={TH}>비고</th>
              <th style={{ ...TH, width: 36 }} />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={7} style={{ ...TD, padding: 20, ...HINT }}>
                참여자가 없습니다 — "청취조사 명단 불러오기" 또는 "행 추가"로 등록하세요.
              </td></tr>
            )}
            {rows.map((r, i) => {
              const patch = (next: Partial<ParticipantRow>) => set(rows.map((x) => (x.id === r.id ? { ...x, ...next } : x)))
              return (
                <tr key={r.id}>
                  <td style={{ ...TD, fontSize: 12.5, fontWeight: 800 }}>{i + 1}</td>
                  <td style={TD}>
                    <select className="select" style={IN} value={r.part} onChange={(e) => patch({ part: e.target.value })}>
                      {PARTS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                    </select>
                  </td>
                  <td style={TD}><input className="input" style={IN} value={r.name} onChange={(e) => patch({ name: e.target.value })} /></td>
                  <td style={TD}><input className="input" style={IN} type="datetime-local" value={r.result_date} onChange={(e) => patch({ result_date: e.target.value })} /></td>
                  <td style={TD}>
                    {/* [223] 안전점검 서명과 같은 방식 — 칸을 누르면 서명패드, 서명 이미지 표시, 다시 누르면 다시 서명 */}
                    <div className={'pt-signbox' + (r.result_signed ? ' signed' : '')} role="button" tabIndex={0}
                      title={r.result_signed ? '클릭하면 다시 서명합니다' : '클릭하여 서명패드 열기'}
                      onClick={() => { if (!r.name.trim()) { window.alert('성명을 먼저 입력하세요.'); return } setPadFor(r.id) }}>
                      {r.result_sign
                        ? <img src={r.result_sign} alt={`${r.name} 서명`} />
                        : r.result_signed ? `${r.name.trim()} ✓` : '클릭하여 서명하기'}
                    </div>
                    {r.result_signed && (
                      <button className="pt-signclear" title="서명 지우기" onClick={() => patch({ result_signed: false, result_sign: '' })}>지우기</button>
                    )}
                  </td>
                  <td style={TD}><input className="input" style={IN} value={r.note} onChange={(e) => patch({ note: e.target.value })} /></td>
                  <td style={TD}>
                    <button className="btn" style={{ padding: '4px 7px' }} onClick={() => set(rows.filter((x) => x.id !== r.id))}><Trash2 size={13} /></button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <button className="btn" style={{ marginTop: 10, fontSize: 12 }}
          onClick={() => set([...rows, { id: rid(), part: 'catering', name: '', kickoff_date: '', kickoff_signed: false, result_date: '', result_signed: false, note: '' }])}>
          <Plus size={13} /> 행 추가
        </button>
      </div>

      {padRow && createPortal(
        <SignaturePadModal
          signer={padRow.name.trim()}
          onApply={(png) => { patchRow(padRow.id, { result_signed: true, result_sign: png }); setPadFor(null) }}
          onNameOnly={() => { patchRow(padRow.id, { result_signed: true, result_sign: '' }); setPadFor(null) }}
          onClose={() => setPadFor(null)}
        />,
        document.body,
      )}

      <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
        <button className="btn btn-primary" onClick={p.onSave} disabled={!p.sid || p.busy}>{p.busy ? '저장 중…' : '저장'}</button>
        {p.msg && <span style={{ fontSize: 12.5, color: 'var(--ok-ink)', fontWeight: 700 }}>{p.msg}</span>}
      </div>
    </div>
  )
}
