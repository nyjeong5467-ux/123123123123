// 계정·권한 — 왼쪽 분류 + 탭. 계정을 누르면 위에 탭으로 열리고, 아이디·이름·소속·비밀번호·메뉴 권한을 그 탭 안에서 바꾼다.
// 메뉴 권한: 체크한 메뉴만 그 계정에 보이고 열린다(저장 즉시 서버 적용, 그 계정 화면에는 1분 안에 반영).
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronDown, ChevronRight, Plus, ScrollText, Trash2, UserMinus, Users, X } from 'lucide-react'
import { api } from '../lib/api'
import { AFFILIATIONS, isAffiliation } from '../lib/affiliations'
import { Modal } from '../components/Modal'
import { InfoTip } from '../components/InfoTip'
import '../styles/accounts.css'
import { registerSchools } from '../lib/schoolLabel'

type Account = {
  id: string
  login_id: string
  name: string
  role: string
  modules: string[]
  effective_modules?: string[]
}
// 직원 등록 정보 — 스키마 변경 없이 org_docs 'staff-registry'(로그인ID→정보)에 저장.
// 소속은 점검표/발행처 자동채움·교육청 계정(소속별) 선택의 기준이 된다.
type StaffInfo = { affiliation?: string; department?: string; phone?: string }
// 계정 탭에서 고치는 값(저장 전)
type Draft = { login_id: string; name: string; aff: string; dept: string; phone: string; mods: string[] }

const ROLES: { value: string; label: string }[] = [
  { value: 'hq_admin', label: '본사 관리자' },
  { value: 'executive', label: '경영진' },
  { value: 'field_inspector', label: '현장 점검자' },
  { value: 'school_confirmer', label: '학교 확인자' },
]
const ROLE_LABEL = Object.fromEntries(ROLES.map((r) => [r.value, r.label]))
const ROLE_PILL: Record<string, string> = {
  hq_admin: 'warn', executive: 'warn', field_inspector: 'ok', school_confirmer: 'na',
}
const HQ_ROLES = ['hq_admin', 'executive']
// 정렬용: 역할 그룹 우선순위(등록정보 없는 계정끼리는 역할 순으로 묶는다)
const ROLE_ORDER: Record<string, number> = {
  hq_admin: 0, executive: 1, field_inspector: 2, school_confirmer: 3,
}

// 부여 가능한 체크박스(서버 app/api/permissions.py 의 체크박스 목록과 같아야 한다).
// '관리' 묶음이 하나라도 있으면 역할 표시가 '본사 관리자', 없으면 '현장 점검자'가 된다(표시용 — 판정은 체크한 항목이 한다).
const MODULES: { key: string; label: string; group: string }[] = [
  { key: 'inspection', label: '안전점검', group: '업무' },
  { key: 'risk', label: '위험성평가', group: '업무' },
  { key: 'musculo', label: '근골격계', group: '업무' },
  { key: 'education', label: '교육 진도표', group: '업무' },
  { key: 'compliance', label: '이행점검', group: '업무' },
  { key: 'resources', label: '자료실', group: '업무' },
  { key: 'accidents', label: '산업재해', group: '업무' },
  { key: 'insp_delete', label: '안전점검 삭제', group: '특별 업무' },
  { key: 'billing', label: '세금계산서', group: '특별 업무' },
  { key: 'school_create', label: '학교 등록', group: '특별 업무' },
  { key: 'adm_staff', label: '종사자 명단 관리', group: '특별 업무' },
  { key: 'sessions', label: '세션코드', group: '특별 업무' },
  { key: 'ledger', label: '경영 현황', group: '관리' },
  { key: 'billing_settings', label: '세금계산서 설정', group: '관리' },
  { key: 'adm_schools', label: '학교 관리', group: '관리' },
  { key: 'adm_edu', label: '교육 관리', group: '관리' },
  { key: 'adm_risk', label: '위험성평가 관리', group: '관리' },
  { key: 'adm_accidents', label: '산업재해 관리', group: '관리' },
  { key: 'adm_resources', label: '자료실 관리', group: '관리' },
  { key: 'adm_content', label: '홈페이지 콘텐츠', group: '관리' },
  { key: 'adm_history', label: '직원 이력', group: '관리' },
  { key: 'ops', label: '근무 종합관리표', group: '관리' },
  { key: 'adm_activity', label: '활동 현황', group: '관리' },
  { key: 'adm_app', label: '현장 앱 관리', group: '관리' },
  { key: 'adm_eduoffice', label: '교육청 전송', group: '관리' },
  { key: 'adm_system', label: '시스템', group: '관리' },
  { key: 'adm_accounts', label: '계정·권한', group: '관리' },
  { key: 'adm_popup', label: '팝업 공지', group: '관리' },
  { key: 'scope_all', label: '전 소속 데이터 열람', group: '별도' },
  { key: 'inspector', label: '조사원', group: '별도' },
]
const MODULE_GROUPS: { name: string; hint: string }[] = [
  { name: '업무', hint: '' },
  { name: '특별 업무', hint: '맡은 사람에게만 따로 켭니다' },
  { name: '관리', hint: '하나라도 켜면 본사 관리자로 표시됩니다' },
  { name: '별도', hint: '전 소속 열람 · 근무표 명단에 올릴지' },
]
// 새 현장 점검자 계정의 기본값 — 업무 전체 + 기존 점검자와 같은 특별 업무(세금계산서 제외) + 조사원
const INSPECTOR_DEFAULT = ['insp_delete', 'school_create', 'adm_staff', 'sessions', 'inspector']
const MODULE_LABEL = Object.fromEntries(MODULES.map((m) => [m.key, m.label]))
const WORK_KEYS = MODULES.filter((m) => m.group === '업무').map((m) => m.key)
const ADMIN_KEYS = MODULES.filter((m) => m.group === '관리').map((m) => m.key)
const keysOf = (group: string) => MODULES.filter((m) => m.group === group).map((m) => m.key)
/** 체크박스 → 역할 표시(자동). 서버 role_for_modules 와 같은 규칙. */
const roleForModules = (mods: string[]) => (mods.some((k) => ADMIN_KEYS.includes(k)) ? 'hq_admin' : 'field_inspector')
/** 지금 실제로 켜져 있는 체크박스 — 서버가 계산해 준 값을 쓰고, 없으면(옛 서버) 종전 규칙. */
const effectiveModules = (a: { role: string; modules: string[]; effective_modules?: string[] }) =>
  Array.isArray(a.effective_modules) ? a.effective_modules.filter((k) => MODULE_LABEL[k])
    : a.modules.length ? a.modules.filter((k) => MODULE_LABEL[k]) : [...WORK_KEYS, ...(HQ_ROLES.includes(a.role) ? ADMIN_KEYS : [])]
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((k) => b.includes(k))
const sameDraft = (a: Draft, b: Draft) =>
  a.login_id === b.login_id && a.name === b.name && a.aff === b.aff && a.dept === b.dept && a.phone === b.phone && sameSet(a.mods, b.mods)
// 점검을 제출하지 않는 시스템 계정 — 소속 태그가 없어도 경고하지 않는다.
const SYSTEM_LOGINS = ['admin', 'bot']
const roleGroup = (role: string) => (HQ_ROLES.includes(role) ? 'hq' : role === 'field_inspector' ? 'insp' : 'etc')

// embedded: 경영 콘솔(계정·권한 탭) 임베드용 — 페이지 헤더만 숨기고 본문은 동일.
export function Accounts({ embedded = false }: { embedded?: boolean } = {}) {
  const nav = useNavigate()
  const [accounts, setAccounts] = useState<Account[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [staffReg, setStaffReg] = useState<Record<string, StaffInfo>>({}) // 직원 등록 정보(로그인ID→소속·부서·연락처)
  const [myLogin, setMyLogin] = useState('') // 내 계정 — 내 권한을 줄일 때 경고용

  // 왼쪽 분류 · 검색 · 열린 탭
  const [cat, setCat] = useState('all')            // all | role:hq | role:insp | role:etc | aff:<소속> | aff:
  const [q, setQ] = useState('')
  const [opened, setOpened] = useState<string[]>([]) // 탭으로 열린 계정 id
  const [active, setActive] = useState('list')       // 'list' 또는 계정 id
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [saveErr, setSaveErr] = useState<Record<string, string>>({})

  // 비밀번호 재설정(계정 탭 안, 기본은 접힘)
  const [pwOpen, setPwOpen] = useState<Record<string, boolean>>({})
  const [pw1, setPw1] = useState('')
  const [pw2, setPw2] = useState('')
  const [pwErr, setPwErr] = useState('')

  // 신규 계정 모달
  const [createOpen, setCreateOpen] = useState(false)
  const [nLogin, setNLogin] = useState('')
  const [nName, setNName] = useState('')
  const [nPw, setNPw] = useState('')
  const [nRole, setNRole] = useState('field_inspector')
  const [nAff, setNAff] = useState('')
  const [nDept, setNDept] = useState('')
  const [nPhone, setNPhone] = useState('')
  const [nErr, setNErr] = useState('')

  // 계정 삭제 확인 모달
  const [delTarget, setDelTarget] = useState<Account | null>(null)
  const [delErr, setDelErr] = useState('')

  // 퇴사 처리(담당 이전 + 계정 삭제) 모달
  const [offOpen, setOffOpen] = useState(false)
  const [offFrom, setOffFrom] = useState('')      // 퇴사자 계정 id
  const [offTo, setOffTo] = useState('')          // 인수자 계정 id
  const [offDelete, setOffDelete] = useState(true)
  const [offCounts, setOffCounts] = useState<Record<string, number>>({}) // 담당자명 → 학교수
  const [offErr, setOffErr] = useState('')

  useEffect(() => {
    let alive = true
    setLoading(true)
    api<Account[]>('/users')
      .then((d) => { if (alive) { setAccounts(Array.isArray(d) ? d : []); setError(''); setLoading(false) } })
      .catch((e) => { if (alive) { setError(e instanceof Error ? e.message : '오류'); setLoading(false) } })
    api<{ doc: Record<string, StaffInfo> | null }>('/ops/docs/staff-registry')
      .then((d) => { if (alive) setStaffReg(d.doc || {}) }).catch(() => {})
    api<{ login_id?: string }>('/auth/me')
      .then((d) => { if (alive) setMyLogin(d.login_id || '') }).catch(() => {})
    return () => { alive = false }
  }, [reload])

  // 삭제된 계정의 탭은 닫는다
  useEffect(() => {
    if (loading) return
    const ids = new Set(accounts.map((a) => a.id))
    setOpened((prev) => (prev.every((id) => ids.has(id)) ? prev : prev.filter((id) => ids.has(id))))
    setActive((cur) => (cur === 'list' || ids.has(cur) ? cur : 'list'))
  }, [accounts, loading])

  // 탭을 옮기면 비밀번호 입력은 비운다
  useEffect(() => { setPw1(''); setPw2(''); setPwErr('') }, [active])

  const affOf = (a: Account) => {
    const v = staffReg[a.login_id]?.affiliation
    return isAffiliation(v) ? (v as string) : ''
  }

  // 소속 태그 미지정 계정 — 태그가 없거나 목록 밖 값(구 자유입력 오타 등)이면 봇이 교육청 계정을 고르지 못한다.
  const untagged = useMemo(
    () => accounts.filter((a) => !isAffiliation(staffReg[a.login_id]?.affiliation)),
    [accounts, staffReg],
  )
  // 경고 대상 — 시스템 계정(관리자·봇)은 점검을 제출하지 않으므로 뺀다.
  const untaggedWarn = useMemo(() => untagged.filter((a) => !SYSTEM_LOGINS.includes(a.login_id)), [untagged])

  // 보기 좋은 결정적 정렬: 소속 등록된 실제 직원 먼저(소속→직급/부서→이름), 미등록 계정(admin·bot 등)은 뒤로(역할→ID).
  const sortedAccounts = useMemo(() => {
    const col = new Intl.Collator('ko')
    const regOf = (a: Account) => staffReg[a.login_id] || {}
    const hasReg = (a: Account) => {
      const si = regOf(a)
      return !!(si.affiliation || si.department || si.phone)
    }
    return [...accounts].sort((a, b) => {
      const ra = hasReg(a), rb = hasReg(b)
      if (ra !== rb) return ra ? -1 : 1
      if (!ra) {
        const oa = ROLE_ORDER[a.role] ?? 9, ob = ROLE_ORDER[b.role] ?? 9
        if (oa !== ob) return oa - ob
        return col.compare(a.login_id, b.login_id)
      }
      const sa = regOf(a), sb = regOf(b)
      return col.compare(sa.affiliation || '', sb.affiliation || '')
        || col.compare(sa.department || '', sb.department || '')
        || col.compare(a.name || '', b.name || '')
        || col.compare(a.login_id, b.login_id)
    })
  }, [accounts, staffReg])

  const inCat = (a: Account) => {
    if (cat === 'all') return true
    if (cat.startsWith('role:')) return roleGroup(a.role) === cat.slice(5)
    return affOf(a) === cat.slice(4)
  }
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return sortedAccounts.filter((a) => {
      if (!inCat(a)) return false
      if (!needle) return true
      const si = staffReg[a.login_id] || {}
      return [a.login_id, a.name, si.affiliation, si.department, si.phone].join(' ').toLowerCase().includes(needle)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortedAccounts, staffReg, cat, q])

  // ── 계정 탭의 값(저장 전) ──
  const baseOf = (a: Account): Draft => {
    const si = staffReg[a.login_id] || {}
    return {
      login_id: a.login_id, name: a.name || '', aff: si.affiliation || '', dept: si.department || '', phone: si.phone || '',
      mods: effectiveModules(a),
    }
  }
  const draftOf = (a: Account): Draft => drafts[a.id] || baseOf(a)
  const isDirty = (a: Account) => !!drafts[a.id] && !sameDraft(drafts[a.id], baseOf(a))
  function patchDraft(a: Account, patch: Partial<Draft>) {
    const next = { ...draftOf(a), ...patch }
    setSaveErr((p) => ({ ...p, [a.id]: '' }))
    setDrafts((prev) => {
      const out = { ...prev }
      if (sameDraft(next, baseOf(a))) delete out[a.id]
      else out[a.id] = next
      return out
    })
  }
  function openTab(id: string) {
    setOpened((prev) => (prev.includes(id) ? prev : [...prev, id]))
    setActive(id)
  }
  function closeTab(id: string) {
    setOpened((prev) => prev.filter((x) => x !== id))
    setDrafts((prev) => { const out = { ...prev }; delete out[id]; return out })
    setActive((cur) => (cur === id ? 'list' : cur))
  }

  // 저장 — 바뀐 것만 보낸다. 계정(아이디·이름·메뉴 권한)은 /users, 소속·직급·연락처는 직원 등록 정보.
  async function saveAccount(a: Account) {
    const base = baseOf(a)
    const d = draftOf(a)
    const login = d.login_id.trim()
    const fail = (t: string) => setSaveErr((p) => ({ ...p, [a.id]: t }))
    if (!login) { fail('아이디를 입력하세요.'); return }
    if (d.mods.length === 0) { fail('메뉴를 하나 이상 선택해야 저장할 수 있습니다.'); return }
    const regChanged = d.aff !== base.aff || d.dept.trim() !== base.dept || d.phone.trim() !== base.phone
    if (regChanged && !isAffiliation(d.aff)) { fail('소속 태그를 선택하세요.'); return }
    const body: Record<string, unknown> = {}
    if (login !== base.login_id) body.login_id = login
    if (d.name.trim() !== base.name) body.name = d.name.trim()
    const modsChanged = !sameSet(d.mods, base.mods)
    if (modsChanged) body.modules = d.mods
    setBusy('save')
    try {
      if (Object.keys(body).length) await api(`/users/${a.id}`, { method: 'PUT', body: JSON.stringify(body) })
      if (regChanged || login !== base.login_id) {
        // 기존 문서에 이 계정 것만 바꿔 넣는다(아이디가 바뀌면 옛 키는 지운다).
        const next: Record<string, StaffInfo> = { ...staffReg }
        const prevInfo = next[a.login_id]
        if (login !== a.login_id) delete next[a.login_id]
        if (regChanged) next[login] = { affiliation: d.aff.trim(), department: d.dept.trim(), phone: d.phone.trim() }
        else if (prevInfo) next[login] = prevInfo
        await api('/ops/docs/staff-registry', { method: 'PUT', body: JSON.stringify({ doc: next }) })
        setStaffReg(next)
      }
      setDrafts((prev) => { const out = { ...prev }; delete out[a.id]; return out })
      setReload((n) => n + 1)
      setMsg({
        ok: true,
        text: `${d.name.trim() || login} 저장했습니다.` + (modsChanged
          ? ` 역할: ${ROLE_LABEL[roleForModules(d.mods)]} (자동) · 그 계정 화면에는 1분 안에 반영됩니다.` : ''),
      })
    } catch (e) {
      fail(e instanceof Error ? e.message : '저장 실패')
      setReload((n) => n + 1) // 일부만 저장됐을 수 있으니 서버 값을 다시 읽는다
    } finally {
      setBusy('')
    }
  }

  async function resetPw(a: Account) {
    setPwErr('')
    if (!pw1) { setPwErr('새 비밀번호를 입력하세요.'); return }
    if (pw1 !== pw2) { setPwErr('두 칸이 다릅니다.'); return }
    setBusy('pw')
    try {
      await api(`/users/${a.id}/reset-password`, { method: 'POST', body: JSON.stringify({ new_password: pw1 }) })
      setPw1(''); setPw2('')
      setPwOpen((p) => ({ ...p, [a.id]: false }))
      setMsg({ ok: true, text: `${a.name || a.login_id} 계정의 비밀번호를 바꿨습니다.` })
    } catch (e) {
      setPwErr(e instanceof Error ? e.message : '재설정 실패')
    } finally {
      setBusy('')
    }
  }

  async function createAccount() {
    setNErr('')
    if (!nLogin.trim()) { setNErr('로그인 ID를 입력하세요.'); return }
    if (!nPw) { setNErr('초기 비밀번호를 입력하세요.'); return }
    if (!isAffiliation(nAff)) { setNErr('소속 태그를 선택하세요.'); return }
    setBusy('create')
    try {
      const made = await api<{ id?: string } | null>('/users', {
        method: 'POST',
        // 역할은 보내는 체크박스에서 서버가 자동으로 정한다(관리 메뉴 포함 → 본사 관리자).
        body: JSON.stringify({
          login_id: nLogin.trim(), password: nPw, name: nName.trim(),
          modules: nRole === 'hq_admin' ? MODULES.filter((m) => m.key !== 'inspector').map((m) => m.key) : [...WORK_KEYS, ...INSPECTOR_DEFAULT],
          role: nRole === 'hq_admin' ? 'hq_admin' : 'field_inspector',
        }),
      })
      // 직원 등록 정보(소속 태그·부서·연락처) 저장 — 소속 태그는 필수
      const next = { ...staffReg, [nLogin.trim()]: { affiliation: nAff.trim(), department: nDept.trim(), phone: nPhone.trim() } }
      setStaffReg(next)
      try { await api('/ops/docs/staff-registry', { method: 'PUT', body: JSON.stringify({ doc: next }) }) } catch { /* 계정은 만들어짐 — 소속은 계정 탭에서 다시 저장 */ }
      setCreateOpen(false)
      setNLogin(''); setNName(''); setNPw(''); setNRole('field_inspector'); setNAff(''); setNDept(''); setNPhone('')
      setReload((n) => n + 1)
      if (made && typeof made.id === 'string') openTab(made.id) // 만든 계정을 바로 열어 권한을 손볼 수 있게
      setMsg({ ok: true, text: '계정을 만들었습니다. 메뉴 권한은 그 계정 탭에서 바꿀 수 있습니다.' })
    } catch (e) {
      setNErr(e instanceof Error ? e.message : '생성 실패')
    } finally {
      setBusy('')
    }
  }

  async function deleteAccount() {
    if (!delTarget) return
    setDelErr('')
    setBusy('del')
    try {
      await api(`/users/${delTarget.id}`, { method: 'DELETE' })
      const removed = delTarget.login_id
      closeTab(delTarget.id)
      setDelTarget(null)
      setReload((n) => n + 1)
      setMsg({ ok: true, text: `${removed} 계정을 삭제했습니다.` })
    } catch (e) {
      setDelErr(e instanceof Error ? e.message : '삭제 실패')
    } finally {
      setBusy('')
    }
  }

  async function openOffboard() {
    setOffErr(''); setOffFrom(''); setOffTo(''); setOffDelete(true); setOffCounts({})
    setOffOpen(true)
    try {
      const schools = await api<Array<{ manager?: string }>>('/schools').then(registerSchools)
      const counts: Record<string, number> = {}
      for (const s of schools) {
        const m = (s.manager || '').trim()
        if (m) counts[m] = (counts[m] || 0) + 1
      }
      setOffCounts(counts)
    } catch { /* 담당 학교 수는 참고용 — 조회 실패해도 이전은 진행 가능 */ }
  }

  async function doOffboard() {
    setOffErr('')
    const from = accounts.find((a) => a.id === offFrom)
    const to = accounts.find((a) => a.id === offTo)
    if (!from) { setOffErr('퇴사할 점검자를 선택하세요.'); return }
    if (!to) { setOffErr('인수받을 점검자를 선택하세요.'); return }
    if (from.id === to.id) { setOffErr('퇴사자와 인수자는 서로 달라야 합니다.'); return }
    if (!from.name.trim()) {
      setOffErr('퇴사자 계정에 이름이 없어 담당 학교를 특정할 수 없습니다. 먼저 그 계정 탭에서 이름을 지정하세요.')
      return
    }
    setBusy('off')
    try {
      const res = await api<{ transferred: number }>('/schools/transfer-manager', {
        method: 'POST',
        body: JSON.stringify({ from_name: from.name.trim(), to_name: to.name.trim() }),
      })
      if (offDelete) { await api(`/users/${from.id}`, { method: 'DELETE' }); closeTab(from.id) }
      setOffOpen(false)
      setReload((n) => n + 1)
      setMsg({
        ok: true,
        text: `${from.name} → ${to.name} 담당 학교 ${res.transferred}개 이전${offDelete ? ' + 계정 삭제' : ''} 완료.`,
      })
    } catch (e) {
      setOffErr(e instanceof Error ? e.message : '퇴사 처리 실패')
    } finally {
      setBusy('')
    }
  }

  // ── 왼쪽 분류 ──
  const catBtn = (key: string, label: string, n: number, warn = false) => (
    <button key={key} type="button" className={'acc-cat' + (cat === key && active === 'list' ? ' on' : '') + (warn ? ' warn' : '')}
      onClick={() => { setCat(key); setActive('list') }}>
      {label}<span className="n">{n}</span>
    </button>
  )
  const countRole = (g: string) => accounts.filter((a) => roleGroup(a.role) === g).length
  const affCounts = AFFILIATIONS.map((name) => ({ name, n: accounts.filter((a) => affOf(a) === name).length })).filter((x) => x.n > 0)

  const rolePill = (role: string) => (
    <span className={'pillx ' + (ROLE_PILL[role] || 'na')} title="메뉴 권한에 따라 자동으로 정해집니다">{ROLE_LABEL[role] || role}</span>
  )
  const affSelect = (value: string, onChange: (v: string) => void) => (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">소속 태그 선택</option>
      {AFFILIATIONS.map((a) => <option key={a} value={a}>{a}</option>)}
      {/* 목록 밖의 기존 값(구 자유입력)은 보여 주되 저장은 막는다 — 올바른 태그로 다시 고르게 */}
      {value && !isAffiliation(value) && <option value={value}>{value} (목록에 없음)</option>}
    </select>
  )

  const activeAcc = active === 'list' ? null : accounts.find((a) => a.id === active) || null

  // ── 계정 목록 탭 ──
  function renderList() {
    return (
      <>
        <div className="acc-bar">
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름 · 아이디 · 소속 검색" />
          <button className="btn btn-ghost" onClick={() => void openOffboard()}><UserMinus size={15} /> 퇴사 처리</button>
          <button className="btn btn-primary" onClick={() => { setNErr(''); setCreateOpen(true) }}><Plus size={15} /> 계정 만들기</button>
        </div>
        <div className="twrap">
          <table className="acc-table">
            <thead>
              <tr><th>아이디</th><th>이름</th><th>소속 · 직급/부서</th><th>역할</th><th>메뉴 권한</th><th /></tr>
            </thead>
            <tbody>
              {loading && accounts.length === 0 && <tr><td colSpan={6}><div className="tstate">불러오는 중…</div></td></tr>}
              {!loading && error && <tr><td colSpan={6}><div className="tstate">오류: {error}</div></td></tr>}
              {!error && rows.map((a) => {
                const si = staffReg[a.login_id] || {}
                const eff = effectiveModules(a)
                const w = eff.filter((k) => WORK_KEYS.includes(k)).length
                const ad = eff.filter((k) => ADMIN_KEYS.includes(k)).length
                return (
                  <tr key={a.id} className="acc-row" onClick={() => openTab(a.id)}>
                    <td><b>{a.login_id}</b></td>
                    <td>{a.name || '—'}</td>
                    <td>
                      {isAffiliation(si.affiliation)
                        ? si.affiliation
                        : SYSTEM_LOGINS.includes(a.login_id) && !si.affiliation ? <span className="acc-mute">—</span>
                        : <span className="pillx late" title="소속 태그가 없거나 목록에 없는 값입니다 — 계정을 열어 지정하세요">
                            {si.affiliation ? `${si.affiliation} (태그 아님)` : '태그 없음'}</span>}
                      {si.department && <span className="acc-mute"> · {si.department}</span>}
                    </td>
                    <td>{rolePill(a.role)}</td>
                    <td className="acc-mute" title={eff.map((k) => MODULE_LABEL[k]).join(', ')}>
                      업무 {w}/{WORK_KEYS.length} · 관리 {ad}/{ADMIN_KEYS.length}
                    </td>
                    <td className="go">{isDirty(a) ? '수정 중 ›' : '열기 ›'}</td>
                  </tr>
                )
              })}
              {!loading && !error && rows.length === 0 && (
                <tr><td colSpan={6}><div className="tstate">계정이 없습니다.</div></td></tr>
              )}
            </tbody>
          </table>
        </div>
        {!error && <div className="acc-mute" style={{ padding: '10px 12px' }}>{rows.length}개 표시</div>}
      </>
    )
  }

  // ── 계정 탭 ──
  function renderDetail(a: Account) {
    const base = baseOf(a)
    const d = draftOf(a)
    const dirty = isDirty(a)
    const newRole = roleForModules(d.mods)
    const roleChanged = !sameSet(d.mods, base.mods) && newRole !== a.role
    const added = d.mods.filter((k) => !base.mods.includes(k))
    const removed = base.mods.filter((k) => !d.mods.includes(k))
    const self = a.login_id === myLogin
    const losesAccounts = base.mods.includes('adm_accounts') && !d.mods.includes('adm_accounts')
    const si = staffReg[a.login_id] || {}
    const open = !!pwOpen[a.id]
    const toggle = (k: string, on: boolean) => patchDraft(a, { mods: on ? [...d.mods, k] : d.mods.filter((x) => x !== k) })
    return (
      <>
        <div className="acc-head">
          <div className="acc-avatar">{(a.name || a.login_id).slice(0, 1)}</div>
          <div>
            <div className="nm">{a.name || a.login_id} <span className="acc-mute">{a.login_id}</span></div>
            <div className="acc-mute">
              {isAffiliation(si.affiliation) ? si.affiliation : '소속 태그 없음'}{si.department ? ` · ${si.department}` : ''} · {rolePill(a.role)}
            </div>
          </div>
          <div className="acts">
            <button className="btn btn-ghost" onClick={() => nav(`/ledger?tab=history&author=${encodeURIComponent(a.login_id)}`)}>
              <ScrollText size={14} /> 작성 이력
            </button>
            <button className="btn btn-ghost" style={{ color: 'var(--red-ink)' }} onClick={() => { setDelErr(''); setDelTarget(a) }}>
              <Trash2 size={14} /> 계정 삭제
            </button>
          </div>
        </div>

        <div className="acc-cols">
          <div>
            <div className="acc-box">
              <h4>기본 정보</h4>
              <label className="field"><span>아이디</span>
                <input className="input" value={d.login_id} onChange={(e) => patchDraft(a, { login_id: e.target.value })} /></label>
              <label className="field"><span>이름</span>
                <input className="input" value={d.name} onChange={(e) => patchDraft(a, { name: e.target.value })} /></label>
              <label className="field"><span>소속 태그</span>{affSelect(d.aff, (v) => patchDraft(a, { aff: v }))}</label>
              <label className="field"><span>직급/부서</span>
                <input className="input" value={d.dept} onChange={(e) => patchDraft(a, { dept: e.target.value })} placeholder="예: 팀장 · 안전점검팀" /></label>
              <label className="field"><span>연락처</span>
                <input className="input" value={d.phone} onChange={(e) => patchDraft(a, { phone: e.target.value })} placeholder="예: 010-0000-0000" /></label>
              {d.login_id.trim() !== base.login_id && (
                <div className="acc-mute" style={{ marginTop: 8 }}>아이디를 바꾸면 이 계정은 새 아이디로 로그인해야 합니다.</div>
              )}
            </div>

            <div className="acc-box" style={{ marginTop: 14 }}>
              <button type="button" className="acc-fold" onClick={() => setPwOpen((p) => ({ ...p, [a.id]: !open }))}>
                {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />} 비밀번호 재설정
              </button>
              {open && (
                <div style={{ marginTop: 12 }}>
                  <label className="field"><span>새 비밀번호</span>
                    <input className="input" type="password" value={pw1} autoComplete="new-password"
                      onChange={(e) => { setPw1(e.target.value); setPwErr('') }} /></label>
                  <label className="field"><span>새 비밀번호 확인</span>
                    <input className="input" type="password" value={pw2} autoComplete="new-password"
                      onChange={(e) => { setPw2(e.target.value); setPwErr('') }} /></label>
                  <div className="row" style={{ gap: 8, alignItems: 'center', marginTop: 10 }}>
                    <button className="btn btn-primary" disabled={busy === 'pw' || !pw1 || pw1 !== pw2} onClick={() => void resetPw(a)}>
                      {busy === 'pw' ? '변경 중…' : '비밀번호 변경'}
                    </button>
                    <span className="acc-mute" style={pwErr ? { color: 'var(--red-ink)' } : undefined}>
                      {pwErr || (pw1 && pw2 && pw1 !== pw2 ? '두 칸이 다릅니다' : pw1 && pw1 === pw2 ? '변경할 수 있습니다' : '')}
                    </span>
                  </div>
                  <div className="acc-mute" style={{ marginTop: 8 }}>현재 비밀번호 확인 없이 바로 바뀝니다.</div>
                </div>
              )}
            </div>
          </div>

          <div className="acc-box">
            <h4>메뉴 권한 <span className="acc-mute">— 체크한 메뉴만 보이고 열립니다</span></h4>
            {MODULE_GROUPS.map((g) => {
              const keys = keysOf(g.name)
              return (
                <div key={g.name}>
                  <div className="acc-grp">
                    {g.name} <span className="acc-mute">{d.mods.filter((k) => keys.includes(k)).length}/{keys.length}</span>
                    <button type="button" onClick={() => patchDraft(a, { mods: [...new Set([...d.mods, ...keys])] })}>전체 선택</button>
                    <button type="button" onClick={() => patchDraft(a, { mods: d.mods.filter((k) => !keys.includes(k)) })}>해제</button>
                    {g.hint && <span className="acc-mute hint">{g.hint}</span>}
                  </div>
                  <div className="acc-chk">
                    {MODULES.filter((m) => m.group === g.name).map((m) => {
                      const on = d.mods.includes(m.key)
                      return (
                        <label key={m.key} className={on ? 'on' : ''}>
                          <input type="checkbox" checked={on} onChange={(e) => toggle(m.key, e.target.checked)} />{m.label}
                        </label>
                      )
                    })}
                  </div>
                </div>
              )
            })}
            {/* 저장 전 미리보기 — 이렇게 저장하면 역할과 메뉴가 어떻게 되는지 */}
            <div className="acc-preview">
              {d.mods.length === 0 ? (
                <div className="bad">메뉴를 하나 이상 선택해야 저장할 수 있습니다.</div>
              ) : (
                <>
                  <div>
                    역할 {rolePill(a.role)}
                    {roleChanged && <> → {rolePill(newRole)} <b style={{ color: 'var(--amber-ink)' }}>(바뀜)</b></>}
                  </div>
                  {(added.length > 0 || removed.length > 0) && (
                    <>
                      <div>새로 열리는 것: {added.length ? added.map((k) => MODULE_LABEL[k]).join(', ') : <span className="acc-mute">없음</span>}</div>
                      <div>닫히는 것: {removed.length ? <span className="bad">{removed.map((k) => MODULE_LABEL[k]).join(', ')}</span> : <span className="acc-mute">없음</span>}</div>
                    </>
                  )}
                  {losesAccounts && (
                    <div className="warnline">
                      {self ? '주의: 내 계정에서 계정·권한 메뉴가 빠집니다. 저장하면 이 화면을 다시 열 수 없습니다.' : '주의: 이 계정은 계정·권한 메뉴를 쓸 수 없게 됩니다.'}
                      {' '}계정·권한을 가진 계정이 하나도 안 남으면 서버가 저장을 거부합니다.
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        <div className="acc-save">
          {saveErr[a.id]
            ? <span className="err">{saveErr[a.id]}</span>
            : dirty && <span className="acc-mute" style={{ marginRight: 'auto' }}>저장하지 않은 변경이 있습니다</span>}
          <button className="btn btn-ghost" disabled={!dirty || busy === 'save'}
            onClick={() => { setDrafts((prev) => { const out = { ...prev }; delete out[a.id]; return out }); setSaveErr((p) => ({ ...p, [a.id]: '' })) }}>
            되돌리기
          </button>
          <button className="btn btn-primary" disabled={!dirty || busy === 'save' || d.mods.length === 0} onClick={() => void saveAccount(a)}>
            {busy === 'save' ? '저장 중…' : '저장'}
          </button>
        </div>
      </>
    )
  }

  return (
    <div className={embedded ? '' : 'page rv'}>
      {!embedded && <div className="breadcrumb"><Link to="/">홈</Link> / <b>계정·권한</b></div>}
      <div className="bar">
        {!embedded && <h2><Users size={20} /> 계정·권한
          <InfoTip>
            왼쪽에서 분류(역할·소속)를 고르고, 계정을 누르면 위에 탭으로 열립니다. 아이디·이름·소속·비밀번호·메뉴 권한을 모두 그 탭 안에서 바꿉니다.
            <br />
            <b>메뉴 권한</b>에서 체크한 것만 그 계정에 보이고 열립니다. 역할은 따로 고르지 않고, 관리 묶음이 하나라도 있으면 본사 관리자, 없으면 현장 점검자로 표시됩니다.
            <br />
            <b>소속 태그</b>는 봇이 교육청 계정을 고르는 기준입니다. 직급은 별도 항목 없이 <b>직급/부서</b> 칸에 저장됩니다.
          </InfoTip></h2>}
        <div className="sp" />
        {msg && <span className={'pillx ' + (msg.ok ? 'ok' : 'late')} style={{ whiteSpace: 'normal' }}>{msg.text}</span>}
      </div>

      {/* 소속 태그 미지정 경고 — 봇은 제출자 계정의 태그로 교육청 로그인 계정을 고른다 */}
      {!loading && untaggedWarn.length > 0 && (
        <div className="pillx late" style={{ display: 'block', padding: '10px 14px', marginBottom: 16, lineHeight: 1.7, whiteSpace: 'normal' }}>
          <b>소속 태그가 없는 계정 {untaggedWarn.length}개</b> — 이 계정으로 제출한 점검은 교육청 업로드 시 기본(첫 번째) 계정으로 전송되어 실패할 수 있습니다.
          {' '}계정을 열어 소속 태그를 지정하세요: {untaggedWarn.map((a) => a.name || a.login_id).join(', ')}
        </div>
      )}

      <div className="acc-shell">
        <aside className="acc-side">
          <h3>계정</h3>
          {catBtn('all', '전체 계정', accounts.length)}
          <h3>역할</h3>
          {catBtn('role:hq', '본사 관리자', countRole('hq'))}
          {catBtn('role:insp', '현장 점검자', countRole('insp'))}
          {countRole('etc') > 0 && catBtn('role:etc', '그 밖의 역할', countRole('etc'))}
          <h3>소속</h3>
          {affCounts.map((x) => catBtn('aff:' + x.name, x.name, x.n))}
          {untagged.length > 0 && catBtn('aff:', '태그 없음', untagged.length, untaggedWarn.length > 0)}
        </aside>
        <section className="acc-main">
          <div className="acc-tabs">
            <button type="button" className={'acc-tab list' + (active === 'list' ? ' on' : '')} onClick={() => setActive('list')}>계정 목록</button>
            {opened.map((id) => {
              const a = accounts.find((x) => x.id === id)
              if (!a) return null
              return (
                <button key={id} type="button" className={'acc-tab' + (active === id ? ' on' : '')} onClick={() => setActive(id)}>
                  {a.name || a.login_id}{isDirty(a) && <span className="dot" title="저장하지 않은 변경">•</span>}
                  <span className="x" role="button" aria-label="탭 닫기" title="닫기"
                    onClick={(e) => { e.stopPropagation(); closeTab(id) }}><X size={13} /></span>
                </button>
              )
            })}
          </div>
          <div className="acc-body">
            {activeAcc ? renderDetail(activeAcc) : renderList()}
          </div>
        </section>
      </div>

      {/* 신규 계정 */}
      {createOpen && (
        <Modal
          title={<>계정 만들기 <InfoTip>소속은 점검표·세금계산서 발행처 자동채움과 교육청 계정(소속별) 선택의 기준이 됩니다. 만든 뒤 그 계정 탭이 열리면 메뉴 권한을 하나씩 손볼 수 있습니다.</InfoTip></>}
          onClose={() => { if (busy !== 'create') setCreateOpen(false) }}
          footer={
            <>
              <button className="btn btn-ghost" disabled={busy === 'create'} onClick={() => setCreateOpen(false)}>취소</button>
              <button className="btn btn-primary" disabled={busy === 'create'} onClick={() => void createAccount()}>
                {busy === 'create' ? '만드는 중…' : '만들기'}
              </button>
            </>
          }
        >
          {nErr && <div className="login-err">{nErr}</div>}
          <div className="formrow">
            <label className="field"><span>로그인 ID *</span>
              <input className="input" value={nLogin} onChange={(e) => setNLogin(e.target.value)} placeholder="예: insp-kim" /></label>
            <label className="field"><span>이름</span>
              <input className="input" value={nName} onChange={(e) => setNName(e.target.value)} placeholder="예: 김조사" /></label>
          </div>
          <div className="formrow" style={{ marginTop: 10 }}>
            <label className="field"><span>초기 비밀번호 *</span>
              <input className="input" type="password" value={nPw} autoComplete="new-password"
                onChange={(e) => setNPw(e.target.value)} /></label>
            <label className="field"><span>권한(메뉴)</span>
              <select className="select" value={nRole === 'hq_admin' ? 'hq_admin' : 'field_inspector'} onChange={(e) => setNRole(e.target.value)}>
                <option value="field_inspector">업무 메뉴만 (현장 점검자)</option>
                <option value="hq_admin">업무 + 관리 메뉴 전체 (본사 관리자)</option>
              </select></label>
          </div>
          <div className="formrow" style={{ marginTop: 10 }}>
            <label className="field"><span>소속 태그 (필수)</span>{affSelect(nAff, setNAff)}</label>
            <label className="field"><span>직급/부서</span>
              <input className="input" value={nDept} onChange={(e) => setNDept(e.target.value)} placeholder="예: 팀장 · 안전점검팀" /></label>
            <label className="field"><span>연락처</span>
              <input className="input" value={nPhone} onChange={(e) => setNPhone(e.target.value)} placeholder="예: 010-0000-0000" /></label>
          </div>
        </Modal>
      )}

      {/* 계정 삭제 확인 */}
      {delTarget && (
        <Modal
          title="계정 삭제"
          onClose={() => { if (busy !== 'del') setDelTarget(null) }}
          footer={
            <>
              <button className="btn btn-ghost" disabled={busy === 'del'} onClick={() => setDelTarget(null)}>취소</button>
              <button className="btn btn-danger" disabled={busy === 'del'} onClick={() => void deleteAccount()}>
                <Trash2 size={15} /> {busy === 'del' ? '삭제 중…' : '삭제'}
              </button>
            </>
          }
        >
          {delErr && <div className="login-err">{delErr}</div>}
          <p style={{ fontSize: 13.5, lineHeight: 1.7, margin: 0 }}>
            <b>{delTarget.login_id}</b>{delTarget.name ? ` (${delTarget.name})` : ''} 계정을 삭제하시겠습니까?
          </p>
          <div className="muted" style={{ marginTop: 10, fontSize: 11.5 }}>
            삭제하면 이 계정으로는 더 이상 로그인할 수 없습니다. 되돌릴 수 없습니다.
            (본인 계정·마지막 본사 관리자는 삭제할 수 없습니다.)
          </div>
        </Modal>
      )}

      {/* 퇴사 처리(담당 이전 + 계정 삭제) */}
      {offOpen && (() => {
        const fromAcc = accounts.find((a) => a.id === offFrom)
        const cnt = fromAcc ? (offCounts[fromAcc.name.trim()] || 0) : 0
        const inspectors = accounts.filter((a) => a.role === 'field_inspector')
        return (
          <Modal
            title="퇴사 처리 · 담당 인수인계"
            onClose={() => { if (busy !== 'off') setOffOpen(false) }}
            footer={
              <>
                <button className="btn btn-ghost" disabled={busy === 'off'} onClick={() => setOffOpen(false)}>취소</button>
                <button className="btn btn-primary" disabled={busy === 'off'} onClick={() => void doOffboard()}>
                  {busy === 'off' ? '처리 중…' : '이전 실행'}
                </button>
              </>
            }
          >
            {offErr && <div className="login-err">{offErr}</div>}
            <div className="formrow">
              <label className="field" style={{ flex: 1, minWidth: 180 }}>
                <span>퇴사(이전) 점검자</span>
                <select className="select" value={offFrom} onChange={(e) => setOffFrom(e.target.value)}>
                  <option value="">선택하세요</option>
                  {inspectors.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name || a.login_id}{a.name ? ` (${offCounts[a.name.trim()] || 0}교)` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field" style={{ flex: 1, minWidth: 180 }}>
                <span>인수받을 점검자</span>
                <select className="select" value={offTo} onChange={(e) => setOffTo(e.target.value)}>
                  <option value="">선택하세요</option>
                  {inspectors.filter((a) => a.id !== offFrom).map((a) => (
                    <option key={a.id} value={a.id}>{a.name || a.login_id}</option>
                  ))}
                </select>
              </label>
            </div>
            {fromAcc && (
              <div className="muted" style={{ marginTop: 12, fontSize: 12.5, lineHeight: 1.7 }}>
                <b>{fromAcc.name || fromAcc.login_id}</b> 담당 학교 <b>{cnt}개</b>가 선택한 점검자로 재배정되고,
                각 학교의 점검자 변경이력에 기록됩니다.
              </div>
            )}
            <label className="row" style={{ gap: 8, marginTop: 12, cursor: 'pointer', alignItems: 'center' }}>
              <input type="checkbox" checked={offDelete} onChange={(e) => setOffDelete(e.target.checked)} />
              <span style={{ fontSize: 13 }}>이전 후 퇴사자 계정 삭제(로그인 차단)</span>
            </label>
          </Modal>
        )
      })()}
    </div>
  )
}
