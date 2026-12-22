// 꼬마 친구(꼬친): 하루 0~2번 나타나 한 사람을 졸졸 따라다닌다. 동시에 1마리만.
// 엔진 쪽은 "누가 누구를 언제까지 따라다니나"만 정한다. 화면 위 위치(0.5초 늦게 따라가기)는 stage/minionFollow.js
// 자기 난수를 따로 쓴다: 꼬친이 생겨도 캐릭터들의 하루(기존 난수 흐름)는 그대로다
import { createRng } from './rng.js'
import { MIN_PER_DAY } from './clock.js'
import { OUTSIDE } from './movement.js'
import { pickLine } from './lines.js'

const LIKE_MUL = 2
const NOTICE_CHANCE = 0.7

export function initMinions(w) {
  const rng = createRng(`${w.seed}:minions`)
  return { rng: rng.getState(), day: 0, slots: [], active: null, seen: {} }
}

function rngOf(m) {
  const r = createRng(0)
  r.setState(m.rng)
  return r
}

const defsOf = (w) => w.data.minions?.minions ?? []
const rulesOf = (w) => ({ perDay: [0, 2], durationMinutes: [30, 120], fromHour: 8, toHour: 21, followOutside: true, sleepWithOwner: 0.5, ...(w.data.minions?.rules ?? {}) })

/** 하루가 시작될 때: 오늘 나타날 시각들을 정한다 */
export function planMinionDay(w, day) {
  const m = w.minions
  if (!defsOf(w).length) return
  const r = rngOf(m)
  const rules = rulesOf(w)
  const n = r.int(rules.perDay[0], rules.perDay[1])
  const start = (day - 1) * MIN_PER_DAY
  const slots = []
  for (let i = 0; i < n; i++) slots.push(start + r.int(rules.fromHour * 60, rules.toHour * 60 - 30))
  m.day = day
  m.slots = slots.sort((a, b) => a - b)
  m.rng = r.getState()
}

// 따라갈 수 있는 사람: 깨어 있고, (바깥 따라가기를 끄면) 집에 있는 사람
function canFollow(w, c, rules) {
  if (w.isAsleep(c)) return false
  if (c.activity?.kind === 'sleep') return false // 자러 가는 길
  if (!rules.followOutside && !w.isHome(c)) return false
  return true
}

function appear(w, r, rules) {
  const defs = defsOf(w)
  const owners = w.list.filter((c) => canFollow(w, c, rules))
  if (!owners.length) return
  const def = r.pick(defs)
  const owner = r.weighted(owners, (c) => ((def.likes ?? []).includes(c.id) ? LIKE_MUL : 1))
  const [a, b] = rules.durationMinutes
  const m = w.minions
  m.active = { id: def.id, owner: owner.id, from: w.time, until: w.time + r.int(a, b), sleeping: false }
  m.seen[def.id] = (m.seen[def.id] ?? 0) + 1
  // 키에 꼬친 id 를 넣는다: 일기 서버가 이름을 찾는다 (api/_lib/diary.js)
  w.log({ kind: 'minion', importance: 2, actors: [owner.id], key: `minion_${def.id}`, rareKey: 'minion_appear', text: '{item}이(가) 나타나 {name}을(를) 졸졸 따라다닌다',
    tokens: { item: def.name, name: owner.short } })
  // 주인이 알아챈다 (자기 말투로 한 줄). 꼬친 난수만 쓰고, 말투 거르기·옆사람 반응(본 난수를 쓰는 것)은 건너뛴다
  if (r.chance(NOTICE_CHANCE)) {
    const text = pickLine(w.data.lines, r, `minion_noticed_${def.id}`, owner.id, { name: owner.short, item: def.name })
      ?? pickLine(w.data.lines, r, 'minion_noticed', owner.id, { name: owner.short, item: def.name })
    if (text) w.speak(owner, text, { raw: true })
  }
}

function leave(w, why) {
  const m = w.minions
  const a = m.active
  if (!a) return
  const def = defsOf(w).find((d) => d.id === a.id)
  const owner = w.chars[a.owner]
  m.active = null
  const text = why === 'sleep' ? '{item}이(가) {name} 곁에서 슬쩍 사라졌다' : '{item}이(가) 어디론가 총총 돌아갔다'
  w.log({ kind: 'minion', importance: 1, actors: owner ? [owner.id] : [], key: `minion_leave_${why}`, text,
    tokens: { item: def?.name ?? a.id, name: owner?.short ?? '' } })
}

/** 매 틱 */
export function stepMinions(w) {
  const m = w.minions
  if (!m || !defsOf(w).length) return
  const rules = rulesOf(w)
  const a = m.active
  if (a) {
    const owner = w.chars[a.owner]
    if (!owner) { m.active = null; return }
    if (w.isAsleep(owner)) {
      if (!a.sleeping) {
        // 주인이 잠들면 옆에서 같이 웅크리거나, 슬쩍 사라진다
        const r = rngOf(m)
        if (r.chance(rules.sleepWithOwner)) {
          a.sleeping = true
          a.until = Math.max(a.until, owner.activity?.endTick ?? a.until)
        } else {
          m.rng = r.getState()
          leave(w, 'sleep')
          return
        }
        m.rng = r.getState()
      }
    } else if (a.sleeping) a.sleeping = false
    if (!rules.followOutside && owner.node === OUTSIDE) { leave(w, 'time'); return }
    if (w.time >= a.until) leave(w, a.sleeping ? 'sleep' : 'time')
    return
  }
  // 한참 지난 시각은 버린다 (꼬친 전 세이브를 열었을 때 1일째 계획이 한꺼번에 터지지 않게)
  while (m.slots.length && w.time - m.slots[0] > 30) m.slots.shift()
  // 다음 등장 시각이 됐다 (그 시각에 따라갈 사람이 없으면 그 번은 넘긴다)
  if (m.slots.length && w.time >= m.slots[0]) {
    m.slots.shift()
    const r = rngOf(m)
    appear(w, r, rules)
    m.rng = r.getState()
  }
}

/** 화면용 */
export function minionView(w) {
  const a = w.minions?.active
  if (!a) return null
  const def = defsOf(w).find((d) => d.id === a.id)
  if (!def) return null
  return { id: def.id, name: def.name, flying: !!def.flying, owner: a.owner, sleeping: a.sleeping, from: a.from, until: a.until }
}

