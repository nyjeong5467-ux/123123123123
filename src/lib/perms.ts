// 권한 판단(2026-11-24) — 화면은 역할 이름이 아니라 서버(/auth/me)가 알려 주는 권한 항목으로 판단한다.
// 항목 정의는 서버 app/api/permissions.py. 값이 없는 응답(옛 서버)에는 종전처럼 역할로 판단한다.
type MeLike = {
  role?: string; modules?: string[]; effective_modules?: string[]
  perms?: string[]; scope_all?: boolean; is_inspector?: boolean
} | null | undefined

const HQ = ['hq_admin', 'executive']
const isHqRole = (me: MeLike) => HQ.includes(me?.role || '')

/** 이 권한 항목(예: 'education.manage')을 가졌는가 */
export function can(me: object | null | undefined, perm: string): boolean {
  const m = me as MeLike
  if (!m) return false
  return Array.isArray(m.perms) ? m.perms.includes(perm) : isHqRole(m)
}

/** 이 체크박스(예: 'ops')가 켜져 있는가 */
export function hasBox(me: object | null | undefined, key: string): boolean {
  const m = me as MeLike
  if (!m) return false
  return Array.isArray(m.effective_modules) ? m.effective_modules.includes(key) : isHqRole(m)
}

/** 전 소속 데이터를 보는 계정인가 */
export function seesAll(me: object | null | undefined): boolean {
  const m = me as MeLike
  if (!m) return false
  return typeof m.scope_all === 'boolean' ? m.scope_all : isHqRole(m)
}

/** 조사원(근무표·배정 대상)으로 표시된 계정인가 */
export function isInspectorAcct(u: object | null | undefined): boolean {
  const m = u as MeLike
  if (!m) return false
  return typeof m.is_inspector === 'boolean' ? m.is_inspector : m.role === 'field_inspector'
}

/** 역할 이름으로 분기하던 옛 코드용 — 조건이 참이면 본사 관리자, 아니면 현장 점검자로 본다 */
export const roleIf = (ok: boolean) => (ok ? 'hq_admin' : 'field_inspector')
