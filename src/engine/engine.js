// createWorld(opts) — 모듈을 묶는 진입점. DOM·Vue·window 를 참조하지 않는다.
import { createRng } from './rng.js'
import { timeInfo, initWeather, stepWeather, MIN_PER_DAY } from './clock.js'
import { NEEDS, baseDecay, addNeeds, moodOf, clamp } from './needs.js'
import { EMOTE_KINDS, EMOTE_MINUTES, TOUCH_EMOTE, walkMinutesFor } from './emotes.js'
import { buildGraph, buildHopMinutes, findPath, HOP_MINUTES, OUTSIDE, ENTRANCE } from './movement.js'
import { chooseNext, isNightFor, restoredNeeds, resolveDest, crewOptions, canJoinCrew, staysHome, hasPlan, gatherJoiners, OVERWORK_ENERGY } from './brain.js'
import * as social from './social.js'
import { maybeEvent, eventList, eventsPerDay } from './events.js'
import { calendarInfo, weatherWeights, emptyDecor, stepDecor, placeDecor, finishDecor, decorView } from './season.js'
import { makeEntry, pickHighlights } from './log.js'
import { calStartFor, newDiaryDay, trackDiaryMinute, noteDiaryWeather, buildDiary, diaryRequest, WRITER } from './diary.js'
import { pickLine } from './lines.js'
import { QUIRKS } from './quirks/index.js'
import * as talk from './talk.js'
import { wearingFor } from './wear.js'
import { initMinions, planMinionDay, stepMinions, minionView } from './minions.js'

export const SAVE_VERSION = 1
export const MAX_CATCHUP_MS = 8 * 60 * 60 * 1000

const emptyStats = () => ({
  actionMinutes: {}, actionCount: {}, tagMinutes: {}, roomMinutes: {}, awakeHomeMinutes: 0, aloneMinutes: 0, withMinutes: 0,
  sameRoomWith: {}, outings: 0, initiated: {}, received: {}, wakeTimes: [], falls: { alone: 0, withPartner: 0 },
  lines: { spoken: 0, silent: 0, gesture: 0 }, follows: 0, npcMeets: 0, notesRead: 0, petted: 0, snacks: 0, toys: 0, woken: 0, obsessions: 0, firstReacts: 0, eventReacts: 0, letters: 0,
  initiatedKinds: {}, outingsBy: {}, sleepJoins: 0, mimics: 0, magicSurprises: 0,
})

function durationOf(rng, d) {
  return Array.isArray(d) ? rng.int(d[0], d[1]) : d
}

/** today: 현실 날짜를 주는 함수 (계절·크리스마스). null 이면 달력 없이 (테스트: 달이 바뀌어도 결과가 같게) */
export function createWorld({ data, seed = 1, startTime = 6 * 60 + 30, maxLogs = 3000, today = () => new Date() } = {}) {
  if (!data) throw new Error('createWorld: data 가 필요합니다')
  const rng = createRng(seed)

  const w = {
    data, seed, rng,
    time: startTime,
    seq: 0,
    rarity: {},
    logs: [],
    diary: [],
    diaryDay: null, // 오늘 일기 재료 (diary.js)
    calStart: null, // 1일째의 에오르제아 날짜 { month, day }
    aiTalks: [], // 지나간 AI 대화 모음 (talk.js)
    maxLogs,
    weather: null,
    today,
    cal: calendarInfo(today ? today() : null),
    decor: emptyDecor(),
    actions: new Map(data.actions.map((a) => [a.id, a])),
    interactions: new Map(data.interactions.map((i) => [i.id, i])),
    rooms: new Map(data.places.rooms.map((r) => [r.id, r])),
    graph: buildGraph(data.places),
    hopMinutes: buildHopMinutes(data.places),
    eventList: eventList(data),
    eventsPerDay: eventsPerDay(data),
    stats: { chars: {}, events: {} },
    chars: {},
    list: [],
    listeners: [],
  }

  // ─── 특성 훅 호출 도우미 ───
  const quirksOf = (c) => (c.def.quirks ?? []).filter((q) => QUIRKS[q.id])
  w.quirk = (c, hook, ...args) => {
    for (const q of quirksOf(c)) QUIRKS[q.id][hook]?.(w, c, q.params ?? {}, ...args)
  }
  w.quirkMul = (c, hook, ...args) => {
    let m = 1
    for (const q of quirksOf(c)) {
      const v = QUIRKS[q.id][hook]?.(w, c, q.params ?? {}, ...args)
      if (typeof v === 'number') m *= v
    }
    return m
  }
  w.quirkMax = (c, hook, ...args) => {
    let best = null
    for (const q of quirksOf(c)) {
      const v = QUIRKS[q.id][hook]?.(w, c, q.params ?? {}, ...args)
      if (typeof v === 'number') best = best == null ? v : Math.max(best, v)
    }
    return best
  }
  w.quirkAny = (c, hook, ...args) => quirksOf(c).some((q) => QUIRKS[q.id][hook]?.(w, c, q.params ?? {}, ...args) === true)
  w.quirkChain = (c, hook, value, ...args) => {
    let v = value
    for (const q of quirksOf(c)) {
      const fn = QUIRKS[q.id][hook]
      if (fn) v = fn(w, c, q.params ?? {}, ...args, v)
    }
    return v
  }
  w.quirkParam = (c, id) => (c.def.quirks ?? []).find((q) => q.id === id)?.params ?? null

  // ─── 상태 조회 도우미 ───
  w.rel = (a, b) => social.rel(w, a, b)
  w.mood = (c) => moodOf(c, w.time)
  w.isAsleep = (c) => c.activity?.kind === 'sleep' && c.activity.phase === 'do'
  w.headingOut = (c) => c.activity?.goesOut === true
  w.isHome = (c) => c.node !== OUTSIDE && !w.headingOut(c)
  w.outsideCount = () => w.list.filter((c) => c.node === OUTSIDE || w.headingOut(c)).length
  w.occupants = (node, except) => w.list.filter((o) => o !== except && o.node === node && o.path.length === 0)
  w.isOverworking = (c) =>
    c.activity?.phase === 'do' && (c.activity.tags ?? []).includes('일') && c.needs.기력 < OVERWORK_ENERGY
  w.addNeeds = (c, eff, scale) => addNeeds(c, eff, scale)
  w.addMemory = (c, kind, withId, value) => social.addMemory(w, c, kind, withId, value)
  /** 머리 위에 감정 아이콘을 잠깐 띄운다. kind: EMOTE_KINDS 중 하나. → 띄웠으면 true */
  w.emote = (who, kind, opts = {}) => {
    const c = typeof who === 'string' ? w.chars[who] : who
    if (!c || !EMOTE_KINDS.includes(kind)) return false
    c.emote = { kind, from: w.time, until: w.time + (opts.minutes ?? EMOTE_MINUTES) }
    return true
  }
  w.episodes = []
  w.talks = []
  w.talkCooldowns = {}
  w.recordEpisode = (kind, who, opts) => talk.recordEpisode(w, kind, who, opts)
  /** 특별한 순간 AI 대사 훅 (App 이 넣는다. 저장하지 않음) — talk.js 참고 */
  w.onSpecial = null
  // 키체 일기: w.onDiary(요청) 이 true 면 나중에 w.resolveDiary(day, text|null) 로 받는다. 없거나 false 면 그 날은 '피곤해서 정리만'
  w.onDiary = null
  w.diaryPending = new Set()
  w.requestDiary = (entry) => {
    if (!entry || entry.v !== 2 || entry.kiche || w.diaryPending.has(entry.day)) return false
    if (!w.onDiary) return false // 부탁할 곳이 없다 (따라잡기 중 등) → 그대로 둔다. 화면은 '정리만'으로 보이고, 나중에 다시 부탁할 수 있다
    let wants = false
    try { wants = w.onDiary(diaryRequest(entry)) === true } catch { wants = false }
    if (wants) w.diaryPending.add(entry.day)
    else entry.kiche = { tired: true }
    return wants
  }
  w.resolveDiary = (day, text) => {
    w.diaryPending.delete(day)
    const entry = w.diary.find((d) => d.day === day)
    if (!entry || entry.kiche?.text) return false
    entry.kiche = typeof text === 'string' && text.trim() ? { text: text.trim() } : { tired: true }
    return !!entry.kiche.text
  }
  w.resolveSpecial = (id, turns) => talk.resolveSpecial(w, id, turns)
  w.everyoneHome = () => talk.everyoneHome(w)
  w.stat = (c, key, sub) => {
    const s = w.stats.chars[c.id]
    if (sub) s[key][sub] = (s[key][sub] ?? 0) + 1
    else s[key] = (s[key] ?? 0) + 1
  }

  // ─── 로그 · 대사 ───
  w.log = (opts) => {
    const e = makeEntry(w, opts)
    // 키체가 밖에 나가 있는 동안 집에서 생긴 일 → 일기에는 '전해 들은 일'로
    const k = w.chars[WRITER]
    if (k && k.node === OUTSIDE && !e.actors.includes(WRITER)) e.heard = true
    w.logs.push(e)
    if (w.logs.length > w.maxLogs) w.logs.splice(0, w.logs.length - w.maxLogs)
    for (const fn of w.listeners) fn(e, 'log')
    return e
  }
  /** 말풍선. chance 확률로만 말한다. 로그 마지막 줄에 붙인다 */
  /** 말하는 사람이 상대를 부르는 이름 (별명 특성이 있으면 별명) */
  w.callName = (c, other) => w.quirkChain(c, 'callName', other.short, other)
  // opts.raw: 대화 스크립트처럼 쓴 그대로 말한다 (말투 특성 필터를 건너뜀)
  w.say = (c, key, tokens = {}, chance = 0.4, opts = {}) => {
    if (!key || !w.rng.chance(chance)) return null
    const to = tokens._to ? w.chars[tokens._to] : null
    const nickname = to ? w.callName(c, to) : tokens.target
    const picker = opts.variant != null ? { pick: (arr) => arr[opts.variant % arr.length] } : w.rng
    const text = pickLine(w.data.lines, picker, key, c.id, { name: c.short, nickname, ...tokens }, to?.id)
    if (text == null) return null
    return w.speak(c, text, opts)
  }
  /** 정해진 문장을 그대로 말풍선으로. opts.ai: AI 가 쓴 대사 표시 */
  w.speak = (c, text, opts = {}) => {
    // "(…)" 로 쓴 문장은 행동 묘사 → 제스처 말풍선
    const gesture = text.match(/^\((.+)\)$/)
    let speech = gesture ? { speaker: c.id, text: gesture[1], style: 'gesture' } : { speaker: c.id, text, style: 'say' }
    if (opts.ai) speech.ai = true
    if (!opts.raw) speech = { speaker: c.id, ...w.quirkChain(c, 'lineFilter', speech) }
    if (speech.text === '…') speech.style = 'silent'
    w.stats.chars[c.id].lines[speech.style === 'say' ? 'spoken' : speech.style] += 1
    c.bubble = { ...speech, tick: w.time }
    const last = w.logs[w.logs.length - 1]
    if (last && last.tick === w.time && last.actors.includes(c.id) && !last.speech) {
      // 이미 알린 로그 줄에 대사를 붙였으니 듣는 쪽(화면 말풍선 등)에 따로 알린다
      last.speech = speech
      for (const fn of w.listeners) fn(last, 'speech')
    } else w.log({ kind: 'speech', importance: 1, actors: [c.id], text: '{name}', tokens: { name: c.short }, speech })
    // 같은 방 사람들이 듣는다 (흉내 내기 등). 들은 말에 대한 반응이 다시 반응을 부르지 않게 한 번만. 대화 중 턴은 끼어들지 않게 뺀다
    if (!w.hearing && !opts.raw && c.node !== OUTSIDE) {
      w.hearing = true
      for (const o of w.occupants(c.node, c)) w.quirk(o, 'onHeard', c, speech)
      w.hearing = false
    }
    return speech
  }

  // ─── 캐릭터 생성 ───
  for (const def of data.characters.characters) {
    const c = {
      id: def.id, def, short: def.short ?? def.name,
      needs: { 기력: 70 + rng.int(0, 25), 배부름: 55 + rng.int(0, 30), 즐거움: 55 + rng.int(0, 30), 교류: 55 + rng.int(0, 30) },
      node: def.room, prevNode: def.room, path: [], hopLeft: 0, hopTotal: 0,
      activity: null, history: [], lastTags: [], memories: [], tried: [], obsession: null,
      carrying: null, outfit: 0, progress: {}, crafts: { counts: {}, next: {} }, flags: {}, cooldowns: {}, today: { day: 0, counts: {} }, bubble: null, emote: null, listening: false, lastWake: null,
      giftsGot: [], // 받은 선물 모음 (종류마다 처음 받은 한 번만)
    }
    w.chars[def.id] = c
    w.list.push(c)
    w.stats.chars[def.id] = emptyStats()
  }
  social.initRelations(w)
  w.minions = initMinions(w) // 꼬마 친구 (minions.js, 자기 난수)
  w.weather = initWeather(rng, w.time, weatherWeights(w.cal.season))

  // ─── 이동 ───
  // 한 칸 걷는 시간: 화면 거리에 맞춰 연결마다 다르다 (places.json links 세 번째 값)
  const hopOf = (a, b) => (b ? w.hopMinutes.get(`${a}>${b}`) ?? HOP_MINUTES : HOP_MINUTES)
  function startHop(c) {
    // 기분에 따라 걸음이 빨라지거나 느려진다 (신나면 총총, 졸리면 느릿느릿)
    c.hopTotal = c.path.length ? walkMinutesFor(hopOf(c.node, c.path[0]), moodOf(c, w.time).label) : hopOf(c.node, c.path[0])
    c.hopLeft = c.hopTotal
  }

  function walkTo(c, dest) {
    const path = findPath(w.graph, c.node, dest)
    c.path = path ?? []
    c.prevNode = c.node
    startHop(c)
    return path != null
  }

  function stepMove(c) {
    c.hopLeft -= 1
    if (c.hopLeft > 0) return false
    c.prevNode = c.node
    c.node = c.path.shift()
    startHop(c)
    return c.path.length === 0
  }

  // ─── 활동 시작 ───
  function resolveObject(room, obj) {
    if (!obj) return null
    const objs = w.rooms.get(room)?.objects ?? []
    return objs.includes(obj) ? obj : objs.find((o) => o.startsWith(obj)) ?? null
  }

  function wakeTickFor(c) {
    // 밤잠이 아니면(낮에 지쳐 쓰러진 경우) 1.5~3시간만 잔다
    if (!isNightFor(c.def, timeInfo(w.time).hour) && !isNightFor(c.def, timeInfo(w.time + 60).hour)) return w.time + rng.int(90, 180)
    const [a, b] = c.def.routine?.wake ?? [7, 8]
    const target = rng.int(a * 60, b * 60)
    const dayStart = w.time - timeInfo(w.time).minuteOfDay
    let t = dayStart + target
    if (t <= w.time) t += MIN_PER_DAY
    if (t - w.time > 14 * 60) t = w.time + rng.int(30, 120) // 기상 시각을 이미 넘긴 늦잠
    return t
  }

  function activityFromAction(c, def, dest) {
    const out = def.place === OUTSIDE
    return {
      kind: def.sleep ? 'sleep' : 'action',
      id: def.id, label: def.label, icon: def.icon ?? null, tags: def.tags ?? [],
      phase: 'walk',
      dest: out ? ENTRANCE : dest,
      object: out ? 'door' : resolveObject(dest, def.object),
      goesOut: out,
      spot: out ? pickSpot(def) : undefined,
      noDisturb: def.noDisturb || def.gather ? true : undefined, // 모임·저녁 차리기는 다른 사람이 말 걸어 끊지 않는다
      interruptible: def.interruptible ?? !def.sleep,
      duration: def.sleep ? null : durationOf(rng, def.duration),
      perMin: null,
      startTick: null, endTick: null,
    }
  }

  function begin(c, act) {
    c.activity = act
    if (act.dest !== c.node) walkTo(c, act.dest)
    else c.path = []
    if (c.path.length === 0) arrive(c)
  }

  function startCandidate(c, cand) {
    if (cand.kind === 'interaction') return startApproach(c, cand.target, cand.def)
    let def = cand.def
    let dest = cand.dest
    if (def.virtual === 'obsession') {
      def = w.actions.get(c.obsession.id)
      dest = resolveDest(w, c, def.place) ?? c.node
    }
    if (def.sleep && trySleepTogether(c)) return
    const act = activityFromAction(c, def, dest)
    if (cand.target) act.target = cand.target.id
    // 같이 갈 사람을 먼저 정한다 (현관에 서 있으면 begin 하자마자 나가 버리므로)
    if (act.goesOut && def.crews) startCrew(c, act, def)
    else if (act.goesOut) tryFollowOut(c, act)
    if (act.goesOut) tryInviteOut(c, act)
    begin(c, act)
  }

  // ─── 여럿이 같이 나가기 (행동의 crews 조합 중 하나) ───
  /** 같이 간 사람들 (나 빼고) */
  const crewOf = (a) => a?.crew ?? (a?.partner ? [a.partner] : [])
  /** '{name}이(가) 테이, 모모와(과) 함께' 의 뒷부분 */
  const withWhom = (a) => crewOf(a).map((id) => w.chars[id].short).join(', ')
  /** 나가려는 c 의 외출(act)에 f 를 붙인다. f 는 하던 일을 접는다 */
  function joinOuting(c, act, f) {
    const others = [...crewOf(act), f.id]
    act.returnAt ??= w.time + 10 + act.duration
    Object.assign(act, { partner: others[0], crew: others, role: 'initiator' })
    const all = [c.id, ...others]
    // 이미 같이 가기로 한 사람들의 일행 목록도 고친다
    for (const id of others) {
      const o = w.chars[id]
      if (o === f) continue
      if (o.activity?.role === 'target' && o.activity.partner === c.id) o.activity.crew = all.filter((x) => x !== id)
    }
    cancel(f, true)
    begin(f, { ...act, partner: c.id, crew: all.filter((x) => x !== f.id), role: 'target', path: undefined, meet: undefined })
  }
  function startCrew(c, act, def) {
    const crew = rng.pick(crewOptions(w, c, def))
    const others = crew.filter((id) => id !== c.id)
    if (!others.length) return
    for (const id of others) {
      joinOuting(c, act, w.chars[id])
      w.say(w.chars[id], 'follow_out', { target: c.short, _to: c.id }, 0.5)
    }
    w.log({ kind: 'outing', importance: 1, actors: [c.id, ...others], key: `crew_${act.id}`,
      text: `{name}이(가) ${others.map((id) => w.chars[id].short).join(', ')}와(과) 같이 ${act.label}`, tokens: { name: c.short } })
  }

  /**
   * 나가면서 같이 가자고 조르기 (relations inviteOutChance: 모모 → 산크레드).
   * 받는 쪽은 acceptInviteChance 확률로 따라나서고, 아니면 거절한다
   */
  function tryInviteOut(c, act) {
    for (const r of w.data.characters.relations ?? []) {
      if (r.from !== c.id || !r.inviteOutChance) continue
      const f = w.chars[r.to]
      if (!f || crewOf(act).includes(f.id) || !canJoinCrew(w, f, c) || !staysHome(w, [c.id, ...crewOf(act), f.id])) continue
      if (!rng.chance(r.inviteOutChance)) continue
      const back = (w.data.characters.relations ?? []).find((x) => x.from === f.id && x.to === c.id)
      // 오늘 하기로 마음먹은 일(린 편지 등)이 있으면 잘 안 따라간다
      const busy = hasPlan(w, f) ? 0.3 : 1
      const yes = rng.chance((back?.acceptInviteChance ?? 0.5) * busy)
      w.say(c, 'invite_out', { target: f.short, _to: f.id, item: act.label }, 1)
      w.stat(c, yes ? 'invitesAccepted' : 'invitesRefused')
      if (yes) {
        joinOuting(c, act, f)
        w.log({ kind: 'outing', importance: 2, actors: [c.id, f.id], intensity: 1.5, key: 'invite_accept',
          text: `{name}이(가) 같이 가자고 조르자 {target}이(가) 못 이기는 척 따라나선다 (${act.label})`, tokens: { name: c.short, target: f.short } })
        w.say(f, 'invite_accept', { target: c.short, _to: c.id }, 1)
      } else {
        w.log({ kind: 'refuse', importance: 2, actors: [c.id, f.id], intensity: 1, key: 'invite_refuse',
          text: `{name}이(가) 같이 가자고 졸랐지만 {target}은(는) 이번엔 거절했다 (${act.label})`, tokens: { name: c.short, target: f.short } })
        w.say(f, 'invite_refuse', { target: c.short, _to: c.id }, 1)
        w.emote(c, 'gloom', { minutes: 6 })
      }
    }
  }

  // ─── 바깥 장소 ───
  const SPOTS = w.data.places.spots ?? []
  const DEFAULT_SPOT = SPOTS.find((s) => s.default)?.id ?? SPOTS[0]?.id ?? null
  /** 외출 행동이 가는 장소. spot 이 배열이면 그중 하나 */
  function pickSpot(def) {
    const sp = def.spot
    if (Array.isArray(sp)) return sp.length ? rng.pick(sp) : DEFAULT_SPOT
    return sp ?? DEFAULT_SPOT
  }
  /** 지금 어디 있나: 집이면 'home', 밖이면 장소 id */
  w.whereIs = (c) => (c.node === OUTSIDE ? c.activity?.spot ?? DEFAULT_SPOT : 'home')
  w.spots = SPOTS

  // ─── 바깥 인물 (places.json npcs) ───
  const NPCS = w.data.places.npcs ?? []
  w.npcs = NPCS
  w.spotNpcs = {} // { 장소: { ids, until } } 그 장소에 지금 와 있는 인물. 누가 다녀갈 때마다 정한다
  const npcCanBe = (n, spot) => n.spots === 'any' || (n.spots ?? []).includes(spot)
  /** 장소에 와 있는 인물. 이미 누가 와서 정해 둔 게 있으면 그대로 (같이 간 두 사람이 같은 사람을 본다) */
  function npcsAt(spot, until) {
    const cur = w.spotNpcs[spot]
    if (cur && cur.until > w.time) { cur.until = Math.max(cur.until, until); return cur.ids }
    const ids = NPCS.filter((n) => npcCanBe(n, spot) && rng.chance(n.chance ?? 0.5)).map((n) => n.id)
    w.spotNpcs[spot] = { ids, until }
    return ids
  }
  /** 바깥에서 인물과 마주쳐 한마디씩 */
  function meetNpc(c) {
    const a = c.activity
    a.meet.done = true
    const n = NPCS.find((x) => x.id === a.meet.npc)
    const here = w.spotNpcs[a.spot]
    if (!n || !here?.ids.includes(n.id)) return
    const spot = SPOTS.find((x) => x.id === a.spot)
    const partner = a.partner ? w.chars[a.partner] : null
    const text = pickLine(w.data.lines, rng, `npc_${n.id}`, n.id, { name: n.short, target: c.short }, c.id)
    const gesture = text?.match(/^\((.+)\)$/)
    const speech = text ? { speaker: n.id, npc: true, text: gesture ? gesture[1] : text, style: gesture ? 'gesture' : 'say' } : null
    w.stat(c, 'npcMeets')
    const npcMet = (w.stats.chars[c.id].npcMet ??= {})
    npcMet[n.id] = (npcMet[n.id] ?? 0) + 1
    w.log({ kind: 'npc', importance: 2, actors: [c.id, ...crewOf(a)], intensity: 1.5, key: `npc_${n.id}`,
      rareKey: `npc:${c.id}:${n.id}`, speech,
      text: `{name}이(가) ${spot?.label ?? '밖'}에서 {target}을(를) 만났다`, tokens: { name: partner ? `${c.short}와(과) ${withWhom(a)}` : c.short, target: n.short } })
    // 대꾸: "khice>estinien" 처럼 인물별 대사가 있으면 그것, 없으면 캐릭터 기본
    if (rng.chance(0.8)) {
      const reply = pickLine(w.data.lines, rng, 'npc_meet_reply', c.id, { name: c.short, target: n.short }, n.id)
      if (reply) w.speak(c, reply)
    }
  }

  // ─── 새벽의 혈맹 쪽지 (data/notes.json) ───
  const NOTES = w.data.notes?.notes ?? []
  const [noteMinDays, noteMaxDays] = w.data.notes?.everyDays ?? [3, 7]
  const [noteFromH, noteToH] = w.data.notes?.hours ?? [10, 17]
  w.inbox = [] // 받은 쪽지 { id, from, to, text, tick, readBy }
  w.noteNext = null // 다음 쪽지가 오는 시각 (분)
  const npcShort = (id) => NPCS.find((n) => n.id === id)?.short ?? id
  /** 하루 시작에: 다음 쪽지 날짜가 안 정해졌으면 정한다 */
  function scheduleNote(day) {
    if (!NOTES.length || w.noteNext != null) return
    // day 일째는 (day-1)*MIN_PER_DAY 에 시작한다 → day+k 일째 낮
    const d = day + rng.int(noteMinDays, noteMaxDays)
    w.noteNext = (d - 1) * MIN_PER_DAY + rng.int(noteFromH * 60, noteToH * 60)
  }
  /** 쪽지 도착. 최근에 온 쪽지는 피해서 고른다 */
  function deliverNote() {
    w.noteNext = null
    scheduleNote(timeInfo(w.time).day) // 다음 쪽지는 받은 날부터 everyDays 뒤
    const recent = new Set(w.inbox.slice(-Math.floor(NOTES.length / 2)).map((n) => n.id))
    const pool = NOTES.filter((n) => !recent.has(n.id))
    const note = rng.weighted(pool.length ? pool : NOTES, (n) => n.weight ?? 1)
    const item = { id: note.id, from: note.from, to: note.to, text: note.text, tick: w.time, readBy: [] }
    w.inbox.push(item)
    if (w.inbox.length > 60) w.inbox.splice(0, w.inbox.length - 60)
    w.stats.notes = (w.stats.notes ?? 0) + 1
    const toChars = note.to === 'all' ? w.list : [w.chars[note.to]].filter(Boolean)
    w.log({ kind: 'note', importance: 3, actors: toChars.map((c) => c.id), intensity: 2, key: `note_${note.id}`,
      speech: { speaker: note.from, npc: true, text: note.text, style: 'note' },
      text: note.to === 'all' ? '{name}에게서 모두에게 쪽지가 왔다' : '{name}에게서 {target}에게 쪽지가 왔다',
      tokens: { name: npcShort(note.from), target: toChars[0]?.short ?? '' } })
  }
  /** 집에 있고 깨어 있으면 안 읽은 쪽지를 읽는다 */
  function readNotes(c) {
    if (!w.inbox.length || !w.isHome(c) || w.isAsleep(c)) return
    const item = w.inbox.find((n) => (n.to === 'all' || n.to === c.id) && !n.readBy.includes(c.id))
    if (!item) return
    item.readBy.push(c.id)
    addNeeds(c, { 즐거움: 6, 교류: 6 })
    w.stat(c, 'notesRead')
    const sender = npcShort(item.from)
    w.log({ kind: 'note_read', importance: 1, actors: [c.id], text: `{name}이(가) {target}의 쪽지를 읽는다`, tokens: { name: c.short, target: sender } })
    if (rng.chance(0.8)) {
      const line = pickLine(w.data.lines, rng, 'note_read', c.id, { name: c.short, target: sender }, item.from)
      if (line) w.speak(c, line)
    }
  }

  /** f 가 c 의 외출을 따라나설 확률 (characters.json relations 의 followOutChance) */
  function followChance(f, c) {
    return (w.data.characters.relations ?? []).find((r) => r.from === f.id && r.to === c.id)?.followOutChance ?? 0
  }

  /**
   * 혼자 나가려는 c 를 따라나설 사람이 있으면 같이 간다 (예: 키체가 나가면 테이가 따라감).
   * 따라가는 쪽은 하던 일을 접는다. 잠들었거나 못 멈추는 일 중이면 안 따라간다
   */
  function tryFollowOut(c, act) {
    for (const f of w.list) {
      if (f === c) continue
      const chance = followChance(f, c)
      if (!chance) continue
      if (!w.isHome(f) || w.isAsleep(f) || f.activity?.kind === 'sleep') continue
      // 막 끝난 c 와의 상호작용(같은 틱에 c 가 먼저 끝냄)은 붙잡지 않는다. 다른 사람과 하던 일은 끊지 않는다
      if (f.activity && f.activity.interruptible === false && f.activity.partner !== c.id) continue
      if (!rng.chance(chance)) continue
      const returnAt = w.time + 10 + act.duration
      Object.assign(act, { partner: f.id, role: 'initiator', returnAt })
      cancel(f, true)
      begin(f, { ...act, partner: c.id, role: 'target', returnAt, path: undefined })
      w.stat(f, 'follows')
      w.log({ kind: 'outing', importance: 1, actors: [f.id, c.id], key: `follow_${act.id}`,
        text: `{name}이(가) {target}을(를) 따라나선다`, tokens: { name: f.short, target: c.short } })
      w.say(f, 'follow_out', { target: c.short, _to: c.id }, 0.7)
      return
    }
  }

  const JOIN_SLEEP_CD = 'join_sleep'
  const JOIN_SLEEP_COOLDOWN = 30

  /** 졸려서 잘 생각이 있는가: 밤잠 시간대이거나 기력이 낮다 */
  const sleepy = (c) => isNightFor(c.def, timeInfo(w.time).hour) || c.needs.기력 < 30

  /**
   * 자러 갈 때 짝꿍이 집에 깨어 있으면 같이 눕는다 (하던 일은 그만둔다).
   * 짝꿍도 졸리면 무조건, 아니면 joinChance 확률로
   */
  function trySleepTogether(c) {
    for (const idef of w.interactions.values()) {
      if (!idef.sleep || !idef.joinChance || !idef.pair?.includes(c.id)) continue
      const t = w.chars[idef.pair.find((id) => id !== c.id)]
      const chance = t && sleepy(t) ? 1 : idef.joinChance[t?.id] ?? 0
      if (!t || !w.isHome(t) || w.isAsleep(t) || t.activity?.kind === 'sleep') continue
      if (!rng.chance(chance)) continue
      startInteraction(c, t, idef, false)
      return true
    }
    return false
  }

  /**
   * joinChance 가 1 인 쪽(꼭 따라 눕는 쪽): 짝꿍이 자러 가는 중이거나, 내가 깨어 있는 동안 잠들었으면
   * 하던 일을 멈추고 옆에 눕는다. 집에 막 돌아왔을 때처럼 trySleepTogether 가 놓친 경우를 메운다.
   * 급한 욕구(배고픔 등)가 있으면 먼저 그걸 채우러 간다: 같이 자기는 그 욕구를 못 채워서
   * checkCritical 이 매 분 끊고 여기서 다시 눕히는 반복이 생겼다. 같이 자다 끊긴 직후에도 잠깐 쉰다
   */
  function mustJoinSleep(c, critical) {
    if (critical || !w.isHome(c) || c.activity?.kind === 'sleep') return false
    // 급한 욕구를 채우는 중(간식 먹으러 가는 중 등)이면 checkCritical 이 null 을 주므로 따로 본다
    if (NEEDS.some((n) => n !== '기력' && c.needs[n] <= 10 && !w.quirkAny(c, 'ignoreCritical', n))) return false
    if (c.cooldowns[JOIN_SLEEP_CD] > w.time) return false
    for (const idef of w.interactions.values()) {
      if (!idef.sleep || !(idef.joinChance?.[c.id] >= 1) || !idef.pair?.includes(c.id)) continue
      const t = w.chars[idef.pair.find((id) => id !== c.id)]
      const ta = t?.activity
      if (!t || !w.isHome(t) || ta?.kind !== 'sleep') continue
      if (ta.phase === 'do' && (c.lastWake ?? -Infinity) >= ta.startTick) continue // 먼저 깬 거면 다시 재우지 않는다
      cancel(c, true)
      begin(c, { kind: 'sleep', id: 'sleep', label: idef.label, icon: idef.icon ?? 'zzz', tags: ['잠'], phase: 'walk',
        dest: c.def.room, object: resolveObject(c.def.room, 'bed'), interruptible: false, partner: t.id, quiet: true })
      w.stat(c, 'sleepJoins')
      w.log({ kind: 'sleep', importance: 1, actors: [c.id, t.id], key: 'sleep_together_start',
        text: `{name}이(가) 하던 걸 멈추고 {target} 옆에 누우러 간다`, tokens: { name: c.short, target: t.short } })
      return true
    }
    return false
  }

  function startApproach(c, target, idef) {
    begin(c, {
      kind: 'approach', id: idef.id, label: `${target.short}에게 가는 중`, icon: null, tags: [],
      phase: 'walk', dest: target.node, object: null, interruptible: true,
      target: target.id, interaction: idef.id, retries: 0,
    })
  }

  function effectiveEffects(def, outcome) {
    const eff = { ...(def.effects ?? {}) }
    if (outcome) {
      const mul = social.RESULT_EFFECT_MUL[outcome]
      for (const k of Object.keys(eff)) if (eff[k] > 0) eff[k] *= mul
      if (outcome === 'fight') eff.즐거움 = (eff.즐거움 ?? 0) - 10
    }
    return eff
  }

  function arrive(c) {
    const a = c.activity
    if (a.kind === 'approach') return meet(c)
    if (a.goesOut) {
      c.prevNode = c.node
      c.node = OUTSIDE
      a.phase = 'out'
      a.goesOut = false
      a.startTick = w.time
      a.endTick = a.returnAt ?? w.time + a.duration
      const def = w.actions.get(a.id) ?? w.interactions.get(a.id)
      a.perMin = perMinOf(effectiveEffects(def, a.outcome), a.endTick - w.time)
      const npcIds = npcsAt(a.spot, a.endTick)
      if (npcIds.length && (!a.partner || a.role === 'initiator')) {
        const at = w.time + rng.int(5, 20)
        if (at < a.endTick) a.meet = { npc: rng.pick(npcIds), at, done: false }
      }
      w.stat(c, 'outings')
      const ob = (w.stats.chars[c.id].outingsBy ??= {})
      ob[a.id] = (ob[a.id] ?? 0) + 1
      if (!a.partner || a.role === 'initiator') {
        const who = a.partner ? `{name}이(가) ${withWhom(a)}와(과) 함께` : '{name}이(가)'
        const spot = SPOTS.find((x) => x.id === a.spot)
        w.log({ kind: 'outing', importance: 2, actors: [c.id, ...crewOf(a)], intensity: 1,
          key: a.id, text: `${who} ${spot ? `${spot.label}(으)로` : '밖으로'} 나갔다 (${a.label})`, tokens: { name: c.short } })
      }
      return
    }
    a.phase = 'do'
    a.startTick = w.time
    if (a.kind === 'sleep') {
      stowCarrying(c)
      a.endTick = a.wakeAt ?? wakeTickFor(c)
      const def = w.actions.get('sleep') ?? w.actions.get(a.id)
      a.perMin = def?.effectsPerMin ?? { 기력: 0.28 }
      if (!a.quiet) {
        w.log({ kind: 'sleep', importance: 1, actors: [c.id], key: 'sleep',
          text: w.actions.get(a.id)?.log ?? '{name}이(가) 잠자리에 든다', tokens: { name: c.short } })
      }
      recordStart(c, a)
      return
    }
    a.endTick = w.time + a.duration
    if (a.kind === 'action') {
      const def = w.actions.get(a.id)
      a.perMin = def.effectsPerMin ?? perMinOf(def.effects, a.duration)
      const sig = (c.def.signature ?? []).includes(def.id)
      if (a.host) {
        // 모임에 온 사람: 기록은 모임을 연 사람 쪽에 한 줄로 남겼으니 말만 가끔
        const h = w.chars[a.host]
        w.say(c, def.lines, { target: h.short, _to: h.id }, 0.45)
      } else {
        const craft = craftOf(c, def)
        w.log({ kind: 'action', importance: def.gather || sig ? 2 : 1, actors: [c.id], intensity: sig || def.gather ? 0.5 : 0, key: def.lines ?? def.id,
          rareKey: `${c.id}:${def.id}`, text: def.log ?? `{name} — ${def.label}`, tokens: { name: c.short, item: craft?.label ?? def.label } })
        w.say(c, def.lines, craft ? { item: craft.label } : {}, def.gather ? 0.7 : 0.3)
        if (def.gather) startGathering(c, def, a)
      }
    } else if (a.kind === 'interaction') {
      const idef = w.interactions.get(a.id)
      a.perMin = perMinOf(effectiveEffects(idef, a.outcome), a.duration)
      recordStart(c, a)
      tryOpening(c)
      return
    } else if (a.kind === 'react') {
      const ev = w.eventList.find((e) => e.id === a.id)
      a.perMin = perMinOf(ev?.react?.effects ?? { 즐거움: 8 }, a.duration)
      w.say(c, ev?.react?.lines ?? `${ev?.lines}_react`, {}, 0.6)
      if (ev?.react?.emote) w.emote(c, ev.react.emote, { minutes: 8 })
    } else if (a.kind === 'check') {
      a.perMin = {}
    }
    recordStart(c, a)
  }

  // ─── 모임 (gather): 한 사람이 시작하면 집에 있는 사람들이 모여든다 ───
  /**
   * def.gather = { join: 모여든 사람이 하는 triggerOnly 행동 id, chance: { default, 캐릭터: 확률 }, min, feeds }.
   * min 명 이상이 와야 하는 모임은 운이 나빠 덜 모이면 제일 올 법한 사람이 채운다 (보드게임은 혼자 못 한다)
   */
  function startGathering(c, def, a) {
    const g = def.gather
    const jdef = w.actions.get(g.join)
    if (!jdef) return
    const pool = gatherJoiners(w, c, def)
    const chanceOf = (o) => g.chance?.[o.id] ?? g.chance?.default ?? 0.7
    let joiners = pool.filter((o) => rng.chance(chanceOf(o)))
    if (joiners.length < (g.min ?? 0) && pool.length) {
      const rest = pool.filter((o) => !joiners.includes(o)).sort((x, y) => chanceOf(y) - chanceOf(x))
      joiners = joiners.concat(rest.slice(0, (g.min ?? 0) - joiners.length))
    }
    w.stat(c, 'gatherings')
    if (!joiners.length) return
    a.crew = joiners.map((o) => o.id)
    const left = Math.max(10, a.endTick - w.time)
    for (const o of joiners) {
      cancel(o, true)
      w.stat(o, 'gatherJoins')
      begin(o, {
        kind: 'action', id: jdef.id, label: jdef.label, icon: jdef.icon ?? def.icon ?? null, tags: jdef.tags ?? [],
        phase: 'walk', dest: c.node, object: resolveObject(c.node, jdef.object ?? def.object), interruptible: jdef.interruptible ?? true,
        duration: left, perMin: null, startTick: null, endTick: null, host: c.id, noDisturb: true,
      })
    }
    // 오늘은 이 모임을 다시 열지 않는다 (누가 열든). 이 모임으로 이어지는 행동(저녁 차리기)도 같이 쉰다
    const until = w.time + (g.everyoneCooldown ?? 720)
    const linked = [def.id, ...[...w.actions.values()].filter((d) => d.then?.id === def.id && d.triggerOnly !== true && d.then.chance >= 1).map((d) => d.id)]
    for (const o of w.list) for (const id of linked) o.cooldowns[id] = Math.max(o.cooldowns[id] ?? 0, until)
    w.log({ kind: 'gather', importance: 2, actors: [c.id, ...a.crew], intensity: 1.5, key: `gather_${def.id}`,
      text: jdef.log ?? '{item}이(가) {name} 곁으로 모여든다', tokens: { name: c.short, item: joiners.map((o) => o.short).join(', ') } })
    talk.recordEpisode(w, 'gather', [c, ...joiners], { item: def.id, label: def.label })
  }

  /** 행동이 끝난 뒤 이어지는 행동 (def.then = { id, chance, time }): 요리를 마치면 저녁 식탁에 모이기 */
  function maybeThen(c, def) {
    const t = def.then
    const next = t && w.actions.get(t.id)
    if (!next || !w.isHome(c)) return false
    if (t.time && !t.time.includes(timeInfo(w.time).slot)) return false
    if (c.cooldowns[next.id] > w.time) return false // 오늘 이미 다 같이 먹었다
    if (next.gather?.min && gatherJoiners(w, c, next).length < next.gather.min) return false
    if (!rng.chance(t.chance ?? 1)) return false
    begin(c, activityFromAction(c, next, resolveDest(w, c, next.place) ?? c.node))
    return true
  }

  /**
   * 사 온 음식을 든 채로 잠들지 않게 한다. 배가 고프면 조금 먹고, 나머지는 부엌에 넣어 둔다.
   * 같이 자기·옆에 눕기·밤잠 시작 등 모든 잠은 arrive() 를 거치므로 여기 한 곳에서 처리한다.
   */
  function stowCarrying(c) {
    if (!c.carrying) return
    const item = c.carrying
    c.carrying = null
    if (item !== 'food') return
    const hungry = c.needs.배부름 < 60
    if (hungry) addNeeds(c, { 배부름: 20 })
    w.log({ kind: 'action', importance: 1, actors: [c.id], key: 'stow_food',
      text: hungry ? '{name}이(가) 사 온 음식을 조금 먹고 나머지는 부엌에 넣어 둔다' : '{name}이(가) 사 온 음식을 부엌에 넣어 둔다',
      tokens: { name: c.short } })
  }

  function perMinOf(effects, duration) {
    const out = {}
    for (const [k, v] of Object.entries(effects ?? {})) out[k] = v / Math.max(1, duration)
    return out
  }

  function recordStart(c, a) {
    if (a.kind === 'action' || a.kind === 'sleep' || a.kind === 'interaction') {
      c.history.push(a.id)
      if (c.history.length > 5) c.history.shift()
    }
    if (a.kind === 'action' || a.kind === 'sleep') w.quirk(c, 'onActionStart', a)
    const s = w.stats.chars[c.id]
    s.actionCount[a.id] = (s.actionCount[a.id] ?? 0) + 1
    // 오늘 몇 번 했는지 (같은 걸 하루에 여러 번 하면 점점 덜 고른다 — brain.js repeatMul)
    const day = timeInfo(w.time).day
    if (c.today?.day !== day) c.today = { day, counts: {} }
    c.today.counts[a.id] = (c.today.counts[a.id] ?? 0) + 1
  }

  // ─── 상호작용 ───
  function meet(c) {
    const a = c.activity
    const t = w.chars[a.target]
    const idef = w.interactions.get(a.interaction)
    if (!idef || !w.isHome(t) || w.isAsleep(t) || t.activity?.kind === 'approach') { c.activity = null; return }
    // 다가가는 사이 다른 사람들이 먼저 나갔으면 같이 나가자는 건 접는다 (무대가 비지 않게)
    if (idef.outside && w.outsideCount() > 0) { c.activity = null; return }
    if (t.node !== c.node || t.path.length > 0) {
      if (a.retries++ < 2) { a.dest = t.path.length ? t.path[t.path.length - 1] : t.node; walkTo(c, a.dest); if (c.path.length) return }
      if (t.node !== c.node) { c.activity = null; return }
    }
    if (t.activity?.kind === 'interaction' || t.activity?.noDisturb) {
      // 이미 다른 사람과 뭔가 하는 중이거나 모임 중 → 그냥 돌아선다
      c.activity = null
      return
    }
    const answer = social.rollAccept(w, c, t, idef)
    if (answer === 'refuse') {
      social.applyRefusal(w, c, t)
      talk.recordEpisode(w, 'refused', [c, t], { item: idef.id, label: idef.label })
      bump(c, t, 'refused')
      const lk = idef.lines?.refuse
      w.log({ kind: 'refuse', importance: 2, actors: [c.id, t.id], intensity: 1.5, key: lk, rareKey: `${c.id}>${t.id}:refuse`,
        text: idef.log?.refuse ?? `{target}이(가) {name}의 '${idef.label}'을(를) 거절했다`, tokens: { name: c.short, target: t.short } })
      w.say(t, lk, { target: c.short, _to: c.id }, 0.7)
      c.cooldowns[idef.id] = w.time + 60
      c.activity = null
      return
    }
    startInteraction(c, t, idef, answer === 'half')
  }

  function bump(c, t, key) {
    const si = w.stats.chars[c.id].initiated
    const sr = w.stats.chars[t.id].received
    si[t.id] ??= {}; sr[c.id] ??= {}
    si[t.id][key] = (si[t.id][key] ?? 0) + 1
    sr[c.id][key] = (sr[c.id][key] ?? 0) + 1
  }

  /** 주는 사람 가중치로 선물 고르기. 목록이 없으면 null */
  function pickGift(c) {
    const items = w.data.gifts?.items ?? []
    if (!items.length) return null
    return w.rng.weighted(items, (g) => g.givers?.[c.id] ?? 0.2)
  }

  function startInteraction(c, t, idef, half) {
    const outcome = social.rollOutcome(w, c, t, idef, half)
    social.applyOutcome(w, c, t, idef, outcome)
    bump(c, t, outcome)
    if (half) bump(c, t, 'half')
    const kinds = w.stats.chars[c.id].initiatedKinds
    kinds[idef.id] = (kinds[idef.id] ?? 0) + 1
    if (idef.cooldown) c.cooldowns[idef.id] = w.time + idef.cooldown
    const intensity = { great: 2.5, good: 1.5, awkward: 1, fight: 3 }[outcome]
    // 선물이면 주는 사람 취향대로 물건을 하나 고른다 (말풍선·기록에 픽셀 아이콘으로 보인다)
    const gift = (idef.tags ?? []).includes('선물') ? pickGift(c) : null
    // targetJosa: 한쪽이 상대에게 하는 행동은 '에게'·'을(를)' (기본 '와(과)'), 빈 문자열이면 라벨에 이미 상대가 들어 있어 생략
    const josa = idef.targetJosa ?? '와(과)'
    const who = josa === '' ? '' : `{target}${josa} `
    const resultText = idef.log?.[outcome] ?? `{name}이(가) ${who}${idef.label} — ${social.RESULT_LABEL[outcome]}${half ? ' (건성으로)' : ''}`
    // 기록 한 줄과 첫 대사는 두 사람이 활동 장소에 도착한 뒤에 (opening). 말하고 나서 걸어가면 어색하다
    const opening = {
      log: { kind: 'interaction', importance: outcome === 'fight' || outcome === 'great' ? 3 : 2, actors: [c.id, t.id], intensity,
        key: idef.id, outcome, rareKey: `${c.id}>${t.id}:${idef.id}`, text: resultText, tokens: { name: c.short, target: t.short, item: gift?.label ?? '선물' },
        gift: gift?.id ?? null },
    }
    const seen = talk.witnesses(w, c, t)
    if (outcome === 'fight') talk.recordEpisode(w, 'fight', [c, t], { item: idef.id, label: idef.label, knownBy: seen })
    if (outcome === 'great') talk.recordEpisode(w, 'great', [c, t], { item: idef.id, label: idef.label, knownBy: seen })
    // 처음 받는 종류만 받은 사람 모음에 남긴다 (같은 선물을 또 받아도 늘지 않는다)
    if (gift && outcome !== 'fight' && !t.giftsGot.some((g) => g.id === gift.id)) {
      t.giftsGot.push({ id: gift.id, from: c.id, day: timeInfo(w.time).day })
    }
    if ((idef.tags ?? []).includes('선물') && outcome !== 'fight') talk.recordEpisode(w, 'gift', [c, t], { item: idef.id, label: gift?.label ?? idef.label, gift: gift?.id ?? null, knownBy: seen })
    // 조건이 맞는 대화가 있으면 여러 턴으로 주고받고, 없으면 한 줄씩
    const conv = talk.pickConversation(w, c, t, idef, outcome, timeInfo(w.time).slot)
    if (conv) opening.conv = { id: conv.conv.id, a: conv.a.id, b: conv.b.id, ep: conv.episode?.id ?? null } // 걷는 사이 기억 목록이 밀려도 같은 기억을 찾게 id 로
    else {
      const lk = idef.lines ?? {}
      opening.lines = { start: lk.start ?? null, res: (outcome === 'great' ? lk.good : lk[outcome]) ?? null, item: gift?.label ?? '선물' }
    }
    // 같이 자기·같이 나가기는 그 자리에서 바로 (자러 가는 길·현관까지 말없이 가는 게 더 어색하다)
    if (idef.sleep || idef.outside) playOpening(c, t, opening)
    w.quirk(c, 'onInteraction', { other: t, role: 'initiator', interaction: idef, outcome })
    w.quirk(t, 'onInteraction', { other: c, role: 'target', interaction: idef, outcome })
    if (idef.consumesCarrying) c.carrying = null

    cancel(t, true)
    const dur = durationOf(rng, idef.duration)
    if (idef.sleep) {
      const wakeC = wakeTickFor(c)
      const wakeT = wakeTickFor(t)
      for (const [x, wk] of [[c, wakeC], [t, wakeT]]) {
        begin(x, { kind: 'sleep', id: 'sleep', label: idef.label, icon: idef.icon ?? 'zzz', tags: ['잠'], phase: 'walk',
          dest: x.def.room, object: resolveObject(x.def.room, 'bed'), interruptible: false, wakeAt: wk, partner: x === c ? t.id : c.id, quiet: true })
      }
      return
    }
    const place = idef.outside ? ENTRANCE : idef.place ?? c.node
    const returnAt = idef.outside ? w.time + 10 + dur : null
    const spot = idef.outside ? pickSpot(idef) : undefined
    for (const [x, role] of [[c, 'initiator'], [t, 'target']]) {
      begin(x, {
        kind: idef.outside ? 'action' : 'interaction', id: idef.id, label: idef.label, icon: idef.icon ?? null, tags: idef.tags ?? [],
        phase: 'walk', dest: place, object: resolveObject(place, idef.object), interruptible: false,
        goesOut: !!idef.outside, spot, returnAt, duration: dur, partner: role === 'initiator' ? t.id : c.id, role, outcome,
        interaction: idef.id, gift: gift?.id ?? null,
        ...(role === 'initiator' && !idef.outside ? { opening } : {}),
      })
      if (idef.outside) x.activity.perMin = null
    }
    tryOpening(c)
  }

  /** 상호작용의 기록 한 줄 + 첫 대사 (또는 여러 턴 대화) */
  function playOpening(c, t, op) {
    w.log(op.log)
    if (op.conv) {
      const conv = talk.conversationsOf(w.data).list.find((x) => x.id === op.conv.id)
      const a = w.chars[op.conv.a], b = w.chars[op.conv.b]
      if (conv && a && b) talk.startConversation(w, { conv, a, b, episode: op.conv.ep != null ? w.episodes.find((e) => e.id === op.conv.ep) ?? null : null }, { slot: timeInfo(w.time).slot })
    } else if (op.lines) {
      const { start, res, item } = op.lines
      w.say(c, start, { target: t.short, item, _to: t.id }, 0.6)
      w.say(t, res, { target: c.short, item, _to: c.id }, 0.5)
    }
  }

  /** 상호작용하는 두 사람이 다 장소에 도착했으면 미뤄 둔 첫마디를 꺼낸다 */
  function tryOpening(x) {
    const a = x.activity
    if (a?.kind !== 'interaction') return
    const c = a.role === 'initiator' ? x : w.chars[a.partner]
    const ca = c?.activity
    if (!ca?.opening || ca.kind !== 'interaction') return
    const t = w.chars[ca.partner]
    const ta = t?.activity
    if (ca.phase !== 'do' || ta?.kind !== 'interaction' || ta.partner !== c.id || ta.phase !== 'do') return
    const op = ca.opening
    delete ca.opening
    playOpening(c, t, op)
  }

  /** 활동 중단. silent면 로그를 남기지 않는다 */
  function cancel(c, silent = false) {
    const a = c.activity
    if (!a) return
    c.activity = null
    // 같이 자다 끊겼으면 바로 다시 따라 눕지 않는다 (눕기 ↔ 멈추기 반복 방지)
    if (a.kind === 'sleep' && a.partner) c.cooldowns[JOIN_SLEEP_CD] = w.time + JOIN_SLEEP_COOLDOWN
    if (a.kind === 'interaction' && a.partner) {
      setApart(c, a.partner) // 중간에 끊겨도 마친 것처럼 잠깐 각자
      const p = w.chars[a.partner]
      if (p.activity?.kind === 'interaction' && p.activity.partner === c.id) p.activity = null
    }
    if (a.kind === 'action' && a.phase === 'do' && w.actions.get(a.id)?.multiDay) addProgress(c, w.actions.get(a.id), a) // 하다 만 만큼도 이어서 만든다
    if (!silent && a.phase === 'do') {
      w.log({ kind: 'interrupt', importance: 1, actors: [c.id], text: `{name}이(가) ${a.label}을(를) 멈춘다`, tokens: { name: c.short } })
    }
  }
  w.cancel = cancel

  // 사건 반응
  w.startReaction = (c, ev, order) => {
    cancel(c, true)
    begin(c, {
      kind: 'react', id: ev.id, label: `${ev.label} 살펴보기`, icon: ev.icon ?? 'exclaim', tags: ev.react?.tags ?? [],
      phase: 'walk', dest: ev.place ?? c.node, object: resolveObject(ev.place, ev.object), interruptible: true,
      duration: durationOf(rng, ev.react?.duration ?? [5, 15]),
    })
    w.log({ kind: 'react', importance: order === 0 ? 2 : 1, actors: [c.id], intensity: order === 0 ? 1 : 0.5, rareKey: `react:${c.id}`,
      text: order === 0 ? `{name}이(가) 가장 먼저 반응한다 (${ev.label})` : `{name}도 ${ev.label} 쪽으로 간다`, tokens: { name: c.short } })
  }

  // 다친 사람이 생기면 보호자 특성 발동
  w.injury = (victim) => {
    for (const o of w.list) if (o !== victim) w.quirk(o, 'onInjury', victim)
  }
  w.respondToInjury = (c, victim, interrupt) => {
    if (c.activity && !interrupt && c.activity.interruptible === false) return
    if (c.activity?.kind === 'interaction') return
    cancel(c, true)
    begin(c, {
      kind: 'check', id: 'check_on', label: `${victim.short} 살피러 가기`, icon: 'exclaim', tags: ['도움'],
      phase: 'walk', dest: victim.node, object: null, interruptible: false, duration: w.rng.int(5, 10), target: victim.id,
    })
  }

  function finishCheck(c, a) {
    const victim = w.chars[a.target]
    const idef = w.interactions.get('witness_fall')
    const partnerId = w.quirkParam(victim, 'falls_off_bed')?.partner
    const guard = partnerId && partnerId !== c.id && w.chars[partnerId]?.node === victim.node ? w.chars[partnerId] : null
    if (guard) {
      w.log({ kind: 'witness', importance: 2, actors: [c.id], intensity: 1.5, key: 'witness_fall_partner_there',
        text: `{name}이(가) 와 봤지만 ${guard.short}이(가) 옆에 있어서 그냥 돌아간다`, tokens: { name: c.short } })
      w.say(c, 'witness_fall_partner_there', { target: victim.short, _to: victim.id }, 0.6)
      return
    }
    if (idef) {
      const outcome = social.rollOutcome(w, c, victim, idef, false)
      social.applyOutcome(w, c, victim, idef, outcome)
      bump(c, victim, outcome)
      w.log({ kind: 'interaction', importance: 3, actors: [c.id, victim.id], intensity: 2.5, key: idef.id,
        text: idef.log?.good ?? `{name}이(가) 떨어진 {target}을(를) 살펴본다`, tokens: { name: c.short, target: victim.short } })
      w.say(c, idef.lines?.start, { target: victim.short, _to: victim.id }, 0.8)
    }
  }

  // ─── 활동 종료 ───
  const APART_MINUTES = 40
  function setApart(c, otherId) {
    const r = (w.data.characters.relations ?? []).find((x) => x.from === c.id && x.to === otherId)
    c.cooldowns[`apart:${otherId}`] = w.time + (r?.apartMinutes ?? APART_MINUTES)
  }
  // ─── 여러 날 걸려 만드는 것 (바느질) ───
  // crafts 가 있으면 다음에 만들 작품을 무게대로 하나 골라 두고, 다 만들면 종류별 개수를 하나 올린다.
  function craftOf(c, def) {
    if (!def.crafts?.length) return null
    c.crafts ??= { counts: {}, next: {} }
    let k = def.crafts.find((x) => x.id === c.crafts.next[def.id])
    if (!k) {
      k = w.rng.weighted(def.crafts, (x) => x.weight ?? 1)
      c.crafts.next[def.id] = k.id
    }
    return k
  }
  // 캐릭터 카드용: 만드는 사람에게만 { total, items: [{ id, label, unit, n }], making: { label, pct } | null }
  function craftsView(c) {
    const defs = [...w.actions.values()].filter((d) => d.crafts?.length && [].concat(d.owner ?? []).includes(c.id))
    if (!defs.length) return null
    const items = defs.flatMap((d) => d.crafts.map((k) => ({ id: k.id, label: k.label, unit: k.unit ?? '개', n: c.crafts?.counts?.[k.id] ?? 0 })))
    let making = null
    for (const d of defs) {
      const k = d.crafts.find((x) => x.id === c.crafts?.next?.[d.id])
      const live = c.activity?.kind === 'action' && c.activity.id === d.id && c.activity.phase === 'do' ? w.time - c.activity.startTick : 0
      const done = (c.progress[d.id] ?? 0) + live
      if (k && done > 0) making = { label: k.label, pct: Math.min(99, Math.round((done / k.goal) * 100)) }
    }
    return { total: items.reduce((t, x) => t + x.n, 0), items, making }
  }
  function addProgress(c, def, a) {
    c.progress[def.id] = (c.progress[def.id] ?? 0) + Math.max(0, w.time - a.startTick)
    const craft = craftOf(c, def)
    if (c.progress[def.id] < (craft?.goal ?? def.progressGoal ?? 600)) return
    c.progress[def.id] = 0
    let text = `{name}이(가) ${def.label}을(를) 마쳤다!`
    if (craft) {
      const n = (c.crafts.counts[craft.id] ?? 0) + 1
      c.crafts.counts[craft.id] = n
      delete c.crafts.next[def.id] // 다음 작품은 다음에 앉을 때 고른다
      if (craft.id === 'clothes') c.outfit = n // 옷차림 조건(outfitMin)은 지은 옷 수
      text = `{name}이(가) ${craft.label}을(를) 완성했다! (${craft.label} ${n}${craft.unit ?? '개'}째)`
    } else c.outfit += 1
    w.log({ kind: 'complete', importance: 3, actors: [c.id], intensity: 2.5, key: `${def.id}_done`, text, tokens: { name: c.short, item: craft?.label ?? def.label } })
    const doneKey = craft && w.data.lines[`${def.id}_done_${craft.id}`] ? `${def.id}_done_${craft.id}` : `${def.id}_done`
    w.say(c, doneKey, craft ? { item: craft.label } : {}, 1)
    if (def.episode) talk.recordEpisode(w, def.episode, [c], { item: craft ? `${def.id}:${craft.id}` : def.id, label: craft?.label ?? def.label, knownBy: talk.everyoneHome(w) }) // 「새 옷」 대화는 옷일 때만
  }

  function finish(c) {
    const a = c.activity
    c.activity = null
    c.lastTags = a.tags ?? []
    if (a.kind === 'sleep') {
      c.lastWake = w.time
      const s = w.stats.chars[c.id]
      if (!a.woken && w.time - a.startTick >= 240) s.wakeTimes.push(timeInfo(w.time).minuteOfDay) // 낮잠은 기상 통계에서 뺀다
      w.log({ kind: 'wake', importance: 1, actors: [c.id], key: 'wake', text: '{name}이(가) 일어났다', tokens: { name: c.short } })
      return
    }
    if (a.kind === 'check') return finishCheck(c, a)
    // 같이 하던 걸 마치면 그 짝과는 잠깐 각자 지낸다 (계속 붙어 다니지 않게). 짝마다 relations 의 apartMinutes
    if (a.kind === 'interaction' && a.partner) setApart(c, a.partner)
    if (a.kind === 'react') {
      const ev = w.eventList.find((e) => e.id === a.id)
      if (ev?.decor) finishDecor(w.decor, ev.decor)
      return
    }
    if (a.kind !== 'action') return
    const def = w.actions.get(a.id)
    if (!def) return
    if (def.multiDay) {
      addProgress(c, def, a)
    } else if (def.episode) {
      talk.recordEpisode(w, def.episode, [c], { item: def.id, label: def.label, knownBy: def.episode === 'letter' ? [] : talk.witnesses(w, c) })
    }
    if (def.placesDecor) {
      placeDecor(w.decor, def.placesDecor, w.time, [c.id])
      finishDecor(w.decor, def.placesDecor)
      w.decor[def.placesDecor].variant = w.cal.season === '겨울' ? 'holly' : 'wild'
    }
    if (def.requiresFlag) {
      c.flags[def.requiresFlag] = false
      if (def.id === 'write_letter_ryne') w.stat(c, 'letters')
    }
    if (def.cooldown) c.cooldowns[def.id] = w.time + def.cooldown
    if (def.then && !a.backToBed && maybeThen(c, def)) return
    // 한밤중에 깨서 부엌 다녀온 사람은 곧장 다시 자러 간다
    if (a.backToBed) {
      begin(c, { kind: 'sleep', id: 'sleep', label: '잠자기', icon: 'zzz', tags: ['잠'], phase: 'walk', dest: c.def.room,
        object: resolveObject(c.def.room, 'bed'), interruptible: false, quiet: true, nightWoke: true }) // 하룻밤에 한 번만 깬다
    }
  }

  function returnHome(c) {
    const a = c.activity
    c.activity = null
    c.prevNode = OUTSIDE
    c.node = ENTRANCE
    c.lastTags = a.tags ?? []
    const def = w.actions.get(a.id)
    const idef = w.interactions.get(a.id)
    if (def?.returnItem) c.carrying = def.returnItem
    if (def?.cooldown) c.cooldowns[def.id] = w.time + def.cooldown
    if (a.partner && a.role === 'target') return
    talk.recordEpisode(w, def?.episode ?? 'outing', [c, ...crewOf(a).map((id) => w.chars[id])], { item: a.id, label: a.label })
    // 들고 온 걸로 이어서 할 일 (꽃병에 꽂기, 버섯 요리, 생선 굽기). 확률이 있으면 빈손으로 올 수도 있다
    const after = def?.afterReturn ? w.actions.get(def.afterReturn) : null
    const got = after && rng.chance(def.afterReturnChance ?? 1)
    let key = (after && !got && def.returnLinesMiss) || (def?.returnLines ?? idef?.lines?.return ?? 'return_default')
    key = w.quirkChain(c, 'returnLines', key, a)
    const who = a.partner ? `{name}이(가) ${withWhom(a)}와(과) 함께` : '{name}이(가)'
    const item = def?.returnItem === 'food' ? ' 먹을 것을 잔뜩 들고' : ''
    w.log({ kind: 'return', importance: 2, actors: [c.id, ...crewOf(a)], intensity: 1, key,
      rareKey: `return:${c.id}:${a.id}`, text: `${who}${item} 돌아왔다`, tokens: { name: c.short } })
    w.say(c, key, a.partner ? { target: w.chars[a.partner].short, _to: a.partner } : {}, 1)
    if (got) begin(c, activityFromAction(c, after, resolveDest(w, c, after.place) ?? c.node))
  }

  // 한밤중에 깨서 잠깐 부엌에 다녀오기 (nightWake 행동). 혼자 자는 사람만, 하룻밤에 한 번까지
  const NIGHT_WAKE_DEF = [...w.actions.values()].find((d) => d.nightWake)
  function maybeNightWake(c, info) {
    const a = c.activity
    if (!NIGHT_WAKE_DEF || a?.kind !== 'sleep' || a.phase !== 'do' || a.partner || a.nightWoke) return
    // 부엌 가다가 사건(이상한 소리 등)에 불려 가 다시 누웠어도 같은 밤엔 또 깨지 않는다
    if (w.time - (c.flags.nightWokeAt ?? -Infinity) < 12 * 60) return
    if (info.slot !== '밤' || w.time - a.startTick < 90 || a.endTick - w.time < 90) return
    if (!rng.chance(NIGHT_WAKE_DEF.nightWake)) return
    a.nightWoke = true
    c.flags.nightWokeAt = w.time
    c.activity = null
    begin(c, { ...activityFromAction(c, NIGHT_WAKE_DEF, resolveDest(w, c, NIGHT_WAKE_DEF.place)), backToBed: true, noDisturb: true }) // 비몽사몽인 사람에게는 말 걸지 않는다 (끌려가면 다시 못 잔다)
  }

  // ─── 매 틱 ───
  function checkCritical(c) {
    if (c.node === OUTSIDE || w.headingOut(c)) return null
    for (const n of NEEDS) {
      if (c.needs[n] > 10) continue
      const a = c.activity
      if (a) {
        // 자는 중엔 외로움·심심함으로 깨지 않는다 (깨도 할 게 없어 다시 눕기 ↔ 멈추기를 1분마다 반복했다)
        if (a.kind === 'sleep' && n !== '배부름') continue
        const def = w.actions.get(a.id) ?? w.interactions.get(a.id)
        if (def && restoredNeeds(def).includes(n)) continue
        if (w.quirkAny(c, 'ignoreCritical', n)) continue
        cancel(c)
      }
      return n
    }
    return null
  }

  function decay(c) {
    const asleep = w.isAsleep(c)
    for (const n of NEEDS) {
      let r = baseDecay(c, n, asleep)
      if (n === '즐거움' && c.listening) r = 0
      r *= w.quirkMul(c, 'needDecayMul', n)
      c.needs[n] = clamp(c.needs[n] - r, 0, 100)
    }
    const a = c.activity
    if (a?.perMin && (a.phase === 'do' || a.phase === 'out')) addNeeds(c, a.perMin)
  }

  function applyListeners() {
    for (const c of w.list) c.listening = false
    for (const c of w.list) {
      const a = c.activity
      if (!a || a.phase !== 'do') continue
      const def = w.actions.get(a.id)
      const le = def?.listenerEffects ?? (a.kind === 'interaction' ? w.interactions.get(a.id)?.listenerEffects : null)
      if (!le) continue
      for (const o of w.occupants(c.node, c)) {
        if (w.isAsleep(o)) continue
        o.listening = true
        addNeeds(o, perMinOf(le, a.duration ?? 15))
      }
    }
  }

  function dayStart(day) {
    // 지난 하루의 일기
    if (day > 1) {
      const prev = w.logs.filter((e) => e.day === day - 1)
      const entry = buildDiary(w, day - 1, prev)
      w.diary.push(entry)
      w.requestDiary(entry)
    }
    w.diaryDay = newDiaryDay(w, day)
    // 오래 안 만난 사이는 친숙도가 천천히 준다
    for (const a of w.list) for (const b of w.list) {
      if (a === b) continue
      const r = w.relations[a.id][b.id]
      if (w.time - r.lastMet > 2 * MIN_PER_DAY) r.familiarity = Math.max(0, r.familiarity - 1)
    }
    for (const c of w.list) w.quirk(c, 'onDayStart')
    planMinionDay(w, day)
    scheduleNote(day)
  }

  function accumulateStats(info) {
    for (const c of w.list) {
      const s = w.stats.chars[c.id]
      const a = c.activity
      if (a && (a.phase === 'do' || a.phase === 'out')) {
        s.actionMinutes[a.id] = (s.actionMinutes[a.id] ?? 0) + 1
        for (const t of a.tags ?? []) s.tagMinutes[t] = (s.tagMinutes[t] ?? 0) + 1
      }
      if (c.node !== OUTSIDE) {
        s.roomMinutes[c.node] = (s.roomMinutes[c.node] ?? 0) + 1
        for (const o of w.list) {
          if (o !== c && o.node === c.node) s.sameRoomWith[o.id] = (s.sameRoomWith[o.id] ?? 0) + 1
        }
        if (!w.isAsleep(c)) {
          s.awakeHomeMinutes += 1
          if (w.list.some((o) => o !== c && o.node === c.node && !w.isAsleep(o))) s.withMinutes += 1
          else s.aloneMinutes += 1
        }
      }
    }
    if (w.list.every((c) => c.node === OUTSIDE)) w.stats.emptyStageMinutes = (w.stats.emptyStageMinutes ?? 0) + 1
  }

  // 쌓인 눈·장식이 바뀌었을 때 로그와 감정
  const DECOR_LOG = {
    snow_cover: '밖에 눈이 소복이 쌓였다',
    snow_gone: '쌓였던 눈이 다 녹았다',
    snowman_melt: '현관 앞 눈사람이 녹아 버렸다',
    tree_gone: '크리스마스 트리를 정리했다',
    presents_gone: '트리 밑 선물 상자를 치웠다',
    pumpkin_gone: '현관 호박 등불을 치웠다',
    flowers_gone: '시든 벚꽃 가지를 꽃병에서 뺐다',
    windchime_gone: '창가 풍경을 떼어 넣어 두었다',
    harvest_gone: '수확 바구니를 비웠다',
    vase_gone: '식탁 꽃병의 꽃이 시들어서 치웠다',
  }
  function decorChanged(kind) {
    w.log({ kind: 'season', importance: kind === 'snowman_melt' || kind === 'snow_cover' ? 2 : 1, actors: [], key: `season_${kind}`, text: DECOR_LOG[kind] })
    if (kind === 'snowman_melt') {
      for (const c of w.list) if (w.isHome(c) && !w.isAsleep(c) && c.def.traits.장난기 >= 60) w.emote(c, 'gloom', { minutes: 6 })
    }
  }

  function tickOnce() {
    w.time += 1
    const info = timeInfo(w.time)
    if (info.minuteOfDay === 0) dayStart(info.day)
    if (info.minute === 0 && w.today) w.cal = calendarInfo(w.today()) // 현실 날짜는 한 시간에 한 번만 다시 본다
    if (stepWeather(w.weather, rng, w.time, weatherWeights(w.cal.season))) {
      w.log({ kind: 'weather', importance: 1, actors: [], text: `날씨가 바뀌었다: ${w.weather.current}`, key: `weather_${w.weather.current}` })
      noteDiaryWeather(w, w.weather.current)
    }
    for (const ch of stepDecor(w.decor, w.weather.current, w.cal, w.time)) decorChanged(ch.kind)
    maybeEvent(w, info)
    if (w.noteNext != null && w.time >= w.noteNext) deliverNote()
    applyListeners()
    for (const c of w.list) {
      decay(c)
      w.quirk(c, 'onTick')
      if (!c.activity || c.activity.phase !== 'walk') readNotes(c)
      if (c.carrying && w.isAsleep(c)) stowCarrying(c) // 예전 저장본: 음식을 든 채 자고 있던 경우
      maybeNightWake(c, info)
      const critical = checkCritical(c)
      mustJoinSleep(c, critical)
      const a = c.activity
      if (a) {
        if (c.path.length > 0) {
          if (stepMove(c)) arrive(c)
        } else if (a.phase === 'do' && w.time >= a.endTick) finish(c)
        else if (a.phase === 'out' && a.meet && !a.meet.done && w.time >= a.meet.at) meetNpc(c)
        else if (a.phase === 'out' && w.time >= a.endTick) returnHome(c)
      }
      if (!c.activity) {
        const cand = chooseNext(w, c, info, critical)
        if (cand) startCandidate(c, cand)
      }
    }
    stepMinions(w)
    talk.stepTalks(w)
    accumulateStats(info)
    trackDiaryMinute(w, info)
  }

  // 첫날도 하루 시작 훅을 돈다 (린 편지 굴림 등)
  for (const c of w.list) w.quirk(c, 'onDayStart')
  w.diaryDay = newDiaryDay(w, timeInfo(w.time).day)
  planMinionDay(w, timeInfo(w.time).day)
  w.calStart = calStartFor(today ? today() : null, timeInfo(w.time).day)

  // 시작 시각이 밤잠 시간이면 침대에서 시작
  for (const c of w.list) {
    if (isNightFor(c.def, timeInfo(w.time).hour)) {
      begin(c, { kind: 'sleep', id: 'sleep', label: '잠자기', icon: 'zzz', tags: ['잠'], phase: 'walk', dest: c.def.room,
        object: resolveObject(c.def.room, 'bed'), interruptible: false, quiet: true })
    }
  }

  // ─── 공개 API ───
  w.tick = (n = 1) => {
    for (let i = 0; i < n; i++) tickOnce()
    return w
  }

  w.clock = () => ({ ...timeInfo(w.time), weather: w.weather.current })

  w.snapshot = () => {
    const info = timeInfo(w.time)
    return {
      time: { ...info, weather: w.weather.current },
      season: { name: w.cal.season, christmas: w.cal.christmas, xmasDay: w.cal.xmasDay, halloween: w.cal.halloween },
      decor: decorView(w.decor),
      outside: w.list.filter((c) => c.node === OUTSIDE).map((c) => c.id),
      // 지금 누군가를 따라다니는 꼬마 친구 (없으면 null)
      minion: minionView(w),
      spots: SPOTS.map((sp) => ({ id: sp.id, label: sp.label })),
      now: w.time,
      // 받은 혈맹 쪽지 (최근 30통, 쪽지함 탭용)
      inbox: w.inbox.slice(-30).map((n) => {
        const t = timeInfo(n.tick)
        return { key: `${n.id}-${n.tick}`, from: npcShort(n.from), to: n.to === 'all' ? '모두' : w.chars[n.to]?.short ?? n.to,
          text: n.text, day: t.day, hhmm: t.hhmm, readBy: n.readBy.map((id) => w.chars[id]?.short ?? id) }
      }),
      // 장소마다 와 있는 인물 (누가 그 장소에 있을 때만)
      npcs: Object.fromEntries(Object.entries(w.spotNpcs).filter(([, v]) => v.until > w.time).map(([sp, v]) => [sp, {
        ids: [...v.ids],
        people: v.ids.map((id) => NPCS.find((n) => n.id === id)).filter(Boolean).map((n) => ({ id: n.id, short: n.short, look: { ...(n.look ?? {}) } })),
      }])),
      chars: w.list.map((c) => {
        const mood = moodOf(c, w.time)
        const a = c.activity
        const extras = {}
        for (const q of quirksOf(c)) Object.assign(extras, QUIRKS[q.id].snapshot?.(w, c, q.params ?? {}) ?? {})
        return {
          id: c.id, name: c.def.name, short: c.short,
          node: c.node,
          where: w.whereIs(c),
          moving: c.path.length ? { from: c.node, to: c.path[0], progress: 1 - c.hopLeft / (c.hopTotal || HOP_MINUTES), rest: c.path.slice(1) } : null,
          object: a?.phase === 'do' ? a.object : null,
          activity: a ? { id: a.id, kind: a.kind, label: a.label, icon: a.icon, phase: a.phase, role: a.role ?? null, partner: a.partner ?? null, crew: a.crew ?? null, gift: a.gift ?? null } : null,
          asleep: w.isAsleep(c),
          needs: Object.fromEntries(NEEDS.map((n) => [n, Math.round(c.needs[n])])),
          mood: mood.label, moodScore: mood.score,
          thought: pickLine(w.data.lines, { pick: (arr) => arr[0] }, `thought_${mood.label}`, c.id, { name: c.short }),
          relations: w.list.filter((o) => o !== c).map((o) => {
            const r = w.relations[c.id][o.id]
            return { to: o.id, name: o.short, affection: Math.round(r.affection), familiarity: Math.round(r.familiarity), label: social.relationLabel(r) }
          }),
          outfit: c.outfit, carrying: c.carrying, crafts: craftsView(c),
          giftsGot: c.giftsGot.map((g) => ({ ...g, fromName: w.chars[g.from]?.short ?? g.from })),
          wearing: wearingFor(c.id, c.giftsGot, timeInfo(w.time).day),
          bubble: c.bubble ? { ...c.bubble } : null,
          // 머리 위 감정 아이콘 (w.emote 로 띄운 것, 끝나면 null)
          emote: c.emote && c.emote.until > w.time ? { ...c.emote } : null,
          // 쓰다듬기·간식이 지금 안 되는 이유 (되면 null)
          touch: { pet: w.canTouch(c, 'pet'), snack: w.canTouch(c, 'snack'), toy: w.canTouch(c, 'toy'), wake: w.canTouch(c, 'wake') },
          ...extras,
        }
      }),
    }
  }

  // ─── 가벼운 개입: 쓰다듬기 · 간식 주기 · 장난감 주기 · 깨우기 (플레이어 손길) ───
  w.touches = {} // { 캐릭터: { pet|snack|toy|wake: 마지막 분 } }
  w.snackDay = { day: 0, n: 0 } // 하루 간식 수
  const TOUCH = {
    pet: { cooldown: 30, effects: { 즐거움: 8, 교류: 5 }, lines: 'petted', log: '어디선가 다정한 손길이 {name}을(를) 쓰다듬었다' },
    snack: { cooldown: 180, perDay: 3, effects: { 배부름: 18, 즐거움: 6 }, lines: 'snack_given', log: '{name} 앞에 간식이 놓였다' },
    toy: { cooldown: 120, effects: { 즐거움: 14, 기력: -3 }, lines: 'toy_given', log: '{name} 앞에 장난감이 굴러왔다' },
    wake: { cooldown: 60, effects: { 교류: 4 }, lines: 'woken', log: '누군가 {name}을(를) 살살 흔들어 깨웠다' },
  }
  const BUSY = { pet: '방금 쓰다듬었다', snack: '방금 간식을 먹었다', toy: '방금 장난감을 받았다', wake: '방금 깨웠다' }
  /** 지금 해도 되는지. 안 되면 이유(한국어) */
  w.canTouch = (c, kind) => {
    const t = TOUCH[kind]
    if (!t) return '알 수 없는 개입'
    if (!w.isHome(c)) return '밖에 나가 있다'
    if ((kind === 'snack' || kind === 'toy') && w.isAsleep(c)) return '자는 중이다'
    if (kind === 'wake' && !w.isAsleep(c)) return '깨어 있다'
    const last = w.touches[c.id]?.[kind]
    if (last != null && w.time - last < t.cooldown) return BUSY[kind]
    if (t.perDay && w.snackDay.day === timeInfo(w.time).day && w.snackDay.n >= t.perDay) return `오늘 간식은 ${t.perDay}번까지`
    return null
  }
  /** 플레이어가 캐릭터에게 손을 뻗는다. → { ok, reason?, speech? } */
  w.touch = (id, kind) => {
    const c = w.chars[id]
    if (!c) return { ok: false, reason: '없는 캐릭터' }
    const why = w.canTouch(c, kind)
    if (why) return { ok: false, reason: why }
    const t = TOUCH[kind]
    ;(w.touches[c.id] ??= {})[kind] = w.time
    const day = timeInfo(w.time).day
    if (kind === 'snack') w.snackDay = w.snackDay.day === day ? { day, n: w.snackDay.n + 1 } : { day, n: 1 }
    const asleep = kind !== 'wake' && w.isAsleep(c)
    addNeeds(c, t.effects, asleep ? 0.5 : 1)
    w.stat(c, { pet: 'petted', snack: 'snacks', toy: 'toys', wake: 'woken' }[kind])
    w.log({ kind: 'touch', importance: 2, actors: [c.id], text: t.log, tokens: { name: c.short } })
    if (kind === 'wake') {
      c.activity.woken = true // 억지로 깬 건 기상 통계에서 뺀다
      finish(c)
    }
    const speech = w.say(c, asleep ? 'petted_asleep' : t.lines, {}, 1)
    if (!asleep) w.emote(c, kind === 'wake' && moodOf(c, w.time).label === '언짢음' ? 'anger' : TOUCH_EMOTE[kind])
    return { ok: true, speech }
  }

  w.exportState = () => JSON.parse(JSON.stringify({
    version: SAVE_VERSION, seed: w.seed, time: w.time, rng: rng.getState(), seq: w.seq, rarity: w.rarity,
    weather: w.weather, relations: w.relations, logs: w.logs.slice(-500), diary: w.diary, diaryDay: w.diaryDay, calStart: w.calStart, aiTalks: w.aiTalks, stats: w.stats,
    episodes: w.episodes, talks: w.talks, talkCooldowns: w.talkCooldowns, spotNpcs: w.spotNpcs, inbox: w.inbox, noteNext: w.noteNext, touches: w.touches, snackDay: w.snackDay, decor: w.decor, minions: w.minions,
    chars: w.list.map((c) => ({
      id: c.id, needs: c.needs, node: c.node, prevNode: c.prevNode, path: c.path, hopLeft: c.hopLeft, hopTotal: c.hopTotal, activity: c.activity,
      history: c.history, lastTags: c.lastTags, memories: c.memories, tried: c.tried, obsession: c.obsession, carrying: c.carrying,
      outfit: c.outfit, progress: c.progress, crafts: c.crafts, flags: c.flags, cooldowns: c.cooldowns, today: c.today, lastWake: c.lastWake, giftsGot: c.giftsGot,
    })),
  }))

  w.importState = (s) => {
    if (!s || s.version !== SAVE_VERSION) throw new Error(`저장 데이터 버전이 맞지 않습니다 (기대: ${SAVE_VERSION}, 받음: ${s?.version})`)
    w.time = s.time; rng.setState(s.rng); w.seq = s.seq; w.rarity = s.rarity
    w.weather = s.weather; w.logs = s.logs; w.diary = s.diary; w.stats = s.stats
    w.diaryDay = s.diaryDay ?? null
    // 날짜 기능 전 세이브: 오늘(현실)이 지금 게임 날짜가 되게 1일째를 거꾸로 정한다
    w.calStart = s.calStart ?? calStartFor(w.today ? w.today() : null, timeInfo(s.time).day)
    w.aiTalks = s.aiTalks ?? talk.rebuildAiTalks(s.logs) // 모음 전 세이브는 남은 로그에서 되살린다
    w.episodes = s.episodes ?? []; w.talks = s.talks ?? []; w.talkCooldowns = s.talkCooldowns ?? {}; w.spotNpcs = s.spotNpcs ?? {}; w.inbox = s.inbox ?? []; w.noteNext = s.noteNext ?? null; w.touches = s.touches ?? {}; w.snackDay = s.snackDay ?? { day: 0, n: 0 }; w.decor = { ...emptyDecor(), ...(s.decor ?? {}) } // 대화 기능 전 세이브도 열린다
    if (s.minions) w.minions = s.minions // 꼬친 전 세이브는 새로 만든 그대로 (오늘 계획은 다음 날부터)
    // 저장 뒤에 새로 들어온 캐릭터·통계 항목은 빈 값으로 채운다
    for (const c of w.list) w.stats.chars[c.id] = { ...emptyStats(), ...(w.stats.chars[c.id] ?? {}) }
    for (const [from, tos] of Object.entries(s.relations)) {
      for (const [to, r] of Object.entries(tos)) if (w.relations[from]?.[to]) Object.assign(w.relations[from][to], r)
    }
    for (const cs of s.chars) {
      const c = w.chars[cs.id]
      if (!c) continue
      const { id, ...rest } = cs
      Object.assign(c, rest)
      c.giftsGot ??= [] // 선물 모음 전 세이브
      if (!cs.crafts) c.crafts = { counts: c.outfit ? { clothes: c.outfit } : {}, next: c.progress?.sew_clothes ? { sew_clothes: 'clothes' } : {} } // 작품 세기 전 세이브: 지은 옷 수·짓던 옷은 옷으로
      c.today ??= { day: 0, counts: {} } // 하루 횟수 세기 전 세이브
      // 걷는 시간이 거리별로 바뀌기 전 세이브: 지금 칸의 전체 시간을 채운다
      if (!c.hopTotal) c.hopTotal = Math.max(c.hopLeft, hopOf(c.node, c.path[0]))
    }
    return w
  }

  /** 부재 시간 따라잡기. 실제 ms → 1x 기준 틱 (최대 실제 8시간). 하이라이트 3~5개를 돌려준다 */
  w.catchUp = (ms, { ticksPerSecond = 1 } = {}) => {
    const capped = Math.max(0, Math.min(ms, MAX_CATCHUP_MS))
    const ticks = Math.floor((capped / 1000) * ticksPerSecond)
    const collected = []
    const listener = (e, kind) => { if (kind !== 'speech') collected.push(e) }
    w.listeners.push(listener)
    const hook = w.onSpecial
    const diaryHook = w.onDiary
    w.onSpecial = null // 지나간 시간은 정해 둔 대사로만
    w.onDiary = null // 지나간 날 일기는 하이라이트로만 (돌아온 뒤 가장 최근 하루만 App 이 다시 부탁한다)
    try { w.tick(ticks) } finally { w.onSpecial = hook; w.onDiary = diaryHook }
    w.listeners.splice(w.listeners.indexOf(listener), 1)
    const n = Math.max(3, Math.min(5, Math.round(ticks / 1440) + 3))
    return { ticks, capped: ms > MAX_CATCHUP_MS, highlights: pickHighlights(collected, n) }
  }

  return w
}
