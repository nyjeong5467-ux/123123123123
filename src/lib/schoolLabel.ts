// [212] 같은 이름 학교 구분 표시 — 화면에서만 '금성초등학교(진도)', '금성초등학교(담양)'처럼 지역을 붙인다.
//  · DB·교육청 업로드·출력 문서(보고서·조사지)·메일은 원래 이름 그대로(교육청 봇이 DB 이름으로 학교를 찾는다).
//  · 이름이 겹치는 학교만 붙는다. 지역은 학교 대장 region(진도군 → 진도), 없으면 주소 두 번째 단어.
//  · /schools 를 불러오는 곳에서 registerSchools 를 거치면 이후 schoolLabel(이름, id)로 구분 이름을 얻는다.
type Lite = { id?: string; name?: string; region?: string | null; address?: string | null }

const all = new Map<string, Lite>()
const labels = new Map<string, string>() // id → 구분 이름(겹치는 학교만)
const dupNames = new Set<string>()

export function regionShort(region?: string | null, address?: string | null): string {
  let r = (region ?? '').trim()
  if (!r) r = (address ?? '').trim().split(/\s+/)[1] ?? ''
  r = r.replace(/[()]/g, '')
  return r.length > 2 && /[시군구]$/.test(r) ? r.slice(0, -1) : r
}

function rebuild() {
  labels.clear(); dupNames.clear()
  const byName = new Map<string, Lite[]>()
  for (const s of all.values()) {
    const n = (s.name ?? '').trim()
    if (!n) continue
    byName.set(n, [...(byName.get(n) ?? []), s])
  }
  for (const [n, list] of byName) {
    if (list.length < 2) continue
    dupNames.add(n)
    const shorts = list.map((s) => regionShort(s.region, s.address))
    list.forEach((s, i) => {
      let tag = shorts[i]
      // 지역까지 같으면 주소 세 번째 단어(읍·면·동)까지
      if (!tag || shorts.filter((x) => x === tag).length > 1) {
        const third = (s.address ?? '').trim().split(/\s+/)[2] ?? ''
        tag = [tag, third].filter(Boolean).join(' ')
      }
      if (tag && s.id) labels.set(s.id, `${n}(${tag})`)
    })
  }
}

/** /schools 응답을 그대로 돌려주면서 구분 이름을 등록 — api<School[]>('/schools').then(registerSchools) */
export function registerSchools<T>(list: T): T {
  if (Array.isArray(list)) {
    let changed = false
    for (const s of list as Lite[]) {
      if (!s?.id) continue
      const prev = all.get(s.id)
      if (!prev || prev.name !== s.name || prev.region !== s.region || prev.address !== s.address) {
        all.set(s.id, { id: s.id, name: s.name, region: s.region, address: s.address }); changed = true
      }
    }
    if (changed) rebuild()
  }
  return list
}

/** 화면 표시용 학교 이름 — 이름이 겹치는 학교만 '(지역)'을 붙인다 */
export function schoolLabel(name: string | null | undefined, id?: string | null): string {
  const n = (name ?? '').trim()
  if (id && labels.has(id) && (!n || dupNames.has(n))) return labels.get(id)!
  return name ?? ''
}
