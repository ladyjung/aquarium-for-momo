import { test } from 'node:test'
import assert from 'node:assert/strict'
import { world, clone } from './helpers.js'

const DAYS = 6

function run(days = DAYS, opts = {}) {
  const w = world(opts)
  const seen = [] // 틱마다 꼬친 상태
  for (let i = 0; i < days * 1440; i++) {
    w.tick(1)
    seen.push({ t: w.time, m: w.snapshot().minion, asleep: Object.fromEntries(w.list.map((c) => [c.id, w.isAsleep(c)])) })
  }
  return { w, seen }
}

test('꼬친: 하루 최대 2번, 한 번에 1마리, 30분~2시간', () => {
  const { w, seen } = run()
  const appear = w.logs.filter((e) => e.key?.startsWith('minion_') && !e.key.startsWith('minion_leave'))
  assert.ok(appear.length > 0, '6일 동안 한 번도 안 나타났다')
  const perDay = {}
  for (const e of appear) perDay[e.day] = (perDay[e.day] ?? 0) + 1
  for (const n of Object.values(perDay)) assert.ok(n <= 2, `하루 ${n}번`)
  // 동시에 1마리: active 는 하나뿐이라 구조상 보장 → 나타날 때 이미 따라다니는 애가 없어야 한다
  for (let i = 1; i < seen.length; i++) {
    const a = seen[i - 1].m, b = seen[i].m
    if (a && b) assert.equal(a.id + a.from, b.id + b.from, '따라다니는 중에 다른 꼬친으로 바뀌었다')
    if (b && !b.sleeping) assert.ok(b.until - b.from >= 30 && b.until - b.from <= 120, `머무는 시간 ${b.until - b.from}분`)
  }
})

test('꼬친: 자고 있는 사람을 새로 따라가지 않는다', () => {
  const { seen } = run()
  for (let i = 1; i < seen.length; i++) {
    const before = seen[i - 1].m, now = seen[i].m
    if (now && (!before || before.from !== now.from)) assert.equal(seen[i].asleep[now.owner], false, `${now.owner} 가 자는데 따라가기 시작`)
  }
})

test('꼬친: 주인이 잠들면 같이 자거나 사라진다 (깨어 있는 꼬친이 자는 주인 옆에 오래 있지 않다)', () => {
  const { seen } = run()
  for (const s of seen) if (s.m && s.asleep[s.m.owner]) assert.equal(s.m.sleeping, true)
})

test('꼬친: 저장했다 열어도 그대로 이어진다', () => {
  const a = world()
  a.tick(1440 + 600)
  const b = world()
  b.importState(clone(a.exportState()))
  a.tick(2000); b.tick(2000)
  assert.deepEqual(b.snapshot().minion, a.snapshot().minion)
  assert.deepEqual(b.minions, a.minions)
})

test('꼬친: 캐릭터들의 하루(난수 흐름)를 바꾸지 않는다', () => {
  const a = world()
  const b = world()
  b.data = { ...b.data, minions: { minions: [] } }
  a.tick(1440 * 2); b.tick(1440 * 2)
  const strip = (w) => w.list.map((c) => [c.id, c.node, c.activity?.id ?? null, Math.round(c.needs.기력)])
  assert.deepEqual(strip(a), strip(b))
})

test('꼬친 전 세이브: 열자마자 한꺼번에 나타나지 않는다', () => {
  const a = world()
  a.tick(1440 * 3 + 200)
  const s = clone(a.exportState())
  delete s.minions
  const b = world()
  b.importState(s)
  b.tick(1)
  assert.equal(b.logs.filter((e) => e.key?.startsWith('minion_') && !e.key.startsWith('minion_leave') && e.tick === b.time).length, 0)
})

test('꼬친 로그: 이름이 채워진다', () => {
  const w = world()
  w.tick(1440 * 4)
  for (const e of w.logs.filter((x) => x.kind === 'minion')) assert.ok(!e.text.includes('{'), e.text)
})

test('꼬친: 주인이 알아채는 말을 가끔 한다 (꼬친 이름이 채워진다)', () => {
  const w = world()
  w.tick(1440 * 6)
  const appear = w.logs.filter((e) => e.kind === 'minion' && e.key?.startsWith('minion_') && !e.key.startsWith('minion_leave'))
  const said = appear.filter((e) => e.speech)
  assert.ok(said.length > 0, '한 번도 말하지 않았다')
  for (const e of said) assert.ok(!e.speech.text.includes('{'), e.speech.text)
})

test('꼬친 일기: 서버가 꼬친 id 로 문장을 만든다', async () => {
  const { describeFact } = await import('../api/_lib/diary.js')
  const { loadData } = await import('../data/load-node.js')
  const t = describeFact({ kind: 'minion', key: 'minion_nutseater', actors: ['thancred'], outcome: null, gift: null, hhmm: '10:03', heard: false }, loadData())
  assert.equal(t, '10:03 꼬마 친구 너츠이터가 나타나 산크레드를 졸졸 따라다님')
})
