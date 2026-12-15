// 화면 설정. 세이브와 따로 저장하므로 '처음부터 다시'를 해도 남는다.
export const SETTINGS_KEY = 'aquarium-settings-v1'

export const DEFAULT_SETTINGS = {
  ui: 'dark', // dark | light
  bubbles: 'normal', // off | few | normal | many
  logDetail: 'all', // all | important
  nameTags: 'always', // always | select
  motion: 'auto', // auto | reduce | full
  startSpeed: 'last', // last | 0 | 1 | 3
  clock: 'game', // game (1초 = 게임 1분) | real (현실 시각과 같이 흐름)
  pace: 'normal', // normal | slow | slower — 게임 시간 모드에서 게임 1분이 현실 몇 초인지 (1x 기준)
  away: 'short', // full | short | off — 앱을 닫아 둔 사이 집 안 시간을 얼마나 따라잡을지
  aiLines: 'on', // on | off — 특별한 순간 AI 대사 (서버가 있을 때만)
}

export const CHOICES = {
  ui: ['dark', 'light'],
  bubbles: ['off', 'few', 'normal', 'many'],
  logDetail: ['all', 'important'],
  nameTags: ['always', 'select'],
  motion: ['auto', 'reduce', 'full'],
  startSpeed: ['last', '0', '1', '3'],
  clock: ['game', 'real'],
  pace: ['normal', 'slow', 'slower'],
  away: ['full', 'short', 'off'],
  aiLines: ['on', 'off'],
}

// 말풍선 양 → 동시에 뜨는 개수, 떠 있는 시간 배율, 몸짓·침묵 표시 여부
export const BUBBLE_PRESETS = {
  off: { max: 0, time: 1, quiet: false },
  few: { max: 1, time: 0.8, quiet: false },
  normal: { max: 2, time: 1, quiet: true },
  many: { max: 3, time: 1.3, quiet: true },
}

// 시간 흐름 → 1x 에서 게임 1분(1틱)이 현실 몇 ms 인지. 일시정지·3x 는 여기에 곱해진다
export const PACE_MS = { normal: 1000, slow: 1500, slower: 2000 }
export const tickMsOf = (pace) => PACE_MS[pace] ?? PACE_MS.normal

// 비운 시간 따라잡기 → 집 안 시간으로 최대 몇 분까지 (null = 엔진 상한인 실제 8시간까지)
export const AWAY_MAX_MIN = { full: null, short: 60, off: 0 }
// ms: 비운 현실 시간(속도 곱한 뒤). tickMs: 게임 1분이 현실 몇 ms 인지. 따라잡을 현실 ms 를 돌려준다
export function awayMsOf(ms, away, tickMs) {
  const max = away in AWAY_MAX_MIN ? AWAY_MAX_MIN[away] : AWAY_MAX_MIN.short
  return max == null ? ms : Math.min(ms, max * tickMs)
}

// 잘못되거나 모르는 값은 기본값으로 되돌린다
export function normalizeSettings(raw) {
  const out = { ...DEFAULT_SETTINGS }
  if (raw && typeof raw === 'object') {
    for (const [k, list] of Object.entries(CHOICES)) {
      const v = raw[k] == null ? null : String(raw[k])
      if (v != null && list.includes(v)) out[k] = v
    }
  }
  return out
}

export function loadSettings() {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY)
    return normalizeSettings(raw ? JSON.parse(raw) : null)
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function writeSettings(s) {
  try { window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(normalizeSettings(s))) } catch { /* 저장소를 못 쓰는 환경 */ }
}
