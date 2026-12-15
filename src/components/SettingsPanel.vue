<template>
  <div class="settings-wrap" @click.self="$emit('close')" @keydown.esc="$emit('close')">
    <section ref="box" class="settings" role="dialog" aria-modal="true" aria-labelledby="settings-title" tabindex="-1">
      <header>
        <h2 id="settings-title">설정</h2>
        <button type="button" class="x" aria-label="설정 닫기" @click="$emit('close')">×</button>
      </header>

      <div class="settings-body">
        <h3>보기</h3>
        <fieldset v-for="g in viewGroups" :key="g.key" class="opt">
          <legend>{{ g.label }}</legend>
          <div class="seg">
            <label v-for="o in g.options" :key="o.v" :class="{ on: settings[g.key] === o.v }">
              <input type="radio" :name="g.key" :value="o.v" :checked="settings[g.key] === o.v" @change="set(g.key, o.v)">
              {{ o.label }}
            </label>
          </div>
          <p v-if="g.hint" class="hint">{{ g.hint }}</p>
        </fieldset>

        <h3>시간</h3>
        <fieldset class="opt">
          <legend>시계</legend>
          <div class="seg">
            <label v-for="o in clockOptions" :key="o.v" :class="{ on: settings.clock === o.v }">
              <input type="radio" name="clock" :value="o.v" :checked="settings.clock === o.v" @change="set('clock', o.v)">
              {{ o.label }}
            </label>
          </div>
          <p class="hint">{{ settings.clock === 'real'
            ? '집 안 시계가 이 기기의 지금 시각과 같이 가요. 켜는 순간 지금 시각까지 시간이 빨리 흐르고, 속도 버튼은 숨겨져요.'
            : '집 안 시간이 따로 흘러요. 빠르기는 아래 시간 흐름에서 골라요.' }}</p>
        </fieldset>
        <fieldset v-if="settings.clock !== 'real'" class="opt">
          <legend>시간 흐름</legend>
          <div class="seg">
            <label v-for="o in paceOptions" :key="o.v" :class="{ on: settings.pace === o.v }">
              <input type="radio" name="pace" :value="o.v" :checked="settings.pace === o.v" @change="set('pace', o.v)">
              {{ o.label }}
            </label>
          </div>
          <p class="hint">{{ paceHint }}</p>
        </fieldset>
        <fieldset v-if="settings.clock !== 'real'" class="opt">
          <legend>켰을 때 속도</legend>
          <div class="seg">
            <label v-for="o in speedOptions" :key="o.v" :class="{ on: settings.startSpeed === o.v }">
              <input type="radio" name="startSpeed" :value="o.v" :checked="settings.startSpeed === o.v" @change="set('startSpeed', o.v)">
              {{ o.label }}
            </label>
          </div>
        </fieldset>
        <fieldset v-if="settings.clock !== 'real'" class="opt">
          <legend>닫아 둔 사이</legend>
          <div class="seg">
            <label v-for="o in awayOptions" :key="o.v" :class="{ on: settings.away === o.v }">
              <input type="radio" name="away" :value="o.v" :checked="settings.away === o.v" @change="set('away', o.v)">
              {{ o.label }}
            </label>
          </div>
          <p class="hint">{{ awayHint }}</p>
        </fieldset>

        <h3>세이브</h3>
        <div class="opt">
          <p class="hint">다른 기기로 옮기거나 따로 보관할 때 쓰세요. 내보낸 글을 그대로 붙여 넣으면 그 시점으로 돌아가요.</p>
          <div class="row">
            <button type="button" class="ghost" @click="doExport">내보내기</button>
            <button type="button" class="ghost" @click="mode = mode === 'import' ? null : 'import'; msg = ''">가져오기</button>
          </div>
          <template v-if="mode === 'export'">
            <textarea ref="exportBox" class="code" readonly :value="exportText" aria-label="내보낸 세이브" @focus="$event.target.select()"></textarea>
            <button type="button" class="ghost" @click="copy">{{ copied ? '복사했어요' : '복사하기' }}</button>
          </template>
          <template v-if="mode === 'import'">
            <textarea v-model="importText" class="code" aria-label="가져올 세이브 붙여 넣기" placeholder="내보내기로 복사한 글을 여기에 붙여 넣기"></textarea>
            <button type="button" class="ghost" :disabled="!importText.trim()" @click="doImport">{{ confirmImport ? '지금 집을 덮어써요. 한 번 더 누르기' : '이 세이브로 불러오기' }}</button>
          </template>
          <p v-if="msg" class="msg" role="status">{{ msg }}</p>
        </div>
        <div class="opt">
          <button type="button" class="ghost danger" @click="askReset">{{ confirmReset ? '정말 처음부터? 한 번 더 누르기' : '처음부터 다시 시작' }}</button>
          <p class="hint">설정은 그대로 남고, 집 안의 시간과 기록만 처음으로 돌아가요.</p>
        </div>

        <h3>정보</h3>
        <div class="opt credits">
          <p><strong>멈무의 어항</strong> — 네 사람이 사는 돌집을 어항처럼 지켜보는 게임.</p>
          <ul>
            <li>기획 · 캐릭터 · 대사 설정: 만든 이</li>
            <li>캐릭터 그림: 만든 이의 원본 낙서를 바탕으로 한 픽셀 스프라이트</li>
            <li>코드 · 시뮬레이션: Claude (Anthropic)</li>
            <li>글꼴: Gowun Batang, Gowun Dodum (SIL Open Font License)</li>
          </ul>
        </div>
      </div>
    </section>
  </div>
</template>

<script>
import { tickMsOf } from '../game/settings.js'

export default {
  name: 'SettingsPanel',
  props: {
    settings: { type: Object, required: true },
    makeExport: { type: Function, required: true },
    importSave: { type: Function, required: true },
  },
  emits: ['update', 'reset', 'close'],
  data() {
    return {
      mode: null,
      exportText: '',
      importText: '',
      copied: false,
      msg: '',
      confirmReset: false,
      confirmImport: false,
      viewGroups: [
        { key: 'ui', label: '화면 색', options: [{ v: 'dark', label: '어둡게' }, { v: 'light', label: '밝게' }] },
        { key: 'bubbles', label: '말풍선', options: [{ v: 'off', label: '끄기' }, { v: 'few', label: '적게' }, { v: 'normal', label: '보통' }, { v: 'many', label: '많이' }],
          hint: '적게는 한 번에 하나만, 말없는 몸짓은 빼고 띄워요.' },
        { key: 'logDetail', label: '로그', options: [{ v: 'all', label: '전부' }, { v: 'important', label: '중요한 것만' }] },
        { key: 'nameTags', label: '이름표', options: [{ v: 'always', label: '항상' }, { v: 'select', label: '누른 사람만' }] },
        { key: 'motion', label: '움직임', options: [{ v: 'auto', label: '기기 설정대로' }, { v: 'reduce', label: '줄이기' }, { v: 'full', label: '전부' }] },
        { key: 'aiLines', label: '특별한 순간 AI 대사', options: [{ v: 'on', label: '켜기' }, { v: 'off', label: '끄기' }],
          hint: '화해·선물·사건처럼 최근 일을 꺼낼 때 AI 가 대사를 새로 써요. 연결이 안 되면 정해 둔 대사가 나와요.' },
      ],
      clockOptions: [{ v: 'game', label: '게임 시간' }, { v: 'real', label: '현실 시각에 맞추기' }],
      paceOptions: [{ v: 'normal', label: '보통' }, { v: 'slow', label: '조금 느리게' }, { v: 'slower', label: '느리게' }],
      speedOptions: [{ v: 'last', label: '마지막 속도' }, { v: '0', label: '일시정지' }, { v: '1', label: '1x' }, { v: '3', label: '3x' }],
      awayOptions: [{ v: 'real', label: '현실만큼' }, { v: 'short', label: '1시간까지' }, { v: 'full', label: '빨리 감기' }, { v: 'off', label: '멈춤' }],
    }
  },
  computed: {
    // 1x 기준: 현실 몇 초가 집 안 1분인지, 하루가 현실 몇 분인지
    paceHint() {
      const sec = tickMsOf(this.settings.pace) / 1000
      return `현실 ${sec}초가 집 안의 1분이에요. 1x 로 하루가 ${Math.round(sec * 24)}분 만에 지나가요. 쓰다듬기·간식 같은 기다림도 집 안 시간으로 세요.`
    },
    awayHint() {
      return {
        real: '닫아 둔 현실 시간만큼 집 안 시간도 흘러요. 현실에서 3시간 지났으면 집 안도 3시간 뒤예요. 일시정지로 닫으면 그대로 멈춰 있어요.',
        short: '다시 열면 집 안 시간이 최대 1시간만 흘러 있어요. 일시정지로 닫으면 그대로 멈춰 있어요.',
        full: '켜 둔 것처럼 시간 흐름 빠르기대로 다 흘러요 (현실 10분 = 집 안 약 10시간, 실제 8시간까지). 일시정지로 닫으면 그대로 멈춰 있어요.',
        off: '닫아 둔 동안은 집 안 시간이 멈춰 있다가, 다시 열면 이어서 흘러요.',
      }[this.settings.away]
    },
  },
  mounted() {
    this.$refs.box?.focus()
  },
  methods: {
    set(key, v) { this.$emit('update', key, v) },
    doExport() {
      this.exportText = this.makeExport()
      this.mode = 'export'
      this.copied = false
      this.msg = ''
      this.$nextTick(() => this.$refs.exportBox?.select())
    },
    async copy() {
      try {
        await navigator.clipboard.writeText(this.exportText)
        this.copied = true
      } catch {
        this.$refs.exportBox?.select()
        this.msg = '자동 복사가 막혀 있어요. 선택된 글을 직접 복사해 주세요.'
      }
    },
    doImport() {
      if (!this.confirmImport) {
        this.confirmImport = true
        setTimeout(() => { this.confirmImport = false }, 4000)
        return
      }
      this.confirmImport = false
      const err = this.importSave(this.importText)
      if (err) { this.msg = err; return }
      this.importText = ''
      this.mode = null
      this.msg = '불러왔어요.'
    },
    askReset() {
      if (this.confirmReset) { this.confirmReset = false; this.$emit('reset'); return }
      this.confirmReset = true
      setTimeout(() => { this.confirmReset = false }, 4000)
    },
  },
}
</script>
