<template>
  <div class="app" :class="[{ 'sheet-open': sheetOpen }, `ui-${settings.ui}`]">
    <header class="topbar">
      <h1>멈무의 어항</h1>
      <p class="clock" aria-label="게임 시각">
        <span class="day">{{ snapshot.time.day }}일째</span>
        <span class="hhmm">{{ snapshot.time.hhmm }}</span>
        <span class="meta">{{ snapshot.time.slot }} · {{ snapshot.time.weather }}</span>
      </p>
      <p v-if="realClock" class="speed real-clock" title="설정에서 바꿀 수 있어요">현실 시각</p>
      <div v-else class="speed" role="group" aria-label="시간 속도">
        <button v-for="s in speeds" :key="s.v" type="button" :aria-pressed="speed === s.v" :class="{ on: speed === s.v }"
                @click="setSpeed(s.v)">{{ s.label }}</button>
      </div>
      <button type="button" class="gear" aria-label="설정 열기" :aria-expanded="settingsOpen" @click="settingsOpen = true">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.6 7.6 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.6 7.6 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.6 7.6 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.6 7.6 0 0 0 1.7-1l2.5 1 2-3.5ZM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7Z"/></svg>
      </button>
    </header>

    <main ref="stageWrap" class="stage-wrap" @pointerdown="userPanned" @wheel.passive="userPanned" @touchstart.passive="userPanned">
      <nav class="place-tabs" aria-label="장소">
        <button v-for="p in placeTabs" :key="p.id" type="button" :aria-pressed="view === p.id" :class="{ on: view === p.id }"
                @click="view = p.id">
          {{ p.label }}<span v-if="p.count" class="dot" :aria-label="`${p.count}명 있음`">{{ p.count }}</span>
        </button>
      </nav>
      <StoneStage v-if="view === 'home'" :ui-scale="uiScale" :snapshot="snapshot" :positions="positions" :minion="minionPos" :bubbles="bubbles" :reduced-motion="calm"
                  :room-labels="roomLabels" :name-tags="settings.nameTags" :selected-id="selectedId"
                  @select="selectedId = $event" />
      <OutsideStage v-else-if="viewSpot" :spot="viewSpot" :snapshot="snapshot" :ui-scale="uiScale" :reduced-motion="calm" :bubbles="bubbles"
                    @select="selectedId = $event" />
      <p v-if="view === 'home' && outsideNames" class="outside-note">밖에 나간 사람: {{ outsideNames }}</p>
      <p v-else-if="viewSpot" class="outside-note">{{ viewSpot.label }}: {{ spotPeople || '지금은 아무도 없다' }}</p>
      <p v-if="speed === 0 && !realClock" class="paused-note">일시정지</p>
      <p class="build-note" :title="`마지막 업데이트 (한국 시간)${build.hash ? ' · ' + build.hash : ''}`">
        업데이트 <time :datetime="build.iso">{{ build.label }}</time>
      </p>
    </main>

    <LogPanel :entries="feed" :diary="diary" :diary-pending="diaryPending" :ai-talks="aiTalks" :names="charNames" :notes="snapshot?.inbox ?? []" :open="sheetOpen" :min-importance="settings.logDetail === 'important' ? 2 : 1"
              @toggle="sheetOpen = !sheetOpen" />

    <CharacterCard v-if="selected" :c="selected" @close="selectedId = null" @touch="touch(selected.id, $event)" />
    <CatchUpModal v-if="catchup" :highlights="catchup.highlights" :ticks="catchup.ticks" :capped="catchup.capped"
                  @close="catchup = null" />
    <SettingsPanel v-if="settingsOpen" :settings="settings" :make-export="makeExport" :import-save="importSaveText"
                   @update="setSetting" @reset="resetWorld(); settingsOpen = false" @close="settingsOpen = false" />
  </div>
</template>

<script>
import data from '../data/index.js'
import { createWorld } from './engine/engine.js'
import { computeTargets } from './stage/positions.js'
import { spreadOffsets, stageItem, fitOffset } from './stage/overlap.js'
import { gaitOf } from './stage/emotes.js'
import { createFollow, stepFollow } from './stage/minionFollow.js'
import { ACT_FRAME_MS } from './sprites.js'
import { frameRoute, pointOnRoute, routeLength, remainingRoute, destOf, WALK_PX_PER_MIN } from './stage/routes.js'
import { loadSave, writeSave, clearSave, exportSave, parseSave, storeSave } from './game/save.js'
import { loadSettings, writeSettings, BUBBLE_PRESETS, tickMsOf, awayMsOf } from './game/settings.js'
import { createSpecialLines } from './game/specialLines.js'
import { createDiaryWriter } from './game/diaryWriter.js'
import StoneStage from './components/StoneStage.vue'
import OutsideStage from './components/OutsideStage.vue'
import LogPanel from './components/LogPanel.vue'
import CharacterCard from './components/CharacterCard.vue'
import CatchUpModal from './components/CatchUpModal.vue'
import SettingsPanel from './components/SettingsPanel.vue'

const BUBBLE_MS = 3200
const FEED_MAX = 400
const SAVE_EVERY_MS = 60 * 1000
// 현실 시각 모드에서 화면 속 걷는 속도 (px/실제 초) — 게임 1x 와 같은 빠르기
const FAST_WALK_PX_PER_S = WALK_PX_PER_MIN
// 특별한 순간 AI 대사 서버 (같은 사이트의 Vercel 함수 api/line.js). 없으면 정해 둔 대사만 나온다
const LINE_API = './api/line'
const DIARY_API = './api/diary'

export default {
  name: 'App',
  components: { StoneStage, OutsideStage, LogPanel, CharacterCard, CatchUpModal, SettingsPanel },
  data() {
    return {
      snapshot: null,
      view: 'home', // 지켜보는 장소: 'home' 또는 바깥 장소 id
      positions: {},
      minionPos: null, // 꼬마 친구 화면 위치 (stage/minionFollow.js)
      bubbles: [],
      feed: [],
      diary: [],
      diaryPending: [], // 키체가 일기를 쓰는 중인 날
      aiTalks: [], // 지나간 AI 대화 (엔진의 w.aiTalks 를 베낀 것)
      speed: 1,
      speeds: [{ v: 0, label: '일시정지' }, { v: 1, label: '1x' }, { v: 3, label: '3x' }],
      selectedId: null,
      catchup: null,
      sheetOpen: false,
      reducedMotion: false,
      settings: loadSettings(),
      settingsOpen: false,
      uiScale: 1,
      build: __BUILD_INFO__,
      roomLabels: Object.fromEntries(data.places.rooms.map((r) => [r.id, r.label])),
    }
  },
  computed: {
    charNames() { return Object.fromEntries((this.snapshot?.chars ?? []).map((c) => [c.id, c.short])) },
    // 움직임 줄이기: '기기 설정대로'면 브라우저 설정을 따른다
    realClock() { return this.settings.clock === 'real' },
    // 1x 에서 게임 1분(1틱)이 현실 몇 ms 인지 (설정 > 시간 흐름). 느릴수록 길다
    tickMs() { return tickMsOf(this.settings.pace) },
    // 걸음걸이(발 바꾸기)도 시간 흐름에 맞춰 조금 느긋하게 — 미끄러지듯 보이지 않을 만큼만
    gaitStretch() { return Math.sqrt(this.tickMs / 1000) },
    calm() { return this.settings.motion === 'auto' ? this.reducedMotion : this.settings.motion === 'reduce' },
    selected() { return this.snapshot?.chars.find((c) => c.id === this.selectedId) ?? null },
    placeTabs() {
      const count = (id) => this.snapshot.chars.filter((c) => c.where === id).length
      return [{ id: 'home', label: '돌의 집', count: 0 }, ...(this.snapshot.spots ?? []).map((sp) => ({ ...sp, count: count(sp.id) }))]
    },
    spotPeople() {
      return this.snapshot.chars.filter((c) => c.where === this.view).map((c) => `${c.short}(${c.activity?.label ?? '외출'})`).join(', ')
    },
    viewSpot() { return (this.snapshot.spots ?? []).find((sp) => sp.id === this.view) ?? null },
    outsideNames() {
      const label = (id) => this.snapshot.spots?.find((sp) => sp.id === id)?.label
      return this.snapshot.chars.filter((c) => c.node === 'outside').map((c) => `${c.short}(${label(c.where) ?? c.activity?.label ?? '외출'})`).join(', ')
    },
  },
  created() {
    // 엔진은 반응형으로 만들지 않는다 (스냅샷만 화면에 넘긴다)
    this.world = null
    this.prev = {}
    this.cur = {}
    this.acc = 0
    this.lastTs = 0
    this.walkFrame = 0
    this.vis = {} // 현실 시각 모드: 화면에서만 먼저 걸어가는 중인 캐릭터 { route, start, dur, dest, settle }
    this.boot()
  },
  mounted() {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    this.reducedMotion = !!mq?.matches
    this.onResize = () => { this.uiScale = window.innerWidth < 760 ? 1.15 : 1 }
    this.onResize()
    window.addEventListener('resize', this.onResize)
    // 모바일: 무대를 가로로 넓게 두고 가운데부터 보여 준다
    this.$nextTick(() => {
      const el = this.$refs.stageWrap
      if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
    })
    this.raf = requestAnimationFrame(this.frame)
    this.saveTimer = setInterval(this.save, SAVE_EVERY_MS)
    this.onVis = () => { if (document.visibilityState === 'hidden') this.save() }
    document.addEventListener('visibilitychange', this.onVis)
    window.addEventListener('pagehide', this.save)
  },
  beforeUnmount() {
    cancelAnimationFrame(this.raf)
    clearInterval(this.saveTimer)
    document.removeEventListener('visibilitychange', this.onVis)
    window.removeEventListener('resize', this.onResize)
    window.removeEventListener('pagehide', this.save)
  },
  watch: {
    // 장소를 바꾸면 바로 그쪽으로 카메라를 맞춘다 (모바일)
    view() { this.lastPan = -1e9; this.camX = null },
  },
  methods: {
    boot(fresh = false) {
      const saved = fresh ? null : loadSave()
      let world
      let away = 0
      if (saved?.state) {
        try {
          world = createWorld({ data, seed: saved.seed })
          world.importState(saved.state)
          // 일시정지로 닫았으면 비운 시간은 없던 걸로 (켰을 때 속도 설정과 상관없이)
          away = saved.speed === 0 ? 0 : Date.now() - saved.savedAt
          const start = this.settings.startSpeed
          this.speed = start === 'last' ? saved.speed ?? 1 : Number(start)
        } catch {
          world = null
        }
      }
      if (!world) {
        world = createWorld({ data, seed: `momo-${Date.now()}` })
        if (this.settings.startSpeed !== 'last') this.speed = Number(this.settings.startSpeed)
      }
      this.attach(world)
      // 현실 시각 모드: 지금 시각까지 맞춘다. 아니면 자리를 비운 만큼 따라잡는다
      if (this.realClock) this.syncReal()
      else if (away > 60 * 1000) this.catchUpAway(away)
    },
    attach(world) {
      this.world = world
      this.specialLines ??= createSpecialLines({ endpoint: LINE_API, enabled: () => this.settings.aiLines === 'on' })
      world.onSpecial = this.specialLines.hook(world)
      this.diaryWriter ??= createDiaryWriter({ endpoint: DIARY_API, enabled: () => this.settings.aiLines === 'on', onDone: () => { this.syncDiary(); this.save() } })
      world.onDiary = this.diaryWriter.hook(world)
      this.vis = {}
      this.realSynced = false
      this.feed = world.logs.slice(-120)
      this.syncDiary()
      this.askLatestDiary()
      this.syncAiTalks(true)
      this.bubbles = []
      world.listeners.push((e, kind) => this.onLog(e, kind))
      this.snapshot = world.snapshot()
      this.cur = this.targets(this.snapshot)
      this.prev = this.cur
      this.positions = this.cur
    },
    // 자리를 비운 만큼 따라잡되, 설정(비운 시간)에 따라 상한을 둔다
    catchUpAway(ms, speed = 1) {
      const capped = awayMsOf(ms, this.settings.away, this.tickMs, speed)
      this.acc = 0
      if (capped >= this.tickMs) this.runCatchUp(capped, 1000 / this.tickMs)
      else this.save()
    },
    // ms: 현실로 비운 시간. tps: 현실 1초에 몇 틱 (시간 흐름이 느리면 1보다 작다)
    runCatchUp(ms, tps = 1) {
      this.vis = {}
      this.muted = true
      const res = this.world.catchUp(ms, { ticksPerSecond: tps })
      this.muted = false
      this.feed = this.world.logs.slice(-120)
      this.syncDiary()
      this.askLatestDiary() // 비운 동안 지나간 날 중 가장 최근 하루만 키체가 쓴다
      this.syncAiTalks(true)
      this.snapshot = this.world.snapshot()
      this.cur = this.prev = this.positions = this.targets(this.snapshot)
      if (res.highlights.length) this.catchup = res
      this.save()
    },
    onLog(e, kind) {
      if (this.muted) return
      // 'speech' 는 이미 받은 로그 줄에 대사가 붙었다는 알림 → 말풍선만 띄운다
      if (kind !== 'speech') {
        this.feed.push(e)
        if (this.feed.length > FEED_MAX) this.feed.splice(0, this.feed.length - FEED_MAX)
      }
      const bp = BUBBLE_PRESETS[this.settings.bubbles]
      if (e.speech && bp.max > 0 && (bp.quiet || e.speech.style === 'say' || !e.speech.style)) {
        const now = performance.now()
        this.bubbles = this.bubbles.filter((b) => b.until > now && b.speaker !== e.speech.speaker)
        if (this.bubbles.length < bp.max) this.bubbles.push({ ...e.speech, until: now + BUBBLE_MS * bp.time * (this.speed === 3 ? 0.7 : 1) })
      }
    },
    targets(snap) {
      const t = computeTargets(snap)
      for (const id of Object.keys(t)) {
        const before = this.cur[id]
        t[id].facing = t[id].face ?? (before && Math.abs(t[id].x - before.x) > 0.5 ? Math.sign(t[id].x - before.x) : before?.facing ?? 1)
      }
      return t
    },
    step() {
      this.world.tick(1)
      const snap = this.world.snapshot()
      this.prev = this.cur
      this.cur = this.targets(snap)
      this.snapshot = snap
      if (this.diary.length !== this.world.diary.length) this.syncDiary()
      this.syncAiTalks()
    },
    // 일기 한 편은 엔진이 나중에 고친다 (키체 일기가 도착) → 얕게 베껴서 화면이 바뀐 걸 알게 한다
    syncDiary() {
      this.diary = (this.world?.diary ?? []).map((d) => ({ ...d }))
      this.diaryPending = [...(this.world?.diaryPending ?? [])]
    },
    askLatestDiary() {
      const last = this.world?.diary[this.world.diary.length - 1]
      if (last && !last.kiche && this.world.requestDiary(last)) this.diaryPending = [...this.world.diaryPending]
    },
    // 엔진은 대화 묶음에 줄을 하나씩 더한다 (두 대화가 겹치면 앞 묶음에도) → 마지막 id 나 전체 줄 수가 바뀌면 새로 베낀다
    syncAiTalks(force = false) {
      const list = this.world?.aiTalks ?? []
      let lines = 0
      for (const t of list) lines += t.lines.length
      const sig = `${list.length}:${list[list.length - 1]?.id ?? 0}:${lines}`
      if (!force && sig === this.aiTalksSig) return
      this.aiTalksSig = sig
      this.aiTalks = list.map((t) => ({ ...t, lines: [...t.lines] }))
    },
    frame(ts) {
      const dt = this.lastTs ? ts - this.lastTs : 0
      this.lastTs = ts
      let alpha
      if (this.realClock) {
        // 현실 시각 모드: 1분에 1틱. 틱 사이 움직임은 초 단위로 보간한다
        if (ts - (this.lastSync ?? -1e9) > 500) { this.lastSync = ts; this.syncReal() }
        const now = new Date()
        alpha = (now.getSeconds() * 1000 + now.getMilliseconds()) / 60000
      } else if (dt > 60 * 1000 && this.speed > 0) {
        // 탭이 오래 숨겨져 있었다면 부재 따라잡기
        this.catchUpAway(dt, this.speed)
      } else if (this.speed > 0) {
        const tickMs = this.tickMs
        this.acc += Math.min(dt, 1000) * this.speed
        let n = 0
        while (this.acc >= tickMs && n < 10) { this.acc -= tickMs; this.step(); n++ }
        if (this.acc > tickMs) this.acc = 0
      }
      if (alpha == null) alpha = this.speed > 0 ? Math.min(1, this.acc / this.tickMs) : 1
      this.walkFrame = Math.floor(ts / 260) % 2
      // 기분에 따라 발 바꾸는 빠르기가 다르다 (신나면 총총, 졸리면 느릿느릿)
      const stretch = this.realClock ? 1 : this.gaitStretch
      const moodBy = {}
      for (const c of this.snapshot?.chars ?? []) moodBy[c.id] = c.mood
      const pos = {}
      for (const id of Object.keys(this.cur)) {
        const a = this.prev[id] ?? this.cur[id]
        const b = this.cur[id]
        // 직전 틱 → 이번 틱 사이도 바닥·계단을 따라 잇는다 (부재 따라잡기처럼 멀리 뛰면 바로 옮김)
        const route = a.hidden !== b.hidden ? [b] : frameRoute(a, b)
        const far = routeLength(route) > 700
        let p = far ? b : pointOnRoute(route, alpha)
        const old = this.positions[id]
        let pose = b.pose
        let baseY = b.baseY
        if (this.realClock) {
          const f = this.fastWalk(id, a, b, old, ts)
          if (f) ({ x: p.x, y: p.y, pose } = f), baseY = f.y
        }
        const dx = old ? p.x - (old.rawX ?? old.x) : 0
        pos[id] = {
          ...b,
          x: p.x,
          rawX: p.x, // 겹침 벌리기 전 위치 (방향·빠른 걷기 계산용)
          y: p.y,
          baseY,
          pose,
          facing: b.face ?? (Math.abs(dx) > 0.2 ? Math.sign(dx) : old?.facing ?? b.facing),
          act: pose === b.pose ? b.act : null,
          frame: pose === 'walk' ? Math.floor(ts / (gaitOf(moodBy[id]).stepMs * stretch)) % 2
            : b.act ? Math.floor(ts / ACT_FRAME_MS) % 2 : 0,
        }
      }
      this.spread(pos, dt)
      this.positions = pos
      this.minionPos = this.stepMinion(pos, ts)
      const now = performance.now()
      if (this.bubbles.some((b) => b.until <= now)) this.bubbles = this.bubbles.filter((b) => b.until > now)
      this.follow(ts)
      this.raf = requestAnimationFrame(this.frame)
    },
    // 현실 시각 모드: 엔진은 1분에 한 칸씩 가지만, 화면 속 캐릭터는 1x 빠르기로 목적지까지 먼저 걸어가 기다린다.
    // 엔진이 도착하면 그 자리에서 가구 쪽으로 마저 옮긴다. 화면 전용이라 시뮬레이션 결과는 같다
    fastWalk(id, a, b, old, ts) {
      let v = this.vis[id]
      if (b.hidden || !old || old.hidden) { delete this.vis[id]; return null }
      const here = { x: old.rawX ?? old.x, y: old.y }
      if (b.move) {
        const dest = destOf(b.move)
        if (!v || v.dest !== dest || v.settle) {
          const rest = remainingRoute(b.move)
          // 지금 화면 위치에서 길로 들어선다: 같은 층이면 바닥을 따라, 다른 층이면(경로가 도중에 바뀐 드문 경우) 그 자리로 옮김
          const floor = { x: old.rawX ?? old.x, y: old.baseY ?? old.y }
          const sameFloor = Math.abs(floor.y - rest[0].y) < 1
          const route = sameFloor ? [here, floor, ...rest] : rest
          v = this.vis[id] = { route, start: ts, dur: Math.max(400, (routeLength(route) / FAST_WALK_PX_PER_S) * 1000), dest }
        }
        const t = Math.min(1, (ts - v.start) / v.dur)
        return { ...pointOnRoute(v.route, t), pose: t < 1 ? 'walk' : 'stand' }
      }
      if (!v) return null
      // 엔진이 도착함: 기다리던 자리 → 가구 자리로 옮긴다. 다음 틱까지는 이 위치를 유지 (직전 틱 보간이 뒤로 가지 않게)
      if (!v.settle) {
        const end = v.route[v.route.length - 1]
        const route = [end, { x: b.x, y: b.baseY ?? b.y }, { x: b.x, y: b.y }]
        v.settle = { route, start: ts, dur: Math.max(200, (routeLength(route) / FAST_WALK_PX_PER_S) * 1000) }
      }
      const t = Math.min(1, (ts - v.settle.start) / v.settle.dur)
      if (t >= 1 && !a.move) { delete this.vis[id]; return null }
      return { ...pointOnRoute(v.settle.route, t), pose: t < 1 ? 'walk' : b.pose }
    },
    // 같은 방에서 겹친 캐릭터를 옆으로 벌린다 (같이 걸어갈 때 한 명이 가려지지 않게). 화면 전용, 부드럽게 따라간다
    // 걷는 사람끼리·멈춘 사람끼리만 벌리고(지나가는 사람이 자는 사람을 밀지 않게), 벽 너머·계단 허공으로는 밀지 않는다
    // 꼬마 친구: 주인 0.5초 뒤를 따라간다. 다른 꼬친(또는 새로 나타남)이면 처음부터
    stepMinion(pos, ts) {
      const m = this.snapshot?.minion
      if (!m) { this.minionFollow = null; return null }
      const key = `${m.id}:${m.from}`
      if (this.minionFollow?.key !== key) { this.minionFollow = createFollow(m.from + 1); this.minionFollow.key = key }
      const p = stepFollow(this.minionFollow, pos[m.owner], ts, { sleeping: m.sleeping, flying: m.flying })
      return p.hidden ? null : { ...p, id: m.id, name: m.name, owner: m.owner, flying: m.flying }
    },
    spread(pos, dt) {
      const foot = (p) => (p.pose !== 'walk' && p.baseY != null && p.baseY - p.y >= 0 && p.baseY - p.y <= 31 ? p.baseY : p.y) // 침대·소파 위면 바닥 높이
      const items = Object.entries(pos).filter(([, p]) => !p.hidden).map(([id, p]) => stageItem(id, p.x, foot(p), p.pose === 'walk', p.pose === 'lie'))
        .map((it) => (pos[it.id].lap ? { ...it, group: null } : it)) // 무릎베개 두 사람은 붙어 있어야 하니 벌리지 않는다
      const want = spreadOffsets(items)
      const k = Math.min(1, (dt || 16) / 140)
      const offs = (this.offs ??= {})
      for (const id of Object.keys(pos)) {
        const cur = offs[id] ?? 0
        const next = cur + ((want[id] ?? 0) - cur) * k
        offs[id] = Math.abs(next) < 0.05 ? 0 : next
        if (!pos[id].hidden) pos[id].x += fitOffset(pos[id].x, foot(pos[id]), offs[id])
      }
    },
    userPanned() { this.lastPan = performance.now(); this.camX = null },
    // 모바일: 손을 떼고 6초가 지나면 깨어 있는 캐릭터들 쪽으로 천천히 따라간다
    follow(ts) {
      const el = this.$refs.stageWrap
      if (!el || el.scrollWidth <= el.clientWidth + 4) return
      if (ts - (this.lastPan ?? -1e9) < 6000) return
      let cx = 500 // 바깥 장소는 가운데에 사람이 모여 있다
      if (this.view === 'home') {
        const all = Object.values(this.positions).filter((p) => !p.hidden)
        const awake = all.filter((p) => p.pose !== 'lie')
        const sel = this.selected && this.positions[this.selectedId] && !this.positions[this.selectedId].hidden
          ? [this.positions[this.selectedId]] : awake.length ? awake : all
        if (!sel.length) return
        cx = sel.reduce((a, p) => a + p.x, 0) / sel.length
      }
      const max = el.scrollWidth - el.clientWidth
      const target = Math.max(0, Math.min(max, (cx / 1000) * el.scrollWidth - el.clientWidth / 2))
      // scrollLeft 는 정수로 반올림되므로 소수 위치를 따로 들고 간다
      this.camX = this.camX ?? el.scrollLeft
      const d = target - this.camX
      if (Math.abs(d) < 1) return
      this.camX += d * 0.05
      el.scrollLeft = Math.round(this.camX)
    },
    setSpeed(v) {
      this.speed = v
      this.acc = 0
      this.save()
    },
    // 쓰다듬기·간식 주기 (캐릭터 카드 버튼)
    touch(id, kind) {
      const res = this.world.touch(id, kind)
      if (!res.ok) return
      this.snapshot = this.world.snapshot()
      this.save()
      // 모바일: 카드가 무대를 덮고 있으니 닫아서 바로 말풍선이 보이게. 카메라는 6초 동안 그 자리에 둔다
      if (window.matchMedia('(max-width: 760px)').matches) {
        this.selectedId = null
        this.lastPan = performance.now()
        this.camX = null
      }
    },
    save() {
      if (this.world) writeSave(this.world, this.speed)
    },
    setSetting(key, v) {
      this.settings = { ...this.settings, [key]: v }
      writeSettings(this.settings)
      if (key === 'bubbles' && v === 'off') this.bubbles = []
      if (key === 'pace') this.acc = 0
      if (key === 'clock') {
        this.acc = 0
        this.vis = {}
        if (v === 'real') { this.realSynced = false; this.syncReal() }
        else if (this.speed === 0) this.speed = 1
        this.save()
      }
    },
    // 집 안 시각을 이 기기의 지금 시각까지 앞으로 돌린다 (뒤로는 못 가므로, 집 시계가 앞서 있으면 기다린다)
    syncReal() {
      const now = new Date()
      const target = now.getHours() * 60 + now.getMinutes()
      const cur = ((this.world.time % 1440) + 1440) % 1440
      const diff = (target - cur + 1440) % 1440
      if (diff === 0) return
      if (this.realSynced && diff > 720) return // 시계를 되돌린 경우 등: 집 시계가 따라올 때까지 기다림
      this.realSynced = true
      if (diff <= 3) { for (let i = 0; i < diff; i++) this.step(); return }
      this.runCatchUp(diff * 1000)
    },
    makeExport() { return exportSave(this.world, this.speed) },
    // 붙여 넣은 세이브를 불러온다. 실패하면 오류 문장을 돌려준다
    importSaveText(text) {
      let payload
      try {
        payload = parseSave(text)
        const test = createWorld({ data, seed: payload.seed })
        test.importState(payload.state)
      } catch (err) {
        return err?.message?.includes('세이브') ? err.message : '이 세이브는 지금 버전의 집에서 열 수 없어요.'
      }
      payload.savedAt = Date.now()
      if (!storeSave(payload)) return '브라우저 저장소에 쓰지 못했어요.'
      this.selectedId = null
      this.catchup = null
      this.boot()
      return null
    },
    resetWorld() {
      clearSave()
      this.selectedId = null
      this.catchup = null
      this.boot(true)
      this.save()
    },
  },
}
</script>
