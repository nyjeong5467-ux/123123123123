import { useState } from 'react'
import { Modal } from './Modal'
import { api } from '../lib/api'

const MSDS_PARTS = ['급식', '시설', '미화', '통학', '당직']

export function MsdsFormModal({
  schoolId, onClose, onSaved,
}: {
  schoolId: string
  onClose: () => void
  onSaved: () => void
}) {
  const [area, setArea] = useState('')
  const [substances, setSubstances] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    if (!area.trim()) {
      setError('구역을 입력하세요.')
      return
    }
    setBusy(true)
    setError('')
    const body = JSON.stringify({
      area: area.trim(),
      substances: substances.split(',').map((s) => s.trim()).filter(Boolean),
    })
    try {
      await api(`/schools/${schoolId}/msds`, { method: 'POST', body })
      onSaved()
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장에 실패했습니다.')
      setBusy(false)
    }
  }

  return (
    <Modal
      title="MSDS 등록"
      onClose={onClose}
      footer={(
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={busy}>취소</button>
          <button className="btn btn-primary" onClick={save} disabled={busy}>저장</button>
        </>
      )}
    >
      {error && <div className="login-err">{error}</div>}
      <label className="field">
        <span>공정(구역)</span>
        {/* [197] 공정을 골라 등록 — 위험성평가 유해위험정보의 같은 공정 유해화학물질로 연동된다 */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {MSDS_PARTS.map((p) => (
            <button key={p} type="button" className={'btn ' + (area === p ? 'btn-primary' : 'btn-ghost')} style={{ height: 32, fontSize: 12.5 }}
              onClick={() => setArea(p)}>{p}</button>
          ))}
        </div>
        <input
          className="input"
          style={{ marginTop: 6 }}
          value={area}
          onChange={(e) => setArea(e.target.value)}
          placeholder="위에서 고르거나 직접 입력 (예: 급식)"
          required
        />
      </label>
      <label className="field">
        <span>취급 화학물질</span>
        <input
          className="input"
          value={substances}
          onChange={(e) => setSubstances(e.target.value)}
          placeholder="예: LPG, 락스, 세제, 락카 (쉼표로 구분)"
        />
      </label>
    </Modal>
  )
}
