// 꼬마 친구가 주인 뒤를 졸졸 따라가는 화면 위치. 화면 전용 — 엔진은 "누구를 따라가나"만 안다.
// 주인의 지난 위치를 기록해 두고 0.5초 전 자리를 뒤따라간다 (계단·방 이동도 주인이 걸은 길 그대로)
export const LAG_MS = 500
export const BEHIND = 24 // 주인 발 뒤 거리
export const BESIDE = 32 // 주인이 멈춰 있을 때 옆자리
const SPEED = 0.16 // px/ms 를 넘게는 안 움직인다 (걸음 보간)
const SNAP = 220 // 이만큼 멀어지면 (부재 따라잡기 등) 그냥 옮긴다
const LOOK_EVERY = [7000, 14000]
const LOOK_FOR = [2000, 3000]

export function createFollow(seed = 1) {
  let s = seed >>> 0 || 1
  const rand = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296)
  return { trail: [], x: null, y: null, facing: 1, look: null, nextLook: null, rand, key: null }
}

function sampleAt(trail, t) {
  // trail 은 시간순. t 보다 늦지 않은 마지막 기록
  let best = trail[0]
  for (const p of trail) { if (p.ts <= t) best = p; else break }
  return best
}

/**
 * 한 프레임 진행. owner: positions[주인] ({ x, y(발), baseY, pose, facing, hidden })
 * → { x, y, facing, pose: 'walk'|'stand'|'sit'|'lie', hidden, frame }
 */
export function stepFollow(f, owner, ts, { sleeping = false, flying = false } = {}) {
  if (!owner || owner.hidden) {
    f.trail = []; f.x = null
    return { hidden: true }
  }
  const foot = owner.baseY ?? owner.y
  f.trail.push({ ts, x: owner.x, y: foot, pose: owner.pose, facing: owner.facing ?? 1 })
  while (f.trail.length > 2 && f.trail[1].ts < ts - LAG_MS * 2) f.trail.shift()
  const back = sampleAt(f.trail, ts - LAG_MS)
  const ownerMoving = owner.pose === 'walk'
  let tx, ty, pose
  if (ownerMoving || back.pose === 'walk') {
    // 0.5초 전 주인 자리에서, 그때 바라보던 방향의 뒤쪽
    tx = back.x - back.facing * BEHIND
    ty = back.y
    pose = 'walk'
    f.look = null
  } else {
    // 멈춰 있으면 옆자리 (바라보는 쪽 뒤). 잠들면 웅크림
    const side = -(owner.facing ?? 1)
    tx = (owner.x) + side * BESIDE
    ty = foot
    pose = sleeping ? 'lie' : owner.pose === 'sit' || owner.pose === 'lie' ? 'sit' : 'stand'
    // 가끔 혼자 두리번 (2~3초), 자는 중엔 안 함
    if (!sleeping) {
      if (f.nextLook == null) f.nextLook = ts + LOOK_EVERY[0] + f.rand() * (LOOK_EVERY[1] - LOOK_EVERY[0])
      if (!f.look && ts >= f.nextLook) {
        f.look = { until: ts + LOOK_FOR[0] + f.rand() * (LOOK_FOR[1] - LOOK_FOR[0]), dx: (f.rand() < 0.5 ? -1 : 1) * (6 + f.rand() * 8) }
        f.nextLook = null
      }
      if (f.look && ts >= f.look.until) f.look = null
      if (f.look) tx += f.look.dx
    } else f.look = null
  }
  if (f.x == null || Math.hypot(tx - f.x, ty - f.y) > SNAP) { f.x = tx; f.y = ty }
  else if (pose === 'walk') {
    // 걷는 중엔 주인이 지나간 길 위 그대로 (계단·벽을 가로지르지 않게)
    if (Math.abs(tx - f.x) > 0.3) f.facing = Math.sign(tx - f.x)
    f.x = tx; f.y = ty
  } else {
    const dt = Math.min(64, Math.max(0, ts - (f.lastTs ?? ts)))
    const dx = tx - f.x, dy = ty - f.y
    const d = Math.hypot(dx, dy)
    // 멈춘 주인 옆자리로 몇 걸음 (같은 바닥 위라 짧다)
    const max = SPEED * dt
    if (d > max && d > 0) { f.x += (dx / d) * max; f.y += (dy / d) * max } else { f.x = tx; f.y = ty }
    if (Math.abs(dx) > 0.3) f.facing = Math.sign(dx)
    if (d > 1.5 && pose !== 'lie') pose = 'walk'
  }
  if (pose !== 'walk' && !f.look) f.facing = owner.facing ?? f.facing
  if (f.look && pose !== 'walk') f.facing = Math.floor(ts / 700) % 2 ? 1 : -1 // 두리번두리번
  f.lastTs = ts
  return {
    hidden: false, x: f.x, y: f.y, facing: f.facing, pose,
    lift: flying && pose !== 'lie' ? 5 + Math.round(Math.sin(ts / 260)) : 0,
    frame: Math.floor(ts / (flying ? 160 : 220)) % 2,
  }
}
