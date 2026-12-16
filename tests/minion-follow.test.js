import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createFollow, stepFollow, BEHIND, BESIDE } from '../src/stage/minionFollow.js'

test('꼬친 위치: 걷는 주인의 0.5초 전 자리 뒤를 따라간다', () => {
  const f = createFollow(1)
  let p
  for (let ts = 0; ts <= 3000; ts += 16) p = stepFollow(f, { x: 100 + ts * 0.05, y: 400, pose: 'walk', facing: 1 }, ts)
  const ownerX = 100 + 3000 * 0.05
  assert.equal(p.pose, 'walk')
  assert.ok(p.x < ownerX - BEHIND, `주인보다 뒤에 있어야 (${p.x} vs ${ownerX})`)
  assert.ok(Math.abs(p.x - (ownerX - 25 - BEHIND)) < 3, `0.5초 늦게 (${p.x})`)
})

test('꼬친 위치: 멈춘 주인 옆(뒤쪽)에 서고, 앉으면 같이 앉는다', () => {
  const f = createFollow(2)
  let p
  for (let ts = 0; ts <= 1500; ts += 16) p = stepFollow(f, { x: 300, y: 400, pose: 'sit', facing: 1 }, ts)
  assert.equal(p.x, 300 - BESIDE)
  assert.equal(p.pose, 'sit')
})

test('꼬친 위치: 주인이 밖에 나가면 숨는다, 멀리 뛰면 바로 옮긴다', () => {
  const f = createFollow(3)
  stepFollow(f, { x: 100, y: 400, pose: 'stand', facing: 1 }, 0)
  assert.equal(stepFollow(f, { x: 100, y: 400, hidden: true }, 16).hidden, true)
  const p = stepFollow(f, { x: 800, y: 200, pose: 'stand', facing: -1 }, 32)
  assert.equal(p.x, 800 + BESIDE)
})

test('꼬친 위치: 자는 주인 옆에서 웅크린다 (두리번 없음)', () => {
  const f = createFollow(4)
  let p
  for (let ts = 0; ts <= 30000; ts += 50) {
    p = stepFollow(f, { x: 300, y: 400, pose: 'lie', facing: 1 }, ts, { sleeping: true })
    assert.equal(p.x, 300 - BESIDE)
  }
  assert.equal(p.pose, 'lie')
})
