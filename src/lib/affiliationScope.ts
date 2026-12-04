// 소속(기관) 기반 화면 격리 — 로그인 사용자의 소속 학교만 보이게(프론트 필터).
// 규칙(사용자 확정 2026-09-30):
//  - 슈퍼(전 소속 열람) = 'admin' 계정 + 관리자 권한(hq_admin 본사 관리자·executive 경영진).
//    (2026-10-28 변경: 관리자 권한을 준 박정우 이사 등도 전체 열람.)
//  - 현장 점검자(field_inspector)은 자기 소속 학교만.
//  - 소속 판정: 로그인 사용자의 담당 학교(schools.manager==내이름)들의 최빈 inspection_agency.
//    (staff-registry 태그는 누락·오타가 있어 담당학교 기반이 더 정확.)
//  - [192] 격리 단위 = 회사 그룹(사용자 확정 2026-11-24): 한국산업안전협회(본사)와 국민안전기술원(자회사)은
//    한 그룹이라 서로의 학교·점검표를 모두 본다. 나중에 들어오는 다른 회사는 COMPANY_GROUP에 넣지 않으면
//    소속명 자체가 그룹이 되어 그 회사끼리만 본다(같은 그룹으로 묶으려면 여기에 같은 그룹명으로 추가).
import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import { seesAll } from './perms'

const SUPER_LOGIN = 'admin'
const SUPER_ROLES = ['hq_admin', 'executive']

// 소속명 정규화 — 과거 '한국산업협회' 오타를 표준명으로.
function normAffil(a?: string | null): string {
  const s = (a || '').trim()
  return s === '한국산업협회' ? '한국산업안전협회' : s
}

// 소속 → 회사 그룹. 목록에 없는 소속은 소속명이 곧 그룹(그 회사끼리만 열람).
const COMPANY_GROUP: Record<string, string> = {
  한국산업안전협회: '한국산업안전협회 그룹',
  국민안전기술원: '한국산업안전협회 그룹',
}
const groupOf = (affil: string) => COMPANY_GROUP[affil] ?? affil

type ScopeState = {
  ready: boolean
  isSuper: boolean
  myAffil: string
  affilById: Record<string, string>
  affilByName: Record<string, string>
}

export type AffiliationScope = ScopeState & {
  // 학교(id 또는 name)가 로그인 사용자에게 보여야 하는지. 슈퍼·미확정 시 true(격리 안 함).
  visible: (school?: { id?: string; name?: string } | null) => boolean
}

export function useAffiliationScope(): AffiliationScope {
  const [state, setState] = useState<ScopeState>({
    ready: false, isSuper: false, myAffil: '', affilById: {}, affilByName: {},
  })

  useEffect(() => {
    let alive = true
    Promise.all([
      api<{ login_id?: string; login?: string; name?: string; role?: string }>('/auth/me').catch(() => null),
      api<{ id: string; name: string; manager?: string; inspection_agency?: string }[]>('/schools')
        .catch(() => [] as { id: string; name: string; manager?: string; inspection_agency?: string }[]),
    ]).then(([me, schools]) => {
      if (!alive) return
      const affilById: Record<string, string> = {}
      const affilByName: Record<string, string> = {}
      const cnt: Record<string, number> = {}
      const list = Array.isArray(schools) ? schools : []
      for (const s of list) {
        const a = normAffil(s.inspection_agency)
        if (s.id) affilById[s.id] = a
        if (s.name) affilByName[s.name] = a
        if (me?.name && s.manager === me.name && a) cnt[a] = (cnt[a] || 0) + 1
      }
      let myAffil = ''; let bc = 0
      for (const [k, v] of Object.entries(cnt)) if (v > bc) { myAffil = k; bc = v }
      setState({
        ready: true,
        isSuper: (me?.login_id || me?.login || '') === SUPER_LOGIN
          || seesAll(me),
        myAffil, affilById, affilByName,
      })
    })
    return () => { alive = false }
  }, [])

  const visible = useCallback(
    (school?: { id?: string; name?: string } | null) => {
      // 미확정(로딩 전)·슈퍼·소속 판정불가 → 격리하지 않음(기존 표시 유지).
      if (!state.ready || state.isSuper || !state.myAffil) return true
      const a =
        (school?.id && state.affilById[school.id]) ||
        (school?.name && state.affilByName[normNameKey(school.name)]) ||
        (school?.name && state.affilByName[school.name]) ||
        ''
      return !!a && groupOf(a) === groupOf(state.myAffil)
    },
    [state],
  )

  return { ...state, visible }
}

// 일정 등 학교명이 단축/변형일 수 있어, 정확 매칭 실패 시 접두 매칭 보조용 키(현재는 그대로).
function normNameKey(n: string): string {
  return n.trim()
}
