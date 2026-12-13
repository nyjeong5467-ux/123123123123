// [229] 초성(ㄱㄴㄷ…)으로 고르는 학교 선택 — 긴 학교 목록을 초성 탭·검색으로 좁히고 가나다순으로 보여준다.
//       홈 캘린더 [일정 편집]의 날짜별 [+ 학교] 빠른 추가에서 쓴다.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Search } from 'lucide-react'

const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ']
const BASE: Record<string, string> = { ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ' }
export const CHO_TABS = ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅅ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ']

/** 이름 첫 글자의 초성(쌍자음은 홑자음으로). 한글이 아니면 '기타' */
export function chosungOf(name: string): string {
  const c = name.trim().charCodeAt(0)
  if (c >= 0xac00 && c <= 0xd7a3) {
    const ch = CHO[Math.floor((c - 0xac00) / 588)]
    return BASE[ch] ?? ch
  }
  return '기타'
}
const collator = new Intl.Collator('ko')

export type ChoItem = { id: string; name: string; label?: string }

export function ChosungPicker({ items, onPick, onClose, alignRight }: {
  items: ChoItem[]
  onPick: (id: string) => void
  onClose: () => void
  alignRight?: boolean // 오른쪽 끝 칸(금·토)에서는 오른쪽에 맞춰 열기
}) {
  const [cho, setCho] = useState('')
  const [q, setQ] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  // 칸(카드) 밖으로 잘리지 않게 화면 기준(fixed)으로 띄운다 — 자리 표시용 span 위치에 맞춰, 아래 공간이 없으면 위로
  const anchor = useRef<HTMLSpanElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current?.getBoundingClientRect()
      if (!a) return
      const W = 300, H = 380
      let left = alignRight ? a.right - W : a.left
      left = Math.max(8, Math.min(left, window.innerWidth - W - 8))
      const top = a.bottom + H + 8 > window.innerHeight ? Math.max(8, a.top - H - 4) : a.bottom + 4
      setPos({ left, top })
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place) }
  }, [alignRight])
  // 바깥을 누르거나 Esc 를 누르면 닫기
  useEffect(() => {
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key) }
  }, [onClose])

  const sorted = useMemo(() => [...items].sort((a, b) => collator.compare(a.name, b.name)), [items])
  const counts = useMemo(() => {
    const m: Record<string, number> = {}
    for (const it of sorted) { const k = chosungOf(it.name); m[k] = (m[k] ?? 0) + 1 }
    return m
  }, [sorted])
  const list = useMemo(() => {
    const s = q.trim()
    return sorted.filter((it) => (!cho || chosungOf(it.name) === cho) && (!s || it.name.includes(s) || (it.label ?? '').includes(s)))
  }, [sorted, cho, q])

  return (
    <>
    <span ref={anchor} className="chp-anchor" />
    {pos && createPortal(
    <div ref={ref} className="chp" style={{ left: pos.left, top: pos.top }} onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
      <div className="chp-search">
        <Search size={13} />
        <input autoFocus value={q} placeholder="학교 이름 검색" onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && list.length === 1) onPick(list[0].id) }} />
      </div>
      <div className="chp-tabs">
        <button className={!cho ? 'on' : ''} onClick={() => setCho('')}>전체</button>
        {CHO_TABS.map((c) => (
          <button key={c} className={(cho === c ? 'on' : '') + (counts[c] ? '' : ' empty')} disabled={!counts[c]} onClick={() => setCho(c)}
            title={counts[c] ? `${c} — ${counts[c]}곳` : `${c} — 없음`}>{c}</button>
        ))}
        {counts['기타'] ? <button className={cho === '기타' ? 'on' : ''} onClick={() => setCho('기타')}>기타</button> : null}
      </div>
      <div className="chp-list">
        {list.map((it) => (
          <button key={it.id} className="chp-item" onClick={() => onPick(it.id)}>{it.label ?? it.name}</button>
        ))}
        {list.length === 0 && <div className="chp-empty">해당하는 학교가 없습니다</div>}
      </div>
      <div className="chp-foot">{list.length}곳 · 가나다순</div>
    </div>,
    document.body,
    )}
    </>
  )
}
