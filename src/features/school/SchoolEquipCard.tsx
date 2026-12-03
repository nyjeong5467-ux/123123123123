// [197] 학교 상세(대장) — 기계·기구 및 설비 칸. 공정별 명칭·수량, 칸 옆 [편집]으로 수정.
//       위험성평가 ① 유해위험정보의 기계·기구가 여기 값을 불러간다.
import { useEffect, useState } from 'react'
import { FileSpreadsheet, Pencil, Plus, Trash2 } from 'lucide-react'
import { InfoTip } from '../../components/InfoTip'
import { EQUIP_DEFAULTS, EQUIP_PARTS, effectiveEquip, isDefaultPart, loadSchoolEquip, saveSchoolEquip, type SchoolEquip } from '../../lib/schoolEquip'
import '../../styles/schoolequip.css'

export function SchoolEquipCard({ sid }: { sid: string }) {
  const [equip, setEquip] = useState<SchoolEquip>({})
  const [loaded, setLoaded] = useState(false)
  const [edit, setEdit] = useState(false)
  const [draft, setDraft] = useState<SchoolEquip>({})
  const [part, setPart] = useState(EQUIP_PARTS[0][0])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    let alive = true
    setLoaded(false)
    loadSchoolEquip(sid)
      .then((d) => { if (alive) { setEquip(d); setLoaded(true) } })
      .catch(() => { if (alive) { setEquip({}); setLoaded(true) } })
    return () => { alive = false }
  }, [sid])

  const view = edit ? draft : effectiveEquip(equip) // [199] 저장 전 공정은 협회 양식 기본값
  const isDefault = !edit && isDefaultPart(equip, part)
  const rows = view[part] ?? []
  const defaults = EQUIP_DEFAULTS[part] ?? []
  const missingDefaults = defaults.filter((d) => !rows.some((r) => r.name.trim() === d.name))
  const setRows = (next: SchoolEquip[string]) => setDraft((d) => ({ ...d, [part]: next }))

  async function save() {
    setBusy(true); setErr('')
    try {
      await saveSchoolEquip(sid, draft)
      setEquip(await loadSchoolEquip(sid))
      setEdit(false)
    } catch (e) {
      setErr(e instanceof Error ? e.message : '저장 실패')
    } finally { setBusy(false) }
  }

  return (
    <div className="ledger se-card" id="sd-equip">
      <div className="lh">
        <h2>기계·기구 및 설비
          <InfoTip>공정별로 학교에서 쓰는 기계·기구와 수량을 적습니다. 위험성평가 [유해위험정보]의 기계·기구에 자동으로 불러옵니다.</InfoTip>
        </h2>
        <div className="sp" />
        {!edit ? (
          <button className="btn btn-ghost sd-xs" disabled={!loaded} onClick={() => { setDraft(JSON.parse(JSON.stringify(effectiveEquip(equip)))); setErr(''); setEdit(true) }}>
            <Pencil size={13} /> 편집
          </button>
        ) : (
          <span className="sd-secbtns">
            {err && <span className="sd-err">{err}</span>}
            <button className="btn btn-ghost sd-xs" onClick={() => setEdit(false)} disabled={busy}>취소</button>
            <button className="btn btn-primary sd-xs" onClick={() => void save()} disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
          </span>
        )}
      </div>
      <div className="card-body">
        <div className="se-parts">
          {EQUIP_PARTS.map(([k, label]) => {
            const n = (view[k] ?? []).length
            return (
              <button key={k} className={'se-part' + (part === k ? ' on' : '')} onClick={() => setPart(k)}>
                {label}{n > 0 && <span> · {n}</span>}{!edit && isDefaultPart(equip, k) && <i className="se-deftag">기본값</i>}
              </button>
            )
          })}
        </div>

        {isDefault && <div className="se-def">협회 양식 기본값입니다 — [편집]에서 학교에 맞게 넣고 빼고 수량을 고친 뒤 저장하세요.</div>}
        {!loaded ? <div className="tstate">불러오는 중…</div> : (
          <div className="se-scroll">{/* [202] 두 칸 높이를 맞추고 넘치면 표 안에서 스크롤 */}
          <table className="se-tbl">
            <thead><tr><th>기계·기구 및 설비명</th><th className="c">수량</th>{edit && <th />}</tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {edit ? (
                    <>
                      <td><input className="input" value={r.name} placeholder="기계·기구·설비명"
                        onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /></td>
                      <td className="c"><input className="input se-qty" type="number" min={0} value={r.qty}
                        onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)))} /></td>
                      <td className="c"><button className="btn btn-ghost se-del" title="삭제" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 size={13} /></button></td>
                    </>
                  ) : (
                    <>
                      <td>{r.name}</td>
                      <td className="c">{r.qty > 0 ? r.qty : '–'}</td>
                    </>
                  )}
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={edit ? 3 : 2}><div className="tstate">
                  등록된 기계·기구가 없습니다{!edit && ' — [편집]에서 추가하세요'}.
                </div></td></tr>
              )}
            </tbody>
          </table>
          </div>
        )}

        {edit && (
          <div className="se-acts">
            <button className="btn btn-ghost sd-xs" onClick={() => setRows([...rows, { name: '', qty: 1 }])}><Plus size={13} /> 행 추가</button>
            {missingDefaults.length > 0 && (
              <button className="btn btn-ghost sd-xs" onClick={() => setRows([...rows, ...missingDefaults.map((d) => ({ ...d }))])}
                title="협회 유해위험정보 양식의 기본 기계·기구 중 지금 목록에 없는 것을 다시 추가합니다">
                <FileSpreadsheet size={13} /> 기본값 다시 넣기 ({missingDefaults.length})
              </button>
            )}
            <span className="se-hint">수량 0은 '–'(없음)로 표시됩니다.</span>
          </div>
        )}
      </div>
    </div>
  )
}
