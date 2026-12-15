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
  away: 'real', // real | short | full | off — 앱을 닫아 둔 사이 집 안 시간을 얼마나 따라잡을지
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
  away: ['real', 'short', 'full', 'off'],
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

// 비운 시간 따라잡기. ms: 닫아 둔 현실 시간, tickMs: 게임 1분이 현실 몇 ms 인지 (1x), speed: 닫을 때 속도.
// 엔진 catchUp 에 넘길 'ms' 를 돌려준다 (틱 수 = ms / tickMs)
//  real  — 현실 1분 = 집 안 1분 (현실 3시간 비우면 집 안도 3시간)
//  short — 1x(또는 그 속도) 대로 흐르되 집 안 최대 60분
//  full  — 1x(또는 그 속도) 대로 다 흐름 (엔진 상한 실제 8시간)
//  off   — 흐르지 않음
export const AWAY_MODES = ['real', 'short', 'full', 'off']
export function awayMsOf(ms, away, tickMs, speed = 1) {
  const mode = AWAY_MODES.includes(away) ? away : 'real'
  if (mode === 'off') return 0
  if (mode === 'real') return (ms / 60000) * tickMs
  const run = ms * speed
  return mode === 'short' ? Math.min(run, 60 * tickMs) : run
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
