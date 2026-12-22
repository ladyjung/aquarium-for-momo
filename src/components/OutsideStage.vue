<template>
  <svg class="stage outside-stage" :class="{ calm: reducedMotion }" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="xMidYMid meet" role="img"
       :aria-label="`${spot.label}. ${time.slot}, ${time.weather}. ${here.length ? here.map((c) => c.short).join(', ') + ' 있음' : '아무도 없음'}`">
    <defs>
      <linearGradient :id="`sky-${spot.id}`" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" :stop-color="sky[0]" />
        <stop offset="1" :stop-color="sky[1]" />
      </linearGradient>
      <linearGradient id="spa-water" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#74c7be" stop-opacity="0.75" />
        <stop offset="1" stop-color="#57aea7" stop-opacity="0.95" />
      </linearGradient>
      <filter v-if="tint" :id="`tint-${spot.id}`" color-interpolation-filters="sRGB">
        <feColorMatrix type="matrix" :values="tint" />
      </filter>
      <radialGradient id="lamp-glow">
        <stop offset="0" stop-color="#ffcf86" stop-opacity="0.5" />
        <stop offset="1" stop-color="#ffcf86" stop-opacity="0" />
      </radialGradient>
    </defs>

    <!-- 하늘 -->
    <rect x="0" y="0" :width="W" :height="GROUND" :fill="`url(#sky-${spot.id})`" />
    <g v-if="night" class="stars">
      <circle v-for="s in stars" :key="s.i" :cx="s.x" :cy="s.y" :r="s.r" fill="#fff" :opacity="s.o" />
    </g>

    <!-- 장소별 배경: PixelLab 픽셀아트 (하늘은 투명 → 위의 SVG 하늘·별이 비친다). 시간대·날씨는 색 필터로 -->
    <image :href="`bg/${spot.id}.png`" x="0" y="0" :width="W" :height="H" preserveAspectRatio="none"
           class="pixel" :filter="tint ? `url(#tint-${spot.id})` : null" />
    <!-- 등불: 저녁·밤에만 번진다 -->
    <g v-if="lit" class="glow">
      <ellipse v-for="(l, i) in lights" :key="`gl${i}`" :cx="l.x" :cy="l.y" :rx="l.r" :ry="l.r * 0.8" fill="url(#lamp-glow)" />
    </g>
    <ellipse v-if="night && spot.id === 'lake'" cx="720" :cy="GROUND + 50" rx="26" ry="5" fill="#fff6c8" opacity="0.35" />
    <g v-if="night && spot.id === 'forest'"><circle v-for="f in fireflies" :key="`ff${f.i}`" :cx="f.x" :cy="f.y" r="2.5" fill="#f4f0a0" class="firefly" :style="{ animationDelay: f.delay }" /></g>
    <g v-if="spot.id === 'meadow' && !night && time.weather === '맑음'">
      <path v-for="b in butterflies" :key="`bf${b.i}`" :d="`M${b.x} ${b.y} l-6 -5 l0 10Z M${b.x} ${b.y} l6 -5 l0 10Z`" fill="#fff3c4" class="butterfly" :style="{ animationDelay: b.delay }" />
    </g>

    <!-- 비·눈 -->
    <g v-if="drops.length" class="weather" :class="time.weather === '눈' ? 'snow' : 'rain'">
      <template v-for="d in drops" :key="d.i">
        <line v-if="time.weather === '비'" :x1="d.x" :y1="d.y" :x2="d.x - 4" :y2="d.y + 14" :style="{ animationDelay: d.delay }" />
        <circle v-else :cx="d.x" :cy="d.y" r="2.2" :style="{ animationDelay: d.delay }" />
      </template>
    </g>

    <!-- 바깥 인물 (FF14): 2등신 실루엣 -->
    <g v-for="n in guests" :key="`npc-${n.id}`" class="npc" :class="{ calm: reducedMotion }" :transform="`translate(${n.x},${n.y})`"
       role="img" :aria-label="`${n.short}`">
      <ellipse v-if="!inWater" cx="0" cy="1" :rx="16 * n.s" :ry="4" fill="#000" opacity="0.28" />
      <g class="breathe" :transform="`scale(${n.s})`" :fill="n.fill">
        <!-- 뒷머리 -->
        <rect v-if="n.hair === 'long'" x="-17" y="-66" width="34" height="46" rx="12" />
        <ellipse v-if="n.hair === 'ponytail'" :cx="-18 * n.face" cy="-50" rx="7" ry="16" :transform="`rotate(${20 * n.face} ${-18 * n.face} -50)`" />
        <!-- 몸 (넉넉한 옷자락) -->
        <path d="M-13 -36 Q0 -40 13 -36 L19 0 L-19 0Z" />
        <!-- 머리 -->
        <circle cx="0" cy="-54" r="19" />
        <circle v-if="n.hair === 'bun'" cx="0" cy="-76" r="8" />
        <path v-if="n.hair === 'bob'" d="M-21 -54 Q-22 -78 0 -76 Q22 -78 21 -54 L21 -42 L-21 -42Z" />
        <path v-if="n.hair === 'hood'" d="M-22 -48 Q-24 -80 0 -82 Q24 -80 22 -48Z" />
        <template v-if="n.ears === 'cat'">
          <path d="M-16 -64 L-13 -84 L-3 -71Z" /><path d="M16 -64 L13 -84 L3 -71Z" />
        </template>
        <template v-if="n.ears === 'elf'">
          <path d="M-18 -56 L-30 -64 L-17 -49Z" /><path d="M18 -56 L30 -64 L17 -49Z" />
        </template>
        <!-- 눈만 살짝 -->
        <g :transform="`translate(${4 * n.face},-52)`" fill="#f4ead8" opacity="0.8">
          <ellipse cx="-5" cy="0" rx="1.8" ry="2.6" /><ellipse cx="5" cy="0" rx="1.8" ry="2.6" />
        </g>
      </g>
    </g>

    <!-- 캐릭터 -->
    <g v-for="c in actors" :key="c.id" class="actor" :class="{ calm: reducedMotion }" :transform="`translate(${c.x},${c.y})`"
       role="button" tabindex="0" :aria-label="`${c.short}: ${c.label}. 눌러서 상태 보기`"
       @click="$emit('select', c.id)" @keydown.enter.prevent="$emit('select', c.id)" @keydown.space.prevent="$emit('select', c.id)">
      <rect class="hit" x="-34" y="-110" width="68" height="130" fill="transparent" />
      <ellipse v-if="!c.inWater" cx="0" cy="1" rx="16" ry="4" fill="#000" opacity="0.28" />
      <g class="breathe">
        <g v-if="c.sprite">
          <image :href="c.sprite" style="image-rendering: pixelated" x="-32" y="-96" width="64" height="96" />
          <g v-if="c.acc.length" transform="translate(-32,-96)" shape-rendering="crispEdges">
            <rect v-for="(r, i) in c.acc" :key="i" :x="r[0]" :y="r[1]" :width="r[2]" height="1" :fill="r[3]" />
          </g>
        </g>
        <template v-else>
          <rect x="-15" y="-60" width="30" height="60" rx="9" :fill="c.color" />
          <g transform="translate(0,-44)"><ellipse cx="-4" cy="0" rx="1.8" ry="2.6" fill="#1a1410" /><ellipse cx="4" cy="0" rx="1.8" ry="2.6" fill="#1a1410" /></g>
        </template>
      </g>
    </g>
    <!-- 꼬마 친구: 바깥에서는 주인 옆에 가만히 (날개 달린 애는 조금 떠서 날갯짓) -->
    <g v-if="minion" class="minion" :transform="`translate(${minion.x},${minion.y})`" role="img" :aria-label="`${minion.name}: ${minion.ownerShort}을(를) 따라다니는 중`">
      <title>{{ minion.name }}</title>
      <ellipse cx="0" cy="1" :rx="(minion.img?.w ?? 24) / 3" ry="2.5" fill="#000" :opacity="minion.flying ? 0.16 : 0.26" />
      <g v-if="minion.img" :transform="`translate(0,${minion.flying ? -6 : 0}) scale(${minion.flip ? -1 : 1},1)`" :class="{ 'minion-flap': minion.flying && !reducedMotion }">
        <image :href="minion.img.href" :x="-minion.img.w / 2" :y="-minion.img.h" :width="minion.img.w" :height="minion.img.h" style="image-rendering: pixelated" />
      </g>
    </g>

    <!-- 온천: 물이 몸을 가린다 + 김 -->
    <template v-if="spot.id === 'spa'">
      <path :d="waterFront" fill="url(#spa-water)" :filter="tint ? `url(#tint-${spot.id})` : null" />
      <path :d="`M${POOL.cx - POOL.rx} ${POOL.cy} A${POOL.rx} ${POOL.ry} 0 0 1 ${POOL.cx + POOL.rx} ${POOL.cy}`" stroke="#d8f1ee" stroke-opacity="0.5" stroke-width="3" fill="none" />
      <g class="steam" :class="{ calm: reducedMotion }">
        <path v-for="s in steam" :key="`st${s.i}`" :d="`M${s.x} ${POOL.cy - 20} q-14 -30 0 -60 q14 -30 0 -60`" stroke="#fff" stroke-opacity="0.35"
              stroke-width="10" stroke-linecap="round" fill="none" :style="{ animationDelay: s.delay }" />
      </g>
    </template>

    <!-- 감정 아이콘 (온천 물보다 위) -->
    <g v-for="c in actors.filter((a) => a.emote)" :key="`em-${c.id}`" :transform="`translate(${c.x + 16},${c.y - 56}) scale(${uiScale})`" class="no-pointer">
      <EmoteIcon :key="c.emote.key" :kind="c.emote.kind" :calm="reducedMotion" />
    </g>
    <!-- 이름표 -->
    <g v-for="c in actors" :key="`tag-${c.id}`" :transform="`translate(${c.x},${c.y + 22 * uiScale}) scale(${uiScale})`" class="no-pointer">
      <PixelBubble :w="c.tagW" :h="20" :lines="[c.short]" variant="tag" :tail-on="false" transform="translate(0,8)" />
    </g>
    <g v-for="n in guests" :key="`ntag-${n.id}`" :transform="`translate(${n.x},${n.y + 22 * uiScale}) scale(${uiScale})`" class="no-pointer">
      <PixelBubble :w="n.tagW" :h="20" :lines="[n.short]" variant="guest" :tail-on="false" transform="translate(0,8)" />
    </g>

    <!-- 말풍선 -->
    <PixelBubble v-for="b in bubbleLayer" :key="`t-${b.id}`" part="tail" v-bind="b.px"
                 :transform="`translate(${b.x},${b.bottom}) scale(${uiScale})`" class="speech" />
    <PixelBubble v-for="b in bubbleLayer" :key="`b-${b.id}`" part="body" v-bind="b.px" :lines="b.lines" :style-name="b.style"
                 :transform="`translate(${b.x},${b.bottom}) scale(${uiScale})`" class="speech" />

  </svg>
</template>

<script>
import { spriteFor, CHAR_COLORS } from '../sprites.js'
import { accessoryRuns } from '../stage/accessories.js'
import { minionSprite, flipFor } from '../stage/minionArt.js'
import { BESIDE } from '../stage/minionFollow.js'
import { placeBubbles } from '../stage/overlap.js'
import PixelBubble, { bubbleSize } from './PixelBubble.vue'
import EmoteIcon from './EmoteIcon.vue'
import emoteMixin from './emoteMixin.js'

const W = 1000
const H = 560
const GROUND = 380
const POOL = { cx: 500, cy: 450, rx: 300, ry: 62 }
const SKY = {
  아침: ['#f2c98f', '#a9c7d6'],
  낮: ['#7fb0d6', '#bcd6e4'],
  저녁: ['#d9774f', '#6c5a86'],
  밤: ['#0d1228', '#232a4a'],
}
// 배경 그림(public/bg/*.png)은 낮 그림 한 장. 시간대는 색 행렬로 물들인다 (R,G,B 곱 + 더할 값)
const TINT = {
  아침: [1.05, 0.98, 0.9, 0.03, 0.02, 0],
  낮: null,
  저녁: [1, 0.78, 0.7, 0.02, 0, 0.02],
  밤: [0.32, 0.36, 0.55, 0.01, 0.02, 0.05],
}
// 등불 자리 (배경 그림 속 위치, 무대 좌표)
const LIGHTS = {
  spa: [{ x: 858, y: 225, r: 90 }],
  market: [58, 169, 279, 387, 499, 609, 719, 831, 941].map((x, i) => ({ x, y: [251, 260, 260, 251, 245, 243, 248, 254, 256][i], r: 46 })),
}
// 바깥 인물이 서는 자리 (캐릭터는 가운데, 인물은 양옆)
const GUEST_X = [790, 210, 900]
function wrap(text, max = 16) {
  const out = []
  let line = ''
  for (const word of text.split(' ')) {
    if ((line + ' ' + word).trim().length > max && line) { out.push(line); line = word }
    else line = (line + ' ' + word).trim()
    while (line.length > max) { out.push(line.slice(0, max)); line = line.slice(max) }
  }
  if (line) out.push(line)
  return out.slice(0, 4)
}
// 그때그때 같은 모양이 나오게 고정된 의사 난수
const seeded = (n, f) => Array.from({ length: n }, (_, i) => f(i, ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1))

export default {
  name: 'OutsideStage',
  components: { PixelBubble, EmoteIcon },
  mixins: [emoteMixin],
  props: {
    spot: { type: Object, required: true }, // { id, label }
    snapshot: { type: Object, required: true },
    uiScale: { type: Number, default: 1 },
    reducedMotion: { type: Boolean, default: false },
    bubbles: { type: Array, default: () => [] },
  },
  emits: ['select'],
  data() {
    return {
      W, H, GROUND, POOL,
      stars: seeded(40, (i, r) => ({ i, x: (i * 97) % W, y: 20 + r * (GROUND - 160), r: 0.8 + r * 1.4, o: 0.4 + r * 0.5 })),
      steam: seeded(5, (i, r) => ({ i, x: POOL.cx - 220 + i * 110 + r * 30, delay: `${(r * 3).toFixed(2)}s` })),
      fireflies: seeded(14, (i, r) => ({ i, x: (i * 71) % W, y: GROUND - 120 + r * 160, delay: `${(r * 3).toFixed(2)}s` })),
      butterflies: seeded(3, (i, r) => ({ i, x: 200 + i * 220, y: GROUND - 40 - r * 60, delay: `${(r * 2).toFixed(2)}s` })),
    }
  },
  computed: {
    time() { return this.snapshot.time },
    night() { return this.time.slot === '밤' },
    lit() { return this.night || this.time.slot === '저녁' },
    lights() { return LIGHTS[this.spot.id] ?? [] },
    // feColorMatrix 값. 비·눈·흐림이면 채도와 밝기를 조금 눌러 회색빛으로
    tint() {
      let [r, g, b, ar, ag, ab] = TINT[this.time.slot] ?? [1, 1, 1, 0, 0, 0]
      const w = this.time.weather
      const k = w === '비' ? 0.72 : w === '흐림' ? 0.82 : w === '눈' ? 0.88 : 1
      if (k === 1 && !TINT[this.time.slot]) return null
      const grey = (1 - k) * 0.42
      r *= k; g *= k; b *= k; ar += grey * (r + 0.1); ag += grey * (g + 0.1); ab += grey * (b + 0.15)
      const f = (n) => +n.toFixed(3)
      return `${f(r)} 0 0 0 ${f(ar)}  0 ${f(g)} 0 0 ${f(ag)}  0 0 ${f(b)} 0 ${f(ab)}  0 0 0 1 0`
    },
    sky() {
      const [a, b] = SKY[this.time.slot] ?? SKY.낮
      return this.time.weather === '비' || this.time.weather === '눈' ? [this.dim(a), this.dim(b)] : [a, b]
    },
    here() { return this.snapshot.chars.filter((c) => c.where === this.spot.id) },
    actors() {
      const list = this.here
      const spa = this.spot.id === 'spa'
      const gap = spa ? 120 : 90
      return list.map((c, i) => {
        const x = W / 2 + (i - (list.length - 1) / 2) * gap
        return {
          id: c.id, short: c.short, activity: c.activity, label: c.activity?.label ?? '외출',
          x, y: this.groundY, inWater: spa,
          sprite: spriteFor(c.id, 'stand', 0), acc: accessoryRuns(c.id, 'stand', 0, c.wearing), color: CHAR_COLORS[c.id] ?? '#ccc',
          tagW: 18 + c.short.length * 13,
          emote: this.emoteFor(c),
        }
      })
    },
    inWater() { return this.spot.id === 'spa' },
    // 따라다니는 주인이 이 장소에 있으면 그 옆 (뒤쪽 = 가운데에서 먼 쪽)
    minion() {
      const m = this.snapshot.minion
      const owner = m && this.actors.find((a) => a.id === m.owner)
      if (!owner) return null
      const side = owner.x >= W / 2 ? 1 : -1
      return { ...m, ownerShort: owner.short, x: owner.x + side * (BESIDE + 6), y: owner.y, img: minionSprite(m.id), flip: flipFor(m.id, -side) }
    },
    groundY() { return this.inWater ? POOL.cy + 4 : this.spot.id === 'lake' ? GROUND + 150 : GROUND + 70 },
    guests() {
      const people = this.snapshot.npcs?.[this.spot.id]?.people ?? []
      return people.slice(0, GUEST_X.length).map((n, i) => {
        const x = GUEST_X[i]
        return {
          id: n.id, short: n.short, x, y: this.groundY, s: n.look?.size ?? 1, hair: n.look?.hair, ears: n.look?.ears,
          fill: this.shade(n.look?.color ?? '#3a3a44'), face: x > W / 2 ? -1 : 1, // 가운데(캐릭터 쪽)를 본다
          tagW: 18 + n.short.length * 13,
        }
      })
    },
    // 말풍선: 여기 있는 캐릭터와 인물의 말만
    bubbleLayer() {
      const s = this.uiScale
      const heads = [
        ...this.actors.map((c) => ({ id: c.id, x: c.x, top: c.y - 58 })),
        ...this.guests.map((n) => ({ id: n.id, x: n.x, top: n.y - 80 * n.s })),
      ]
      const by = {}
      for (const b of this.bubbles) by[b.speaker] = b
      const list = heads.filter((h) => by[h.id]).map((h) => {
        const b = by[h.id]
        const lines = wrap(b.style === 'gesture' ? `(${b.text})` : b.text)
        const sz = bubbleSize(lines)
        return { id: h.id, ax: h.x, x: h.x, bottom: h.top - 14, w: sz.w * s, h: sz.h * s, lines, style: b.style }
      })
      return placeBubbles(list, { minX: 4, maxX: W - 4, minY: 4, pad: 4 * s }).map((b) => {
        const w = b.w / s
        const h = b.h / s
        const tx = (b.ax - b.x) / s
        const ty = b.lift / s + 9
        const base = Math.min(Math.max(tx, -w / 2 + 12), w / 2 - 12)
        return { id: b.id, x: b.x, bottom: b.bottom, lift: b.lift, w, h, lines: b.lines, style: b.style, px: { w, h, tx, ty, base } }
      })
    },
    // 탕 앞쪽 절반 + 물에 잠긴 몸 (캐릭터 허리 아래를 가린다)
    waterFront() {
      const { cx, cy, rx, ry } = POOL
      const top = cy - 18 // 캐릭터 그림(64×96) 아래쪽에 몸이 있어서, 어깨 아래만 잠기게
      return `M${cx - rx} ${cy} L${cx - rx + 10} ${top} L${cx + rx - 10} ${top} L${cx + rx} ${cy} A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}Z`
    },
    drops() {
      if (this.reducedMotion || (this.time.weather !== '비' && this.time.weather !== '눈')) return []
      return seeded(60, (i, r) => ({ i, x: (i * 53) % W, y: r * GROUND, delay: `${(r * 2).toFixed(2)}s` }))
    },
  },
  methods: {
    // 완만한 언덕 실루엣 path (y: 밑선, amp: 높이, n: 봉우리 수)
    hills(y, amp, n) {
      let d = `M0 ${y}`
      for (let k = 0; k < n; k++) {
        const x0 = (W / n) * k
        d += ` Q${x0 + W / n / 2} ${y - amp * (k % 2 ? 0.7 : 1.2)} ${x0 + W / n} ${y}`
      }
      return `${d} V${GROUND + 2} H0Z`
    },
    dim(hex) {
      const p = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
      return `rgb(${p.map((v) => Math.round(v * 0.7 + 110 * 0.3)).join(',')})`
    },
    // 밤이면 어둡게
    shade(hex) {
      if (!this.night) return hex
      const p = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
      return `rgb(${p.map((v) => Math.round(v * 0.45 + 20)).join(',')})`
    },
  },
}
</script>

<style scoped>
.speech { pointer-events: none; }
.pixel { image-rendering: pixelated; }
.minion-flap image { animation: minion-flap 0.5s steps(2) infinite; }
@keyframes minion-flap { 50% { transform: translateY(-2px); } }
.glow { mix-blend-mode: screen; pointer-events: none; }
.speech-text { font: 14px 'Gowun Dodum', sans-serif; fill: #231d18; }
.speech-text.gesture { font-style: italic; fill: #5a4a3c; }
.speech-text.silent { fill: #5a4a3c; letter-spacing: 0.1em; }
.tag { font: 13px 'Gowun Dodum', sans-serif; fill: #f6f1e8; }
.tag.guest-tag { fill: #2a221c; }
/* 비·눈 (무대와 같은 모양) */
.weather line { stroke: #cfd8e3; stroke-opacity: 0.55; stroke-width: 1.4; animation: out-fall 0.9s linear infinite; }
.weather circle { fill: #fff; opacity: 0.85; animation: out-drift 4s linear infinite; }
.calm .weather line, .calm .weather circle { animation: none; }
@keyframes out-fall { from { transform: translateY(-30px); } to { transform: translateY(40px); } }
@keyframes out-drift { from { transform: translate(0, -20px); } to { transform: translate(8px, 30px); } }
</style>
