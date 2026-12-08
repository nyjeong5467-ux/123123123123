// 교육청 미업로드 — 수동 처리(비상 경로, 2026-12-03).
// 봇이 못 올린 안전점검(전송 실패 / 하루 넘게 대기)을 방문(학교×점검일) 단위로 보여 준다.
// 봇이 고장 나도 업무가 멈추지 않게: 점검표를 열어 교육청 사이트에 직접 옮겨 적고 '직접 올림'을 누르거나,
// 원인을 고친 뒤 '다시 보내기'로 봇에 다시 맡긴다.
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ExternalLink, RefreshCw, Send } from 'lucide-react'
import { api } from '../../lib/api'
import { can } from '../../lib/perms'
import { schoolLabel } from '../../lib/schoolLabel'

type Visit = {
  school_id: string
  school_name: string
  visit_date: string
  kind: 'failed' | 'stale'
  reason: string
  detail: string
  cancelled: boolean
  members: { id: string; part: string; status: string }[]
}

// 서버 조건과 같게(2026-12-03): 수동 완료(manual-done)는 본사 관리자 역할(require_hq) + eduoffice.manage 항목.
const HQ_ROLES = ['hq_admin', 'executive']

export default function UnuploadedPanel() {
  const [canManage, setCanManage] = useState(false)
  useEffect(() => {
    api<{ role?: string }>('/auth/me')
      .then((me) => setCanManage(HQ_ROLES.includes(me?.role || '') && can(me, 'eduoffice.manage')))
      .catch(() => setCanManage(false))
  }, [])
  const [rows, setRows] = useState<Visit[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const r = await api<Visit[]>('/eduoffice/unuploaded')
      setRows(Array.isArray(r) ? r : [])
    } catch {
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { void load() }, [load])

  const key = (v: Visit) => `${v.school_id}_${v.visit_date}`

  async function resend(v: Visit) {
    if (!window.confirm(`${v.school_name} ${v.visit_date} 점검(${v.members.length}건)을 봇에 다시 맡길까요?\n원인(학교 이름 등)을 고친 뒤에 누르세요.`)) return
    setBusy(key(v)); setMsg('')
    try {
      for (const m of v.members) {
        await api(`/inspections/${m.id}/request-eduoffice`, { method: 'POST' })
      }
      setMsg(`${v.school_name} — 다시 보내기 등록됨`)
      await load()
    } catch (e) {
      setMsg(e instanceof Error ? `다시 보내기 실패: ${e.message}` : '다시 보내기 실패')
    } finally {
      setBusy('')
    }
  }

  async function manualDone(v: Visit) {
    if (!window.confirm(`${v.school_name} ${v.visit_date} 점검을 교육청 사이트에 직접 올리셨나요?\n'전송완료(수동)'로 표시하고 목록에서 뺍니다.`)) return
    setBusy(key(v)); setMsg('')
    try {
      const r = await api<{ done?: string[]; skipped?: { id: string; reason: string }[] }>('/eduoffice/manual-done', {
        method: 'POST', body: JSON.stringify({ ids: v.members.map((m) => m.id) }),
      })
      const skipped = r?.skipped || []
      setMsg(skipped.length
        ? `${v.school_name} — ${(r?.done || []).length}건 표시, ${skipped.length}건 제외(${skipped[0].reason})`
        : `${v.school_name} — 전송완료(수동)로 표시됨`)
      await load()
    } catch (e) {
      setMsg(e instanceof Error ? `표시 실패: ${e.message}` : '표시 실패')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="ledger" style={{ marginBottom: 20 }}>
      <div className="lh">
        <h2><AlertTriangle size={18} /> 교육청에 못 올라간 점검 — 직접 처리</h2>
        <div className="sp" />
        {msg && <span className="pillx ok">{msg}</span>}
        <span className={'pillx ' + (rows.length ? 'late' : 'ok')}>{rows.length ? `${rows.length}곳` : '없음'}</span>
        <button className="btn btn-ghost" onClick={() => void load()}><RefreshCw size={14} /> 새로고침</button>
      </div>
      <div className="muted" style={{ fontSize: 12, padding: '0 26px 10px', lineHeight: 1.7, whiteSpace: 'normal' }}>
        봇이 올리지 못한 점검입니다. ① <b>점검표 열기</b>로 내용을 보고 교육청 사이트에 직접 입력한 뒤 <b>직접 올림</b>을 누르거나,
        ② 원인(학교 이름 등)을 고친 다음 <b>다시 보내기</b>를 누르면 봇이 다시 올립니다.
      </div>
      <div className="twrap">
        <table className="tbl">
          <thead><tr><th>학교</th><th>점검일</th><th>공정</th><th>원인</th><th>작업</th></tr></thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} className="tstate">불러오는 중…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="tstate">못 올라간 점검이 없습니다.</td></tr>
            ) : rows.map((v) => (
              <tr key={key(v)}>
                <td><b>{schoolLabel(v.school_name, v.school_id)}</b></td>
                <td style={{ whiteSpace: 'nowrap' }}>{v.visit_date}</td>
                <td style={{ fontSize: 12 }}>{v.members.map((m) => m.part).join(', ')}</td>
                <td style={{ fontSize: 12, whiteSpace: 'normal', overflowWrap: 'anywhere' }} title={v.detail}>
                  <span className={'pillx ' + (v.kind === 'failed' ? 'late' : 'todo')} style={{ marginRight: 6 }}>
                    {v.kind === 'failed' ? '실패' : '오래 대기'}
                  </span>
                  {v.reason}
                  {v.cancelled && <span className="muted"> · 전송 취소된 건 포함</span>}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <Link className="btn btn-ghost" style={{ height: 28 }} to={`/inspection?school=${encodeURIComponent(v.school_id)}`}>
                    <ExternalLink size={12} /> 점검표 열기
                  </Link>{' '}
                  {canManage && (
                    <>
                      <button className="btn btn-ghost" style={{ height: 28 }} disabled={!!busy}
                        onClick={() => void resend(v)}>
                        <Send size={12} /> 다시 보내기
                      </button>{' '}
                      <button className="btn" style={{ height: 28 }} disabled={!!busy}
                        onClick={() => void manualDone(v)}>
                        <CheckCircle2 size={12} /> {busy === key(v) ? '처리 중…' : '직접 올림'}
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
