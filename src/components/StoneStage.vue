<template>
  <svg class="stage" :viewBox="`0 ${STAGE.top} ${STAGE.w} ${STAGE.h}`" preserveAspectRatio="xMidYMid meet" role="img"
       :aria-label="`돌의 집 단면. ${time.slot}, ${time.weather}`">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" :stop-color="sky[0]" />
        <stop offset="1" :stop-color="sky[1]" />
      </linearGradient>
      <radialGradient id="lamp" cx="0.5" cy="0.25" r="0.7">
        <stop offset="0" stop-color="rgb(255,196,120)" stop-opacity="0.55" />
        <stop offset="0.55" stop-color="rgb(255,196,120)" stop-opacity="0.18" />
        <stop offset="1" stop-color="rgb(255,196,120)" stop-opacity="0" />
      </radialGradient>
      <pattern id="brick" width="40" height="20" patternUnits="userSpaceOnUse">
        <path d="M0 0H40M0 10H40M0 20H40M20 0V10M0 10V20M40 10V20" stroke="#000" stroke-opacity="0.13" stroke-width="1" fill="none" />
      </pattern>
      <!-- 바닥·계단 나무 무늬: 거실 그림 바닥에서 잘라 온 판자 -->
      <pattern id="plank-px" width="120" height="14" patternUnits="userSpaceOnUse">
        <image :href="'bg/house/plank.png'" width="120" height="14" class="pixel" />
      </pattern>
      <!-- 집 바깥(지붕·땅) 시간대 색: 바깥 장소와 같은 값 -->
      <filter v-if="exteriorTint" id="ext-tint" color-interpolation-filters="sRGB">
        <feColorMatrix type="matrix" :values="exteriorTint" />
      </filter>
      <!-- 하늘(지붕 위·집 양옆)만: 계절 입자가 집 안으로 안 들어가게 -->
      <clipPath id="sky-clip"><polygon :points="skyClip" /></clipPath>
      <clipPath id="attic-clip"><polygon :points="atticPoints" /></clipPath>
      <clipPath id="house"><rect x="40" y="70" width="920" height="530" /><polygon :points="atticPoints" /></clipPath>
    </defs>

    <!-- 하늘 · 땅 -->
    <rect x="0" :y="STAGE.top" :width="STAGE.w" :height="GROUND_Y - STAGE.top" fill="url(#sky)" />
    <g v-if="weatherDrops.length" class="weather" :class="time.weather === '눈' ? 'snow' : 'rain'">
      <template v-for="d in weatherDrops" :key="d.i">
        <line v-if="time.weather === '비'" :x1="d.x" :y1="d.y" :x2="d.x - 4" :y2="d.y + 14" :style="{ animationDelay: d.delay }" />
        <circle v-else :cx="d.x" :cy="d.y" r="2.2" :style="{ animationDelay: d.delay }" />
      </template>
    </g>
    <g v-if="pixelRooms" :filter="exteriorTint ? 'url(#ext-tint)' : null">
      <!-- 땅: 그림 한 장 + 좌우 반전 한 장 (이음매가 안 보이게), 그 아래는 흙색 -->
      <rect x="0" :y="GROUND_Y" :width="STAGE.w" :height="STAGE.top + STAGE.h - GROUND_Y" fill="#261914" />
      <image :href="'bg/house/ground.png'" x="0" :y="GROUND_Y - 8" width="500" height="189" preserveAspectRatio="none" class="pixel" />
      <image :href="'bg/house/ground.png'" x="-1000" :y="GROUND_Y - 8" width="500" height="189" preserveAspectRatio="none" class="pixel" transform="scale(-1,1)" />
      <!-- 쌓인 눈 · 눈사람 (겨울) -->
      <g v-if="decor.snow" class="snow-cover">
        <rect v-for="(r, i) in groundSnowRects" :key="`gs${i}`" :x="r.x" :y="r.y" :width="r.w" :height="r.h" :fill="r.shade ? '#d5deeb' : '#f4f7fb'" />
      </g>
      <image v-if="decor.snowman" v-bind="decor.snowman === 'done' ? DECO.snowman : DECO.snowmanBuilding"
             :href="decor.snowman === 'done' ? 'deco/snowman.png' : 'deco/snowman-building.png'" class="pixel" />
      <image v-if="decor.pumpkin" v-bind="DECO.pumpkin" :href="'deco/pumpkin.png'" class="pixel" />
    </g>
    <template v-else>
      <rect x="0" :y="GROUND_Y" :width="STAGE.w" :height="STAGE.top + STAGE.h - GROUND_Y" fill="#2b2622" />
      <path :d="`M0 ${GROUND_Y}H${STAGE.w}`" :stroke="pal.groundLine" stroke-width="3" />
    </template>

    <!-- 지붕 -->
    <g v-if="pixelRooms" :filter="exteriorTint ? 'url(#ext-tint)' : null">
      <!-- 지붕: 왼쪽 반 그림 + 좌우 반전 -->
      <!-- 그림 속 지붕 아랫단(213px)이 처마(74)에, 오른쪽 끝(488px)이 꼭대기(500)에 오게 1:1 로 놓는다 -->
      <image :href="'bg/house/roof.png'" x="12" y="-139" width="500" height="224" class="pixel" />
      <image :href="'bg/house/roof.png'" x="-988" y="-139" width="500" height="224" class="pixel" transform="scale(-1,1)" />
      <g v-if="decor.snow" class="snow-cover">
        <rect v-for="(r, i) in roofSnowRects" :key="`rs${i}`" :x="r.x" :y="r.y" :width="r.w" :height="r.h" :fill="r.shade ? '#d5deeb' : '#f4f7fb'" />
      </g>
    </g>
    <!-- 픽셀 방이 꺼졌을 때만 쓰는 평면 지붕 (위 픽셀 지붕 g 의 v-else) -->
    <template v-else>
      <polygon :points="`20,74 500,${ROOF_PEAK} 980,74`" :fill="pal.roof" />
      <polygon :points="`20,74 500,${ROOF_PEAK} 500,${ROOF_PEAK + 14} 44,74`" :fill="pal.roofEdge" />
    </template>
    <!-- 계절 입자: 봄 꽃잎 · 가을 낙엽 · 여름 반딧불이 -->
    <g v-if="particles.length" class="season-fx" clip-path="url(#sky-clip)" :class="{ calm: reducedMotion }">
      <rect v-for="(f, i) in particles" :key="`sp${i}`" :class="f.kind" :x="f.x" :y="f.y" :width="f.w" :height="f.h" :fill="f.color"
            :style="{ animationDelay: `${f.delay.toFixed(2)}s`, animationDuration: `${f.dur.toFixed(2)}s` }" />
    </g>
    <!-- 다락방 (지붕 밑 공간) -->
    <polygon :points="atticPoints" :fill="roomFill('attic')" />
    <polygon :points="atticPoints" :fill="pal.texture" />
    <!-- 다락방 그림(박공 400×198)은 1:1 로 바닥(60)에 맞추고, 지붕 처마 판자 밑 오각형으로 잘라 낸다 -->
    <image v-if="pixelRooms" :href="'bg/house/attic.png'" :x="ROOMS.attic.x" :y="60 - 198" :width="ROOMS.attic.w" height="198"
           preserveAspectRatio="none" class="pixel" clip-path="url(#attic-clip)" />
    <text :x="ROOMS.attic.x + 10" :y="atticWallTop + 20" class="room-label" :style="{ fontSize: `${15 * uiScale}px` }">{{ roomLabels.attic }}</text>

    <!-- 벽 · 방 -->
    <rect x="40" y="70" width="920" height="530" :fill="pal.wall" />
    <g v-for="(r, id) in boxRooms" :key="id">
      <rect :x="r.x" :y="r.y" :width="r.w" :height="r.h" :fill="roomFill(id)" />
      <rect :x="r.x" :y="r.y" :width="r.w" :height="r.h" :fill="pal.texture" />
      <!-- 방 그림 (PixelLab 픽셀아트, 방 크기 그대로 1:1) -->
      <image v-if="pixelRooms" :href="`bg/house/${id}.png`" :x="r.x" :y="r.y" :width="r.w" :height="r.h"
             preserveAspectRatio="none" class="pixel" />
      <text :x="r.x + 10" :y="r.y + 20" class="room-label" :style="{ fontSize: `${15 * uiScale}px` }">{{ roomLabels[id] }}</text>
    </g>
    <!-- 계단실 -->
    <rect :x="STAIR.x" y="70" :width="STAIR.w" height="530" :fill="pal.stair" />
    <g v-if="pixelRooms">
      <!-- 계단실 벽 (층마다 한 장) + 나무 계단 덩어리 -->
      <image v-for="(y, i) in [70, 250, 430]" :key="`sw${i}`" :href="`bg/house/stairwell${i + 1}.png`" :x="STAIR.x" :y="y"
             :width="STAIR.w" height="170" preserveAspectRatio="none" class="pixel" :class="{ basement: i === 2 }" />
      <!-- 다락 계단도 아래층 계단처럼 판자 덩어리로 (칸 수는 예전 사다리와 같은 6칸) -->
      <path :d="stairBlock(60, 240, 6)" fill="url(#plank-px)" class="stair-block" />
      <path v-for="[t, b] in [[240, 420], [420, 600]]" :key="`st${t}`" :d="stairBlock(t, b)" fill="url(#plank-px)" class="stair-block" />
    </g>
    <template v-else>
      <path :d="stairPath(60, 240, 6)" class="stairs ladder" />
      <path :d="stairPath(240, 420)" class="stairs" />
      <path :d="stairPath(420, 600)" class="stairs" />
    </template>
    <!-- 층 슬래브 -->
    <g>
      <rect v-for="y in [240, 420, 600]" :key="y" x="34" :y="y" width="932" height="10" :fill="pixelRooms ? 'url(#plank-px)' : pal.slab" class="slab" />
      <rect :x="ROOMS.attic.x - 6" y="60" :width="ROOMS.attic.w + 12" height="10" :fill="pixelRooms ? 'url(#plank-px)' : pal.slab" class="slab" />
    </g>

    <!-- 장식 창문 (방 그림이 없을 때만: 그림 안에 창문·가구가 들어 있다) -->
    <g v-for="dw in pixelRooms ? [] : DECOR_WINDOWS" :key="dw.room">
      <rect :x="dw.x - 24" :y="ROOMS[dw.room].y + 34" width="48" height="52" rx="22" fill="#2a2724" />
      <rect :x="dw.x - 19" :y="ROOMS[dw.room].y + 39" width="38" height="42" rx="18" :fill="windowFill" />
    </g>

    <!-- 가구 -->
    <g v-for="o in pixelRooms ? [] : furniture" :key="o.key" :transform="`translate(${o.x},${o.fy})`">
      <template v-if="o.kind === 'bed'">
        <rect :x="-o.w / 2" y="-30" :width="o.w" height="22" rx="4" fill="#6d5a48" />
        <rect :x="-o.w / 2 + 4" y="-38" :width="o.w - 8" height="12" rx="5" fill="#cfc6b8" />
        <rect :x="-o.w / 2 + 6" y="-46" width="30" height="12" rx="5" fill="#ebe4d8" />
        <rect v-if="o.w > 120" :x="-o.w / 2 + 40" y="-46" width="30" height="12" rx="5" fill="#ebe4d8" />
        <rect :x="-o.w / 2" y="-8" width="8" height="8" fill="#4a3d31" /><rect :x="o.w / 2 - 8" y="-8" width="8" height="8" fill="#4a3d31" />
      </template>
      <template v-else-if="o.kind === 'sofa'">
        <rect :x="-o.w / 2" y="-40" :width="o.w" height="22" rx="8" fill="#6b4d4a" />
        <rect :x="-o.w / 2" y="-24" :width="o.w" height="18" rx="5" fill="#80605b" />
        <rect :x="-o.w / 2 - 6" y="-30" width="12" height="26" rx="5" fill="#5c413e" /><rect :x="o.w / 2 - 6" y="-30" width="12" height="26" rx="5" fill="#5c413e" />
      </template>
      <template v-else-if="o.kind === 'fireplace'">
        <rect :x="-o.w / 2" :y="-o.h" :width="o.w" :height="o.h" fill="#5e5852" />
        <rect :x="-o.w / 2 - 6" :y="-o.h - 6" :width="o.w + 12" height="8" fill="#6c665f" />
        <rect :x="-20" y="-40" width="40" height="40" rx="3" fill="#1d1a18" />
        <path class="flame" d="M-12 0 Q-10 -22 0 -30 Q4 -16 12 -24 Q14 -8 12 0Z" fill="#ff9a3c" />
        <path d="M-6 0 Q-4 -12 2 -16 Q6 -6 6 0Z" fill="#ffd36e" />
      </template>
      <template v-else-if="o.kind === 'window'">
        <rect :x="-o.w / 2 - 5" y="-148" :width="o.w + 10" height="78" rx="28" fill="#2a2724" />
        <rect :x="-o.w / 2" y="-143" :width="o.w" height="68" rx="25" :fill="windowFill" />
        <path :d="`M0 -143V-75M${-o.w / 2} -108H${o.w / 2}`" stroke="#2a2724" stroke-width="3" />
      </template>
      <template v-else-if="o.kind === 'easel'">
        <path :d="`M-16 0L-4 ${-o.h}M16 0L4 ${-o.h}M0 ${-o.h + 6}V0`" stroke="#7a5f45" stroke-width="4" stroke-linecap="round" />
        <rect x="-20" :y="-o.h + 4" width="40" height="34" fill="#efe7d6" stroke="#5a4633" stroke-width="3" />
        <circle cx="-6" :cy="-o.h + 18" r="6" fill="#9b6bff" opacity="0.8" /><circle cx="7" :cy="-o.h + 26" r="5" fill="#ff8a3d" opacity="0.8" />
      </template>
      <template v-else-if="o.kind === 'roundwin'">
        <circle cx="0" cy="-70" :r="o.w / 2 + 5" fill="#2a2724" />
        <circle cx="0" cy="-70" :r="o.w / 2" :fill="windowFill" />
        <path :d="`M0 ${-70 - o.w / 2}V${-70 + o.w / 2}M${-o.w / 2} -70H${o.w / 2}`" stroke="#2a2724" stroke-width="3" />
      </template>
      <template v-else-if="o.kind === 'stove'">
        <rect :x="-o.w / 2" :y="-o.h" :width="o.w" :height="o.h" rx="3" fill="#3a3633" />
        <rect :x="-o.w / 2 + 8" :y="-o.h + 18" :width="o.w - 16" height="18" rx="2" fill="#ff8a3c" opacity="0.7" />
        <rect x="-14" :y="-o.h - 14" width="28" height="14" rx="3" fill="#7a6e63" />
      </template>
      <template v-else-if="o.kind === 'table' || o.kind === 'desk' || o.kind === 'sewing' || o.kind === 'maptable'">
        <rect :x="-o.w / 2" :y="-o.h" :width="o.w" height="7" rx="2" fill="#7a5f45" />
        <rect :x="-o.w / 2 + 4" :y="-o.h + 7" width="6" :height="o.h - 7" fill="#5a4633" />
        <rect :x="o.w / 2 - 10" :y="-o.h + 7" width="6" :height="o.h - 7" fill="#5a4633" />
        <rect v-if="o.kind === 'maptable'" :x="-o.w / 2 + 10" :y="-o.h - 3" :width="o.w - 20" height="4" fill="#d9c9a2" />
        <circle v-if="o.kind === 'sewing'" cx="10" :cy="-o.h - 6" r="6" fill="#c46a8a" />
        <rect v-if="o.kind === 'desk'" x="-8" :y="-o.h - 12" width="14" height="12" fill="#d9cfbf" />
      </template>
      <template v-else-if="o.kind === 'basin'">
        <rect x="-3" :y="-o.h + 10" width="6" :height="o.h - 10" fill="#8a8178" />
        <path :d="`M${-o.w / 2} ${-o.h + 10} Q0 ${-o.h + 30} ${o.w / 2} ${-o.h + 10}Z`" fill="#b9c4c8" />
      </template>
      <template v-else-if="o.kind === 'crates'">
        <rect :x="-o.w / 2" y="-40" width="48" height="40" fill="#7d6347" /><rect :x="-o.w / 2 + 52" y="-34" width="40" height="34" fill="#6d553c" />
        <rect :x="-o.w / 2 + 14" y="-66" width="36" height="26" fill="#8a6e50" />
      </template>
      <template v-else-if="o.kind === 'rack'">
        <rect :x="-o.w / 2" :y="-o.h" :width="o.w" height="6" fill="#5a4633" /><rect :x="-o.w / 2" y="-10" :width="o.w" height="6" fill="#5a4633" />
        <line v-for="k in 4" :key="k" :x1="-o.w / 2 + k * 13" :y1="-o.h - 8" :x2="-o.w / 2 + k * 13" y2="-4" stroke="#a9b3b8" stroke-width="3" />
      </template>
      <template v-else-if="o.kind === 'dummy'">
        <rect x="-3" y="-60" width="6" height="60" fill="#5a4633" />
        <ellipse cx="0" cy="-44" rx="16" ry="20" fill="#b89a68" />
        <circle cx="0" cy="-70" r="10" fill="#c7aa76" />
        <rect x="-26" y="-50" width="52" height="5" fill="#5a4633" />
      </template>
      <template v-else-if="o.kind === 'door'">
        <rect :x="-o.w / 2 - 5" :y="-o.h - 5" :width="o.w + 10" :height="o.h + 5" rx="24" fill="#2a2724" />
        <rect :x="-o.w / 2" :y="-o.h" :width="o.w" :height="o.h" rx="22" fill="#6a4a30" />
        <rect :x="-o.w / 2 + 6" :y="-o.h + 10" :width="o.w - 12" height="20" rx="9" :fill="windowFill" />
        <circle :cx="o.w / 2 - 10" cy="-48" r="3" fill="#d9b36a" />
      </template>
    </g>

    <!-- 크리스마스 장식: 트리(꾸미는 중이면 빈 나무) · 선물 · 현관 화환 -->
    <g v-if="decor.tree">
      <image :href="decor.tree === 'done' ? 'deco/tree.png' : 'deco/tree-bare.png'" :x="DECO.tree.x" :y="DECO.tree.y" :width="DECO.tree.w" :height="DECO.tree.h" class="pixel" />
      <image v-if="decor.tree === 'done'" :href="'deco/wreath.png'" :x="DECO.wreath.x" :y="DECO.wreath.y" :width="DECO.wreath.w" :height="DECO.wreath.h" class="pixel" />
    </g>
    <image v-if="decor.presents" :href="'deco/presents.png'" :x="DECO.presents.x" :y="DECO.presents.y" :width="DECO.presents.w" :height="DECO.presents.h" class="pixel" />
    <!-- 여름엔 벽난로를 끈다 (방 그림에 그려진 불 위에 꺼진 벽난로 조각) -->
    <image v-if="pixelRooms && snapshot.season?.name === '여름'" v-bind="DECO.fireplaceCold" :href="'deco/fireplace-cold.png'" class="pixel" />
    <!-- 계절 장식: 봄 꽃병 · 여름 풍경 · 가을 수확 바구니 -->
    <image v-if="decor.flowers" v-bind="DECO.flowers" :href="'deco/flowers.png'" class="pixel" />
    <image v-if="decor.windchime" v-bind="DECO.windchime" :href="'deco/windchime.png'" class="pixel chime" :class="{ calm: reducedMotion }" />
    <image v-if="decor.harvest" v-bind="DECO.harvest" :href="'deco/harvest.png'" class="pixel" />
    <!-- 풀밭에서 꺾어 온 들꽃 꽃병 (겨울엔 호랑가시 가지), 이틀 뒤 치운다 -->
    <image v-if="decor.vase" v-bind="DECO.vase" :href="decor.vaseVariant === 'holly' ? 'deco/vase-holly.png' : 'deco/vase-wild.png'" class="pixel" />

    <!-- 시간대 빛 (집 안) -->
    <rect x="40" y="70" width="920" height="350" :fill="timeOverlay" class="overlay" />
    <polygon :points="atticPoints" :fill="timeOverlay" class="overlay" />
    <rect x="40" y="430" width="920" height="170" :fill="basementOverlay" class="overlay" />
    <!-- 램프: 사람이 있는 방만 따뜻하게 -->
    <g clip-path="url(#house)">
      <g v-for="(r, id) in ROOMS" :key="`lamp-${id}`">
        <rect :x="r.x" :y="r.y" :width="r.w" :height="r.h" fill="url(#lamp)" class="lamp" :class="{ on: litRooms.has(id) }" />
        <template v-if="id !== 'entrance'">
          <line :x1="r.x + r.w / 2" :y1="r.y" :x2="r.x + r.w / 2" :y2="r.y + 18" stroke="#2a2724" stroke-width="2" />
          <circle :cx="r.x + r.w / 2" :cy="r.y + 22" r="6" :fill="litRooms.has(id) ? '#ffd28a' : '#5a5550'" />
        </template>
      </g>
    </g>

    <!-- 반짝이는 전구 (밤에도 밝게: 시간대 빛 위에 그린다) -->
    <g v-if="decor.tree === 'done'" class="twinkle" :class="{ calm: reducedMotion }">
      <image :href="'deco/tree-lights-a.png'" :x="DECO.tree.x" :y="DECO.tree.y" :width="DECO.tree.w" :height="DECO.tree.h" class="pixel blink-a" />
      <image :href="'deco/tree-lights-b.png'" :x="DECO.tree.x" :y="DECO.tree.y" :width="DECO.tree.w" :height="DECO.tree.h" class="pixel blink-b" />
      <g v-for="(b, i) in roofLightDots" :key="`rl${i}`" :class="b.group ? 'blink-b' : 'blink-a'">
        <circle v-if="dark" :cx="b.x + 2" :cy="b.y + 2" r="6" :fill="b.color" opacity="0.3" />
        <rect :x="b.x" :y="b.y" width="4" height="4" :fill="b.color" />
      </g>
    </g>

    <!-- 캐릭터 -->
    <g v-for="c in actors" :key="c.id" class="actor" :class="[`pose-${c.pose}`, { calm: reducedMotion }]"
       :transform="`translate(${c.x},${c.y})`" role="button" tabindex="0"
       :aria-label="`${c.short}: ${c.label}. 눌러서 상태 보기`"
       @click="$emit('select', c.id)" @keydown.enter.prevent="$emit('select', c.id)" @keydown.space.prevent="$emit('select', c.id)">
      <rect class="hit" x="-30" :y="-c.h - 34" width="60" :height="c.h + 54" fill="transparent" />
      <ellipse cx="0" cy="1" :rx="c.pose === 'lie' ? 28 : 16" ry="4" fill="#000" opacity="0.28" />
      <!-- 몸짓: 기분에 따라 걸음 높이·숨쉬기 빠르기·처짐이 다르다 (stage/emotes.js MOOD_GAIT) -->
      <g :class="c.pose === 'walk' ? `step${c.frame}` : ['breathe', c.gaitClass]" :style="c.bodyStyle">
        <g v-if="c.sprite" :transform="c.facing < 0 && (c.pose === 'walk' || c.pose === 'lie') ? 'scale(-1,1)' : ''">
          <image :href="c.sprite" style="image-rendering: pixelated" :x="-32" :y="-96" width="64" height="96" />
          <!-- 받은 악세사리 (그림 칸 1칸 = 1) -->
          <g v-if="c.acc.length" transform="translate(-32,-96)" shape-rendering="crispEdges">
            <rect v-for="(r, i) in c.acc" :key="i" :x="r[0]" :y="r[1]" :width="r[2]" height="1" :fill="r[3]" />
          </g>
          <!-- 손에 든 도구 (요리·저녁·쿠키·씻기, stage/tools.js) -->
          <g v-if="c.tool.length" transform="translate(-32,-96)" shape-rendering="crispEdges">
            <g class="tool-stir" :class="{ calm: reducedMotion }">
              <rect v-for="(r, i) in c.tool" :key="i" :x="r[0]" :y="r[1]" :width="r[2]" height="1" :fill="r[3]" />
            </g>
          </g>
          <!-- 비눗방울 퐁퐁 -->
          <g v-if="c.bubbles" :transform="`translate(${c.bubbles.x - 32},${c.bubbles.y - 96})`" shape-rendering="crispEdges" class="soap-bubbles" :class="{ calm: reducedMotion }">
            <g v-for="b in SOAP_BUBBLES" :key="b.i" class="soap-bubble" :style="{ animationDelay: `${b.delay}s`, '--bx': `${b.dx}px` }">
              <g :transform="`translate(${b.x},0) scale(${b.s})`">
                <rect x="1" y="0" width="3" height="1" fill="#e9f6ff" /><rect x="0" y="1" width="1" height="3" fill="#e9f6ff" />
                <rect x="4" y="1" width="1" height="3" fill="#9fd3f0" /><rect x="1" y="4" width="3" height="1" fill="#9fd3f0" />
                <rect x="1" y="1" width="1" height="1" fill="#ffffff" />
                <rect x="1" y="1" width="3" height="3" fill="#cfeaff" opacity="0.35" />
              </g>
            </g>
          </g>
        </g>
        <template v-else>
          <rect :x="c.box.x" :y="c.box.y" :width="c.box.w" :height="c.box.h" :rx="c.pose === 'lie' ? 8 : 9" :fill="c.color" />
          <rect :x="c.box.x" :y="c.box.y" :width="c.box.w" :height="Math.min(10, c.box.h / 3)" :rx="c.pose === 'lie' ? 8 : 9" fill="#fff" opacity="0.22" />
          <g class="eyes" :transform="`translate(${c.eye.x},${c.eye.y})`">
            <template v-if="c.pose === 'lie'"><path d="M-6 0h4M3 0h4" stroke="#1a1410" stroke-width="2" stroke-linecap="round" /></template>
            <template v-else><ellipse cx="-4" cy="0" rx="1.8" ry="2.6" fill="#1a1410" /><ellipse cx="4" cy="0" rx="1.8" ry="2.6" fill="#1a1410" /></template>
          </g>
          <template v-if="c.pose === 'walk'">
            <rect :x="c.frame ? -9 : -3" y="-4" width="6" height="5" rx="2" :fill="c.color" />
            <rect :x="c.frame ? 3 : 4" y="-4" width="6" height="5" rx="2" :fill="c.color" />
          </template>
        </template>
      </g>
      <!-- 감정 아이콘: 머리 오른쪽 위 -->
      <g v-if="c.emote" :transform="`translate(${c.pose === 'lie' ? 34 : 16},${-c.h + 2}) scale(${uiScale})`">
        <EmoteIcon :key="c.emote.key" :kind="c.emote.kind" :calm="reducedMotion" />
      </g>
      <!-- 이름표 -->
      <g v-if="nameTags === 'always' || c.id === selectedId" :transform="`translate(0,${(c.pose === 'lie' ? 16 : 18) * uiScale}) scale(${uiScale})`">
        <PixelBubble :w="c.tagW" :h="20" :lines="[c.short]" variant="tag" :tail-on="false" transform="translate(0,8)" />
      </g>
      <!-- 아이콘 풍선 -->
      <g v-if="c.gift && !c.bubble" :transform="`translate(${c.pose === 'lie' ? 18 : 0},${-c.h - 18 * uiScale}) scale(${uiScale})`" class="icon-bubble">
        <!-- 선물: 글자 대신 픽셀 그림 -->
        <PixelBubble :w="c.iconW" :h="GIFT_BUBBLE_H" :lines="[]" :tx="0" :ty="6" :base="0" transform="translate(0,7)" />
        <g :transform="`translate(0,${7 - GIFT_BUBBLE_H / 2})`"><GiftIcon :id="c.gift" :cell="2" /></g>
      </g>
      <g v-else-if="c.icon && !c.bubble" :transform="`translate(${c.pose === 'lie' ? 18 : 0},${-c.h - 18 * uiScale}) scale(${uiScale})`" class="icon-bubble">
        <PixelBubble :w="c.iconW" :h="22" :lines="[c.icon]" :tx="0" :ty="6" :base="0" transform="translate(0,7)" />
      </g>
    </g>

    <!-- 꼬마 친구 (주인 뒤를 졸졸, stage/minionFollow.js). 사람보다 앞에 그린다 -->
    <g v-if="minion" class="minion" :transform="`translate(${minion.x},${minion.y})`" role="img" :aria-label="`${minion.name}: ${ownerShort}을(를) 따라다니는 중`">
      <title>{{ minion.name }}</title>
      <ellipse cx="0" cy="1" :rx="(minionImg?.w ?? 24) / 3" ry="2.5" fill="#000" :opacity="minion.lift ? 0.16 : 0.26" />
      <g v-if="minionImg" :transform="`translate(0,${-minion.lift - (minion.pose === 'walk' && minion.frame ? 1 : 0)}) scale(${flipFor(minion.id, minion.facing) ? -1 : 1},1)`">
        <image :href="minionImg.href" :x="-minionImg.w / 2" :y="-minionImg.h" :width="minionImg.w" :height="minionImg.h" class="pixel" style="image-rendering: pixelated" />
      </g>
    </g>

    <!-- 말풍선: 캐릭터보다 위에 그리고, 서로 겹치면 위로 쌓는다 (꼬리는 말하는 사람 머리로) -->
    <!-- 꼬리를 먼저 다 그려서, 위로 쌓인 풍선의 긴 꼬리가 아래 풍선 글자를 가리지 않게 한다 -->
    <PixelBubble v-for="b in bubbleLayer" :key="`t-${b.id}`" part="tail" v-bind="b.px"
                 :transform="`translate(${b.x},${b.bottom}) scale(${uiScale})`" class="speech" />
    <PixelBubble v-for="b in bubbleLayer" :key="`b-${b.id}`" part="body" v-bind="b.px" :lines="b.lines" :style-name="b.style"
                 :transform="`translate(${b.x},${b.bottom}) scale(${uiScale})`" class="speech" />
  </svg>
</template>

<script>
import { STAGE, STAIR, GROUND_Y, ROOMS, OBJECTS, DECOR_WINDOWS, BASEMENT, ROOF_PEAK, floorY } from '../stage/layout.js'
import { ICON_TEXT } from '../stage/icons.js'
import { placeBubbles } from '../stage/overlap.js'
import PixelBubble, { bubbleSize } from './PixelBubble.vue'
import GiftIcon from './GiftIcon.vue'
import EmoteIcon from './EmoteIcon.vue'
import emoteMixin from './emoteMixin.js'
import { gaitOf } from '../stage/emotes.js'
import { roofSnow, groundSnow, roofLights, seasonParticles, skyClipPoints, DECOR_SPRITES } from '../stage/seasons.js'

const GIFT_BUBBLE_H = 32
import { CHAR_COLORS, spriteFor } from '../sprites.js'
import { minionSprite, flipFor } from '../stage/minionArt.js'
import { accessoryRuns } from '../stage/accessories.js'
import { toolRuns, bubblesFor, HANDS } from '../stage/tools.js'
// 비눗방울: 손 근처에서 번갈아 올라온다 (x 시작, 흔들림, 크기, 시작 지연)
const SOAP_BUBBLES = [
  { i: 0, x: -2, dx: -4, s: 1, delay: 0 },
  { i: 1, x: 3, dx: 3, s: 0.8, delay: 0.7 },
  { i: 2, x: -6, dx: -2, s: 1.2, delay: 1.3 },
  { i: 3, x: 6, dx: 5, s: 0.6, delay: 1.9 },
  { i: 4, x: 0, dx: -5, s: 0.9, delay: 2.5 },
]

// 방 그림을 쓸지 (public/bg/house/<방 id>.png). false 면 예전 SVG 가구로 그린다
const PIXEL_ROOMS = true
// 다락방 오각형 꼭대기 (SVG 지붕일 때: 지붕선에서 12px 안쪽)
const ATTIC_TOP = ROOF_PEAK + 12
// 픽셀 지붕(roof.png)의 실제 지붕선: 그림에서 잰 값. 꼭대기 y, 가운데에서 1px 멀어질 때 내려가는 양
// 수식 지붕선(ROOF_PEAK)보다 18px 낮고 기울기도 완만해서, 수식으로 다락방을 잡으면 처마 판자를 덮는다
const ROOF_PX = { peak: -132.3, slope: 0.4055 }
// 지붕 처마 판자 두께 (그림에서 잰 평균 23px) + 1: 다락방은 이 밑에서 시작한다
const ROOF_PX_TRIM = 24
const EXT_TINT = { 아침: [1.05, 0.98, 0.9, 0.03, 0.02, 0], 저녁: [1, 0.78, 0.7, 0.02, 0, 0.02], 밤: [0.32, 0.36, 0.55, 0.01, 0.02, 0.05] }
const SKY = {
  아침: ['#f2c98f', '#a9c7d6'],
  낮: ['#7fb0d6', '#bcd6e4'],
  저녁: ['#d9774f', '#6c5a86'],
  밤: ['#0d1228', '#232a4a'],
}
const OVERLAY = {
  아침: 'rgba(255,236,190,0.18)',
  낮: 'transparent',
  저녁: 'rgba(255,170,110,0.22)',
  밤: 'rgba(20,25,50,0.55)',
}
// 집 팔레트 (돌집)
const PAL = { roof: '#3b3733', roofEdge: '#4b4640', wall: '#47433e', stair: '#3f3b37', slab: '#2f2c29', groundLine: '#4a3f35', texture: 'url(#brick)' }
const ROOM_FILL = { attic: '#615a52', room_couple: '#5e5852', room_thancred: '#58534e', hall: '#5b5650', kitchen: '#5f5953', meeting: '#56524d', entrance: '#535049', storage: '#4d4945', training: '#4f4b46' }

function mix(hex, toward, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const a = p(hex), b = p(toward)
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`
}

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

export default {
  name: 'StoneStage',
  components: { PixelBubble, GiftIcon, EmoteIcon },
  mixins: [emoteMixin],
  props: {
    snapshot: { type: Object, required: true },
    positions: { type: Object, required: true },
    minion: { type: Object, default: null },
    bubbles: { type: Array, default: () => [] },
    reducedMotion: { type: Boolean, default: false },
    roomLabels: { type: Object, default: () => ({}) },
    uiScale: { type: Number, default: 1 },
    nameTags: { type: String, default: 'always' },
    selectedId: { type: String, default: null },
  },
  emits: ['select'],
  data() {
    return { STAGE, STAIR, GROUND_Y, ROOMS, DECOR_WINDOWS, ROOF_PEAK, ATTIC_TOP, GIFT_BUBBLE_H, DECO: DECOR_SPRITES, SOAP_BUBBLES }
  },
  computed: {
    time() { return this.snapshot.time },
    minionImg() { return this.minion ? minionSprite(this.minion.id) : null },
    ownerShort() { return this.snapshot.chars.find((c) => c.id === this.minion?.owner)?.short ?? '' },
    pixelRooms() { return PIXEL_ROOMS },
    // 계절 장식 (예전 세이브·스냅샷엔 없을 수 있다)
    decor() { return this.snapshot.decor ?? {} },
    snowAmount() { return Math.min(1, ((this.decor.snowAmount ?? 0) - 60) / 240) },
    roofSnowRects() { return roofSnow(this.snowAmount) },
    groundSnowRects() { return groundSnow(this.snowAmount) },
    roofLightDots() { return roofLights() },
    dark() { return this.time.slot === '밤' || this.time.slot === '저녁' },
    skyClip() { return skyClipPoints() },
    particles() { return seasonParticles(this.snapshot.season?.name, this.time.slot, this.time.weather) },
    exteriorTint() {
      const m = EXT_TINT[this.time.slot]
      if (!m) return null
      const [r, g, b, ar, ag, ab] = m
      return `${r} 0 0 0 ${ar}  0 ${g} 0 0 ${ag}  0 0 ${b} 0 ${ab}  0 0 0 1 0`
    },
    pal() { return PAL },
    // 다락방은 지붕 모양을 따른 오각형: 픽셀 지붕이면 처마 판자 바로 밑, 아니면 수식 지붕선에서 12px 안쪽
    atticRoofY() {
      if (this.pixelRooms) return (x) => ROOF_PX.peak + ROOF_PX.slope * Math.abs(x - 500) + ROOF_PX_TRIM
      return (x) => 74 + ((ROOF_PEAK - 74) * (500 - Math.abs(x - 500))) / 480 + 12
    },
    atticWallTop() { return this.atticRoofY(ROOMS.attic.x) },
    atticPoints() {
      const a = ROOMS.attic
      const roofY = this.atticRoofY
      return `${a.x},60 ${a.x},${roofY(a.x)} 500,${roofY(500)} ${a.x + a.w},${roofY(a.x + a.w)} ${a.x + a.w},60`
    },
    boxRooms() { return Object.fromEntries(Object.entries(ROOMS).filter(([id]) => id !== 'attic')) },
    sky() {
      const [a, b] = SKY[this.time.slot]
      const w = this.time.weather
      if (w === '비' || w === '흐림') return [mix(a, '#6f747a', w === '비' ? 0.6 : 0.4), mix(b, '#7d8288', w === '비' ? 0.6 : 0.4)]
      if (w === '눈') return [mix(a, '#d9dde2', 0.4), mix(b, '#e8ebee', 0.4)]
      return [a, b]
    },
    windowFill() { return this.time.slot === '밤' ? '#1b2142' : this.sky[1] },
    timeOverlay() { return OVERLAY[this.time.slot] },
    basementOverlay() { return 'rgba(20,25,50,0.42)' },
    weatherDrops() {
      if (this.time.weather !== '비' && this.time.weather !== '눈') return []
      const out = []
      let s = 7
      const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
      for (let i = 0; i < 70; i++) {
        let x = rnd() * STAGE.w
        let y = STAGE.top + rnd() * (GROUND_Y - 20 - STAGE.top)
        out.push({ i, x, y, delay: `${(-rnd() * 2).toFixed(2)}s` })
      }
      return out
    },
    furniture() {
      return Object.entries(OBJECTS).map(([key, o]) => {
        const room = key.split(':')[0]
        return { key, ...o, fy: floorY(room) }
      })
    },
    litRooms() {
      const s = new Set()
      for (const c of this.snapshot.chars) if (ROOMS[c.node] && !c.asleep) s.add(c.node)
      // 밤에도 자는 방은 은은하게 꺼 두고, 지하는 사람이 있으면 켠다
      return s
    },
    bubbleBy() {
      const m = {}
      for (const b of this.bubbles) m[b.speaker] = b
      return m
    },
    // 말풍선 자리 잡기. 크기는 uiScale 을 곱한 무대 px 로 계산하고, 그릴 때는 다시 나눈다
    bubbleLayer() {
      const s = this.uiScale
      const list = this.actors.filter((c) => c.bubble).map((c) => ({
        id: c.id, ax: c.x, x: c.x, bottom: c.y - c.h - 14, w: c.bubble.w * s, h: c.bubble.h * s, bubble: c.bubble,
      }))
      // 아이콘 풍선(…, Zz 등)은 제자리에 두고 말풍선이 피해 간다
      const fixed = this.actors.filter((c) => (c.icon || c.gift) && !c.bubble).map((c) => ({
        id: `icon-${c.id}`, x: c.x + (c.pose === 'lie' ? 18 : 0), bottom: c.y - c.h - 3 * s, w: c.iconW * s, h: (c.gift ? GIFT_BUBBLE_H + 6 : 28) * s,
      }))
      return placeBubbles(list, { minX: 4, maxX: STAGE.w - 4, minY: STAGE.top + 4, pad: 4 * s, fixed }).map((b) => {
        const w = b.w / s
        const h = b.h / s
        const tx = (b.ax - b.x) / s // 꼬리 끝 (말하는 사람 머리 위)
        const ty = b.lift / s + 9
        const base = Math.min(Math.max(tx, -w / 2 + 12), w / 2 - 12)
        return { id: b.id, x: b.x, bottom: b.bottom, lift: b.lift, w, h, lines: b.bubble.lines, style: b.bubble.style,
          px: { w, h, tx, ty, base } }
      })
    },
    actors() {
      return this.snapshot.chars
        .filter((c) => !this.positions[c.id]?.hidden)
        .map((c) => {
          const p = this.positions[c.id] ?? { x: 0, y: 0, pose: 'stand', frame: 0, facing: 1 }
          const pose = p.pose
          const box = pose === 'lie' ? { x: -24, y: -20, w: 48, h: 20 } : pose === 'sit' ? { x: -13, y: -34, w: 26, h: 34 } : { x: -13, y: -46, w: 26, h: 46 }
          const sprite = spriteFor(c.id, pose, p.frame ?? 0, p.act)
          // 그림이 있으면 그림 속 머리 높이에 맞춘다 (64×96 캔버스, 발은 맨 아래)
          const h = sprite ? { stand: 58, walk: 58, sit: 52, lie: 38 }[pose] : -box.y
          const facing = p.facing ?? 1
          const eye = pose === 'lie' ? { x: 14, y: -11 } : { x: facing * 3, y: box.y + 13 }
          const a = c.activity
          const showIcon = a && a.phase !== 'walk' && !c.moving
          const doing = !c.asleep && a?.phase === 'do' && !c.moving
          const gift = !c.asleep && showIcon && a.gift ? a.gift : null
          // 잠은 글자 풍선 대신 픽셀 감정 아이콘(zzz)으로 띄운다
          const icon = c.asleep || gift ? null : showIcon ? ICON_TEXT[a.icon] ?? null : null
          const b = this.bubbleBy[c.id]
          let bubble = null
          if (b) {
            const text = b.style === 'gesture' ? `(${b.text})` : b.text
            const lines = wrap(text)
            const { w, h } = bubbleSize(lines)
            bubble = { lines, w, h, style: b.style }
          }
          const fidget = c.idleMotionMul ?? 1
          const gait = gaitOf(c.mood)
          const breath = `${((3.2 / fidget) * gait.breath).toFixed(2)}s`
          const sink = pose === 'lie' ? 0 : gait.sink
          const bodyStyle = pose === 'walk'
            ? { transform: `translateY(${(p.frame ? -gait.hop : 0) + sink}px)` }
            : { animationDuration: gait.bounce || gait.sway ? null : breath, '--amp': `${gait.amp}px`, '--sink': `${sink}px` }
          const gaitClass = pose === 'lie' ? null : gait.bounce ? 'gait-bounce' : gait.sway ? 'gait-sway' : null
          return {
            id: c.id, short: c.short, pose, x: p.x, y: p.y, frame: p.frame ?? 0, facing,
            box, h, eye, color: CHAR_COLORS[c.id] ?? '#e8e2d8',
            sprite,
            acc: sprite ? accessoryRuns(c.id, pose, p.frame ?? 0, c.wearing) : [],
            tool: sprite && doing ? toolRuns(c.id, pose, a.id) : [],
            bubbles: sprite && doing && bubblesFor(pose, a.id) ? { x: HANDS[c.id]?.[1][0] ?? 40, y: (HANDS[c.id]?.[1][1] ?? 80) - 4 } : null,
            label: c.asleep ? '자는 중' : a?.label ?? '쉬는 중',
            icon, gift, iconW: gift ? 36 : icon ? Math.max(28, [...icon].length * 14 + 16) : 0,
            tagW: c.short.length * 14 + 18,
            bubble,
            breath, bodyStyle, gaitClass,
            emote: this.emoteFor(c),
          }
        })
    },
  },
  methods: {
    flipFor,
    roomFill(id) {
      return ROOM_FILL[id] ?? '#5b5650'
    },
    // 계단을 속이 찬 덩어리로 (계단 아래 삼각형까지 채운다)
    stairBlock(top, bottom, steps = 8) {
      const x0 = STAIR.x + 6, x1 = STAIR.x + STAIR.w - 6
      const dx = (x1 - x0) / steps, dy = (bottom - top) / steps
      let d = `M${x0} ${bottom}`
      for (let i = 0; i < steps; i++) d += `v${-dy}h${dx}`
      return `${d}V${bottom}Z`
    },
    stairPath(top, bottom, steps = 8) {
      const x0 = STAIR.x + 6, x1 = STAIR.x + STAIR.w - 6
      const dx = (x1 - x0) / steps, dy = (bottom - top) / steps
      let d = `M${x0} ${bottom}`
      for (let i = 0; i < steps; i++) d += `v${-dy}h${dx}`
      return d
    },
  },
}
</script>

<style scoped lang="scss">
.stage { display: block; width: 100%; height: 100%; }
.pixel { image-rendering: pixelated; }
.room-label { font: 15px 'Gowun Dodum', sans-serif; fill: #e9e1d4; opacity: 0.55; }
.stairs { fill: none; stroke: #6e675f; stroke-width: 4; }
.ladder { stroke-dasharray: 6 3; }
.pixel-ladder { stroke: #8a6a48; stroke-dasharray: none; stroke-width: 3; }
.stair-block { stroke: #2a1c12; stroke-width: 2; shape-rendering: crispEdges; }
.slab { shape-rendering: crispEdges; }
.basement { filter: brightness(0.7) saturate(0.8) hue-rotate(10deg); }
.overlay { pointer-events: none; transition: fill 4s ease; }
.lamp { opacity: 0; transition: opacity 1.2s ease; pointer-events: none; mix-blend-mode: screen; }
.lamp.on { opacity: 1; }
.tag { font: 13px 'Gowun Dodum', sans-serif; fill: #f6f1e8; }
.icon-text { font: 13px 'Gowun Dodum', sans-serif; fill: #2a2420; }
.speech-text { font: 14px 'Gowun Dodum', sans-serif; fill: #231d18; }
.speech-text.gesture { font-style: italic; fill: #5a4a3c; }
.speech-text.silent { fill: #5a4a3c; letter-spacing: 0.1em; }
.actor { cursor: pointer; outline: none; }
.actor:focus-visible .tag { fill: #ffd28a; }
.actor:focus-visible rect[rx='9'] { stroke: #ffd28a; stroke-width: 2; }
.speech, .icon-bubble { pointer-events: none; }
.breathe { animation: breathe 3.2s ease-in-out infinite; }
/* 신나면 가끔 콩 뛰고, 졸리면 느릿느릿 좌우로 흔들린다 */
.breathe.gait-bounce { animation: hop 2.2s steps(1) infinite; }
.breathe.gait-sway { animation: sway 4.8s steps(1) infinite; }
.eyes { animation: blink 5.3s infinite; transform-box: fill-box; transform-origin: center; }
.flame { animation: flicker 1.4s ease-in-out infinite; transform-origin: 0 0; }
.weather line { stroke: #cfd8e3; stroke-opacity: 0.55; stroke-width: 1.4; animation: fall 0.9s linear infinite; }
.weather circle { fill: #fff; opacity: 0.8; animation: drift 4s linear infinite; }
@keyframes breathe { 0%, 100% { transform: translateY(var(--sink, 0px)); } 50% { transform: translateY(calc(var(--sink, 0px) - var(--amp, 1.5px))); } }
@keyframes hop { 0%, 72%, 100% { transform: translateY(0); } 78% { transform: translateY(-3px); } 84% { transform: translateY(-5px); } 90% { transform: translateY(-2px); } }
@keyframes sway { 0%, 100% { transform: translate(0, var(--sink, 0px)); } 25% { transform: translate(-1px, var(--sink, 0px)); } 50% { transform: translate(0, calc(var(--sink, 0px) + 1px)); } 75% { transform: translate(1px, var(--sink, 0px)); } }
/* 계절 입자 */
.season-fx .petal, .season-fx .leaf { animation: petal-fall 9s linear infinite; }
.season-fx .leaf { animation-name: leaf-fall; }
.season-fx .firefly { animation: firefly 4s ease-in-out infinite; }
.season-fx.calm rect { animation: none; }
@keyframes petal-fall { from { transform: translate(0, -40px) rotate(0deg); } 50% { transform: translate(18px, 20px) rotate(90deg); } to { transform: translate(6px, 80px) rotate(180deg); opacity: 0; } }
@keyframes leaf-fall { from { transform: translate(0, -40px); } 33% { transform: translate(-14px, 10px); } 66% { transform: translate(12px, 45px); } to { transform: translate(-4px, 90px); opacity: 0; } }
@keyframes firefly { 0%, 100% { opacity: 0.15; transform: translate(0, 0); } 50% { opacity: 1; transform: translate(4px, -6px); } }
/* 풍경: 살랑살랑 */
.chime { animation: chime 3s ease-in-out infinite; transform-box: fill-box; transform-origin: 50% 0; }
.chime.calm { animation: none; }
/* 도구: 살살 젓기 / 비눗방울: 퐁 올라가다 사라짐 */
.tool-stir:not(.calm) { animation: stir 1.2s steps(2) infinite; }
@keyframes stir { 0%, 100% { transform: translate(0, 0); } 50% { transform: translate(1px, -1px); } }
.soap-bubble { opacity: 0; animation: bubble-rise 3.2s ease-out infinite; }
.soap-bubbles.calm .soap-bubble { animation-duration: 6s; }
@keyframes bubble-rise { 0% { transform: translate(0, 0); opacity: 0; } 10% { opacity: 1; } 70% { opacity: 0.9; } 100% { transform: translate(var(--bx, 0px), -26px); opacity: 0; } }
@keyframes chime { 0%, 100% { transform: rotate(-4deg); } 50% { transform: rotate(4deg); } }
/* 전구: 두 무리가 번갈아 켜진다 */
.twinkle .blink-a { animation: twinkle 1.6s steps(1) infinite; }
.twinkle .blink-b { animation: twinkle 1.6s steps(1) infinite; animation-delay: -0.8s; }
.twinkle.calm .blink-a, .twinkle.calm .blink-b { animation: none; }
@keyframes twinkle { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }
@keyframes blink { 0%, 94%, 100% { transform: scaleY(1); } 96% { transform: scaleY(0.1); } }
@keyframes flicker { 0%, 100% { transform: scaleY(1); } 50% { transform: scaleY(0.86); } }
@keyframes fall { from { transform: translateY(-30px); } to { transform: translateY(40px); } }
@keyframes drift { from { transform: translate(0, -20px); } to { transform: translate(8px, 30px); } }
.calm .breathe, .calm .eyes, .calm .breathe.gait-bounce, .calm .breathe.gait-sway { animation: none; }
@media (prefers-reduced-motion: reduce) {
  .breathe, .breathe.gait-bounce, .breathe.gait-sway, .eyes, .flame, .weather line, .weather circle, .twinkle .blink-a, .twinkle .blink-b, .season-fx rect, .chime { animation: none; }
}
</style>
