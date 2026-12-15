import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeSettings, DEFAULT_SETTINGS, BUBBLE_PRESETS, CHOICES, tickMsOf, awayMsOf } from '../src/game/settings.js'
import { exportSave, parseSave } from '../src/game/save.js'
import { world } from './helpers.js'

test('설정: 모르는 값·빈 값은 기본값으로 돌아간다', () => {
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS)
  const s = normalizeSettings({ ui: 'light', theme: 'wood', bubbles: 'loud', startSpeed: 3, extra: 1 })
  assert.equal(s.ui, 'light')
  assert.equal('theme' in s, false) // 없앤 설정(나무집)은 버린다
  assert.equal(s.bubbles, 'normal')
  assert.equal(s.startSpeed, '3')
  assert.equal('extra' in s, false)
})

test('설정: 말풍선 프리셋이 선택지마다 있다', () => {
  for (const v of CHOICES.bubbles) assert.ok(BUBBLE_PRESETS[v], v)
  assert.equal(BUBBLE_PRESETS.off.max, 0)
})

test('세이브 내보내기 → 가져오기를 하면 같은 상태로 이어진다', () => {
  const a = world()
  a.tick(600)
  const p = parseSave(exportSave(a, 3))
  assert.equal(p.speed, 3)
  const b = world({ seed: p.seed })
  b.importState(p.state)
  a.tick(120); b.tick(120)
  assert.deepEqual(b.snapshot().time, a.snapshot().time)
  assert.deepEqual(b.snapshot().chars.map((c) => c.node), a.snapshot().chars.map((c) => c.node))
})

test('세이브 가져오기: 엉뚱한 글은 한국어 오류', () => {
  assert.throws(() => parseSave('안녕'), /세이브 글을 읽지 못했어요/)
  assert.throws(() => parseSave('{"a":1}'), /돌의 집 세이브가 아닌/)
})

test('설정: 시간 흐름 — 모르는 값은 보통, 선택지마다 틱 길이가 있고 느릴수록 길다', () => {
  assert.equal(normalizeSettings({}).pace, 'normal')
  assert.equal(normalizeSettings({ pace: 'turbo' }).pace, 'normal')
  assert.equal(normalizeSettings({ pace: 'slow' }).pace, 'slow')
  const ms = CHOICES.pace.map((v) => tickMsOf(v))
  assert.equal(ms[0], 1000) // 보통 = 지금과 같은 1초 = 1분
  for (let i = 1; i < ms.length; i++) assert.ok(ms[i] > ms[i - 1])
  assert.equal(tickMsOf('???'), 1000)
})

test('부재 따라잡기: 시간 흐름이 느리면 같은 현실 시간에 틱이 비례해서 적다', () => {
  const hour = 60 * 60 * 1000
  const a = world(); const b = world()
  assert.equal(a.catchUp(hour).ticks, 3600)
  assert.equal(b.catchUp(hour, { ticksPerSecond: 1000 / tickMsOf('slower') }).ticks, 1800)
})

test('닫아 둔 사이: 기본은 현실 시간만큼 흐른다', () => {
  assert.equal(normalizeSettings({}).away, 'real')
  assert.equal(normalizeSettings({ away: 'forever' }).away, 'real')
  const hour = 60 * 60 * 1000
  // 현실 3시간 → 집 안 180분 (틱 = ms / tickMs). 시간 흐름·속도와 상관없음
  assert.equal(awayMsOf(3 * hour, 'real', 1000) / 1000, 180)
  assert.equal(awayMsOf(3 * hour, 'real', 2000) / 2000, 180)
  assert.equal(awayMsOf(3 * hour, 'real', 1000, 3) / 1000, 180)
  // 최대 1시간: 현실 10분(1x 600틱) → 60틱
  assert.equal(awayMsOf(10 * 60 * 1000, 'short', 1000), 60 * 1000)
  assert.equal(awayMsOf(30 * 1000, 'short', 1000), 30 * 1000)
  assert.equal(awayMsOf(10 * 60 * 1000, 'short', 2000), 120 * 1000)
  assert.equal(awayMsOf(hour, 'full', 1000), hour)
  assert.equal(awayMsOf(hour, 'full', 1000, 3), 3 * hour)
  assert.equal(awayMsOf(hour, 'off', 1000), 0)
})
