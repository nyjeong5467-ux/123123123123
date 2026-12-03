// [201] 학교 상세(대장) — MSDS(유해화학물질) 칸. 공정별 물질명·취급여부를 칸 옆 [편집]으로 넣고 빼고 고친다.
//       저장 전 공정은 예전 방식으로 등록된 MSDS, 없으면 협회 양식 기본값을 보여준다.
//       위험성평가 ① 유해위험정보의 유해화학물질이 여기 값을 불러간다.
import { useEffect, useState } from 'react'
import { FileSpreadsheet, Pencil, Plus, Trash2 } from 'lucide-react'
import { InfoTip } from '../../components/InfoTip'
import {
  CHEM_DEFAULTS, EQUIP_PARTS, effectiveChem, isDefaultChemPart, isLegacyChemPart, loadSchoolChem, msdsPartOf, saveSchoolChem,
  type LegacyMsds, type SchoolChem,
} from '../../lib/schoolEquip'
import '../../styles/schoolequip.css'

export function SchoolMsdsCard({ sid, legacy }: { sid: string; legacy: LegacyMsds[] }) {
  const [saved, setSaved] = useState<SchoolChem>({})
  const [loaded, setLoaded] = useState(false)
  const [edit, setEdit] = useState(false)
  const [draft, setDraft] = useState<SchoolChem>({})
  const [part, setPart] = useState(EQUIP_PARTS[0][0])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    let alive = true
    setLoaded(false)
    loadSchoolChem(sid)
      .then((d) => { if (alive) { setSaved(d); setLoaded(true) } })
      .catch(() => { if (alive) { setSaved({}); setLoaded(true) } })
    return () => { alive = false }
  }, [sid])

  const view = edit ? draft : effectiveChem(saved, legacy)
  const rows = view[part] ?? []
  const isDefault = !edit && isDefaultChemPart(saved, legacy, part)
  const isLegacy = !edit && isLegacyChemPart(saved, legacy, part)
  const missingDefaults = (CHEM_DEFAULTS[part] ?? []).filter((d) => !rows.some((r) => r.name.trim() === d.name))
  const setRows = (next: SchoolChem[string]) => setDraft((d) => ({ ...d, [part]: next }))
  // 공정을 정할 수 없는 예전 MSDS(구역 이름이 공정과 안 맞는 것) — 참고로만 보여준다
  const unmapped = legacy.filter((m) => msdsPartOf(m.area) === null && m.substances.length)

  async function save() {
    setBusy(true); setErr('')
    try {
      await saveSchoolChem(sid, draft)
      setSaved(await loadSchoolChem(sid))
      setEdit(false)
    } catch (e) {
      setErr(e instanceof Error ? e.message : '저장 실패')
    } finally { setBusy(false) }
  }

  return (
    <div className="ledger se-card" id="sd-msds">
      <div className="lh">
        <h2>MSDS
          <InfoTip>공정(급식·시설·미화·통학·당직)별 취급 화학물질입니다. 위험성평가 [유해위험정보]의 유해화학물질에 자동으로 불러옵니다. 「산업안전보건법」 제110·114조 — 취급 화학물질은 MSDS를 작성·게시해야 합니다.</InfoTip>
        </h2>
        <div className="sp" />
        {!edit ? (
          <button className="btn btn-ghost sd-xs" disabled={!loaded} onClick={() => { setDraft(JSON.parse(JSON.stringify(effectiveChem(saved, legacy)))); setErr(''); setEdit(true) }}>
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
            const n = (view[k] ?? []).filter((r) => r.handled).length
            return (
              <button key={k} className={'se-part' + (part === k ? ' on' : '')} onClick={() => setPart(k)}>
                {label}{n > 0 && <span> · {n}</span>}{!edit && isDefaultChemPart(saved, legacy, k) && <i className="se-deftag">기본값</i>}
              </button>
            )
          })}
        </div>
        {isDefault && <div className="se-def">협회 양식 기본값입니다 — [편집]에서 학교에 맞게 넣고 빼고 취급 여부를 고친 뒤 저장하세요.</div>}
        {isLegacy && <div className="se-def">예전에 등록한 MSDS를 불러왔습니다 — [편집]에서 고쳐 저장하면 이 칸으로 관리됩니다.</div>}

        {!loaded ? <div className="tstate">불러오는 중…</div> : (
          <div className="se-scroll">{/* [202] 두 칸 높이를 맞추고 넘치면 표 안에서 스크롤 */}
          <table className="se-tbl">
            <thead><tr><th>화학물질명</th><th className="c">취급여부</th>{edit && <th />}</tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className={r.handled ? '' : 'se-off'}>
                  {edit ? (
                    <>
                      <td><input className="input" value={r.name} placeholder="화학물질명"
                        onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /></td>
                      <td className="c"><input type="checkbox" checked={r.handled}
                        onChange={() => setRows(rows.map((x, j) => (j === i ? { ...x, handled: !x.handled } : x)))} /></td>
                      <td className="c"><button className="btn btn-ghost se-del" title="삭제" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 size={13} /></button></td>
                    </>
                  ) : (
                    <>
                      <td>{r.name}</td>
                      <td className="c">{r.handled ? 'V' : ''}</td>
                    </>
                  )}
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={edit ? 3 : 2}><div className="tstate">등록된 화학물질이 없습니다{!edit && ' — [편집]에서 추가하세요'}.</div></td></tr>
              )}
            </tbody>
          </table>
          </div>
        )}

        {edit && (
          <div className="se-acts">
            <button className="btn btn-ghost sd-xs" onClick={() => setRows([...rows, { name: '', handled: true }])}><Plus size={13} /> 행 추가</button>
            {missingDefaults.length > 0 && (
              <button className="btn btn-ghost sd-xs" onClick={() => setRows([...rows, ...missingDefaults.map((d) => ({ ...d }))])}
                title="협회 유해위험정보 양식의 기본 유해화학물질 중 지금 목록에 없는 것을 다시 추가합니다">
                <FileSpreadsheet size={13} /> 기본값 다시 넣기 ({missingDefaults.length})
              </button>
            )}
          </div>
        )}
        {!edit && unmapped.length > 0 && (
          <div className="se-hint" style={{ marginTop: 8 }}>
            공정을 알 수 없는 예전 MSDS: {unmapped.map((m) => `${m.area}(${m.substances.join(', ')})`).join(' / ')} — [편집]에서 알맞은 공정에 옮겨 적으세요.
          </div>
        )}
      </div>
    </div>
  )
}
