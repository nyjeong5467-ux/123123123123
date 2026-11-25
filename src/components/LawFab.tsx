// 법령 검색 플로팅 버튼(11-24) — 어느 화면에서든 오른쪽 아래 버튼을 누르면 대화창처럼 올라와
// 키워드를 치면 관련 법령 조문이 뜬다(현장앱의 메모·검색 버튼과 같은 쓰임). 검색은 /law/search,
// 조문 전문은 /law/articles/{id} — 법령 검색 페이지(/law)와 같은 API 를 쓴다.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronUp, Scale, Search, X } from 'lucide-react'
import { api } from '../lib/api'
import '../styles/lawfab.css'

type Hit = { id: string; kind: 'article' | 'annex'; law: string; law_short: string; no: string; title: string; citation: string; snippet: string }
type SearchRes = { query: string; count: number; results: Hit[] }
type Turn = { q: string; hits: Hit[] | null; error?: string }   // hits=null: 검색 중

const SUGGEST = ['미끄러짐', '사다리', '보호구', '조명', '환기', 'MSDS']

export function LawFab() {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [full, setFull] = useState<Record<string, string>>({})     // 펼친 조문 전문(id → 본문)
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({})
  const bodyRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => { if (open) window.setTimeout(() => inputRef.current?.focus(), 60) }, [open])
  useEffect(() => { bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: 'smooth' }) }, [turns])

  async function ask(text: string) {
    const query = text.trim()
    if (!query) return
    setQ('')
    const idx = turns.length
    setTurns((t) => [...t, { q: query, hits: null }])
    try {
      const res = await api<SearchRes>(`/law/search?q=${encodeURIComponent(query)}&limit=8&annex=true`)
      setTurns((t) => t.map((x, i) => (i === idx ? { ...x, hits: res.results || [] } : x)))
    } catch (e) {
      setTurns((t) => t.map((x, i) => (i === idx ? { ...x, hits: [], error: e instanceof Error ? e.message : '검색 실패' } : x)))
    }
  }

  async function toggle(h: Hit) {
    const on = !openIds[h.id]
    setOpenIds((m) => ({ ...m, [h.id]: on }))
    if (on && full[h.id] === undefined) {
      try {
        const d = await api<{ text?: string }>(`/law/articles/${encodeURIComponent(h.id)}`)
        setFull((m) => ({ ...m, [h.id]: d.text || h.snippet }))
      } catch {
        setFull((m) => ({ ...m, [h.id]: h.snippet }))
      }
    }
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(q) }
  }

  return (
    <>
      {open && (
        <div className="lawfab-panel" role="dialog" aria-label="법령 검색">
          <div className="lawfab-head">
            <Scale size={17} />
            <b>법령 검색</b>
            <span className="sub">키워드를 입력하면 관련 조문을 찾아 드립니다</span>
            <button className="x" onClick={() => setOpen(false)} aria-label="닫기"><X size={16} /></button>
          </div>

          <div className="lawfab-body" ref={bodyRef}>
            {turns.length === 0 && (
              <div className="lawfab-empty">
                <div>찾고 싶은 내용을 짧게 입력하세요.</div>
                <div className="chips">
                  {SUGGEST.map((s) => <button key={s} onClick={() => { void ask(s) }}>{s}</button>)}
                </div>
              </div>
            )}
            {turns.map((t, i) => (
              <div className="lawfab-turn" key={i}>
                <div className="me">{t.q}</div>
                {t.hits === null && <div className="bot muted">검색 중…</div>}
                {t.hits !== null && t.error && <div className="bot err">{t.error}</div>}
                {t.hits !== null && !t.error && t.hits.length === 0 && (
                  <div className="bot muted">관련 조문을 찾지 못했습니다. 다른 표현으로 다시 검색해 보세요.</div>
                )}
                {t.hits !== null && t.hits.length > 0 && (
                  <div className="bot">
                    <div className="cnt">관련 조문 {t.hits.length}건</div>
                    {t.hits.map((h) => (
                      <div className="hit" key={h.id}>
                        <button className="hit-head" onClick={() => { void toggle(h) }}>
                          <span className="cite">{h.citation || `${h.law_short || h.law} ${h.no}`}</span>
                          {h.title && !(h.citation || '').includes(h.title) && <span className="ttl">{h.title}</span>}
                          {openIds[h.id] ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        </button>
                        <div className={'txt' + (openIds[h.id] ? ' open' : '')}>
                          {openIds[h.id] ? (full[h.id] ?? '불러오는 중…') : h.snippet}
                        </div>
                      </div>
                    ))}
                    <Link className="more" to={`/law?q=${encodeURIComponent(t.q)}`} onClick={() => setOpen(false)}>
                      법령 검색 화면에서 크게 보기
                    </Link>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="lawfab-input">
            <input ref={inputRef} value={q} placeholder="예: 미끄러짐, 사다리 작업, 보호구" onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} />
            <button onClick={() => { void ask(q) }} disabled={!q.trim()} aria-label="검색"><Search size={16} /></button>
          </div>
        </div>
      )}
      <button className={'lawfab-btn' + (open ? ' on' : '')} onClick={() => setOpen((v) => !v)} aria-label="법령 검색 열기" title="법령 검색">
        {open ? <X size={22} /> : <Scale size={22} />}
        {!open && <span>법령 검색</span>}
      </button>
    </>
  )
}
