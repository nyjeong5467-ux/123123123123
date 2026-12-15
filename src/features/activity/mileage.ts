// [237] 월간 요약 — 평일 이동 거리(km)
// 측정 규칙(2026-12-15 수정): 월~금, 09:00 ~ 16:30 사이 이동 경로(GET /ops/activity/tracks) 거리 합.
//  · 학교 점검(완료 기록)이 없는 날과 그 시간대에 이동 경로가 없는 날은 제외.
//  · GPS 튐 보정: 30m 미만 흔들림은 무시, 시속 150km를 넘는 구간은 오류로 보고 제외.
import { type Completion, type Track, cached, fetchTracks, isWeekend } from './data'

export const START_MIN = 9 * 60
export const END_MIN = 16 * 60 + 30
const MIN_STEP_M = 30
const MAX_KMH = 150

export type DayKm = {
  date: string
  km: number              // 측정 구간 거리
  startHm: string         // 측정 시작(09:00 이후 첫 위치)
  endHm: string           // 측정 종료(16:30 이전 마지막 위치)
  lastDoneHm: string      // 마지막 학교 완료 시각
  lastSchool: string
  points: number
}

/** 'HH:MM[:SS]' 또는 ISO 시각 → KST 분(0~1439). 읽을 수 없으면 null */
export function toMin(v: string | null | undefined): number | null {
  if (!v) return null
  if (/T|Z|\+\d\d:?\d\d$/.test(v) && !Number.isNaN(Date.parse(v))) {
    const s = new Date(v).toLocaleTimeString('en-GB', { timeZone: 'Asia/Seoul', hour12: false })
    const [h, m] = s.split(':').map(Number)
    return h * 60 + m
  }
  const m = /(\d{1,2}):(\d{2})/.exec(v)
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

function distM(a: [number, number], b: [number, number]): number {
  const R = 6371000, r = Math.PI / 180
  const dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}

/** 하루 한 사람의 측정 거리(09:00~16:30). 학교 점검이 없거나 그 시간대 경로가 없으면 null */
export function dayKm(date: string, track: Track | undefined, done: Completion[]): DayKm | null {
  const seg = (track?.points || [])
    .map((p) => ({ ll: [p[0], p[1]] as [number, number], m: toMin(p[2]) }))
    .filter((p): p is { ll: [number, number]; m: number } => p.m !== null && p.m >= START_MIN && p.m <= END_MIN && Number.isFinite(p.ll[0]) && Number.isFinite(p.ll[1]))
    .sort((a, b) => a.m - b.m)
  if (seg.length < 2) return null
  const doneT = done
    .map((c) => ({ c, m: toMin(c.at_hm || c.at) }))
    .filter((x): x is { c: Completion; m: number } => x.m !== null)
    .sort((a, b) => a.m - b.m)
  const last = doneT[doneT.length - 1]
  if (!last) return null // 학교 점검이 없던 날은 측정하지 않음
  let sum = 0
  let prev = seg[0]
  for (let i = 1; i < seg.length; i++) {
    const p = seg[i]
    const d = distM(prev.ll, p.ll)
    if (d < MIN_STEP_M) continue // 흔들림 — 기준점을 유지해 누적 오차를 막음
    const mins = Math.max(1, p.m - prev.m)
    if (d / 1000 / (mins / 60) > MAX_KMH) { prev = p; continue } // 튐 — 이 구간만 제외
    sum += d
    prev = p
  }
  return {
    date,
    km: Math.round(sum / 100) / 10,
    startHm: hhmm(seg[0].m),
    endHm: hhmm(seg[seg.length - 1].m),
    lastDoneHm: last ? hhmm(last.m) : '',
    lastSchool: last?.c.school_name || '',
    points: seg.length,
  }
}

/** 지난 날짜는 캐시(오늘은 실시간) */
const tracksOf = (date: string, today: string): Promise<Track[]> =>
  (date < today
    ? cached<{ tracks?: Track[] }>(`/ops/activity/tracks?date=${encodeURIComponent(date)}`).then((r) => (Array.isArray(r?.tracks) ? r.tracks : []))
    : fetchTracks(date))
    .catch(() => [] as Track[])

export type MonthKm = { byUser: Map<string, DayKm[]>; weekdays: string[]; noTrack: boolean }

/** 월 평일 전체 — 사용자별 일일 km 목록 */
export async function loadMonthKm(days: string[], completions: Completion[], today: string): Promise<MonthKm> {
  const weekdays = days.filter((d) => !isWeekend(d))
  const doneBy = new Map<string, Completion[]>() // `${date}|${login}`
  for (const c of completions) {
    const k = `${c.date}|${c.login_id}`
    const a = doneBy.get(k) || []
    a.push(c)
    doneBy.set(k, a)
  }
  const tracksByDay = await Promise.all(weekdays.map((d) => tracksOf(d, today)))
  const byUser = new Map<string, DayKm[]>()
  let anyTrack = false
  weekdays.forEach((date, i) => {
    const tracks = tracksByDay[i]
    if (tracks.length) anyTrack = true
    for (const t of tracks) {
      const login = t.login_id
      const r = dayKm(date, t, doneBy.get(`${date}|${login}`) || [])
      if (!r) continue
      const a = byUser.get(login) || []
      a.push(r)
      byUser.set(login, a)
    }
  })
  return { byUser, weekdays, noTrack: !anyTrack }
}

export const sumKm = (a: DayKm[] | undefined) => Math.round((a || []).reduce((s, d) => s + d.km, 0) * 10) / 10
