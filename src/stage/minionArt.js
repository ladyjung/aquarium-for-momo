// 꼬마 친구 그림 (PixelLab 도트, 마가 준 원본 이미지에서). 화면 크기 1배 = 그림 칸 1개가 무대 1
// face: 그림 속에서 바라보는 쪽 (1 오른쪽, -1 왼쪽). 걸을 때 1px 통통 튄다 (화면에서)
export const MINION_ART = {
  starbird: { w: 27, h: 50, face: -1 },
  punuti: { w: 38, h: 46, face: -1 },
  nutseater: { w: 48, h: 40, face: 1 },
}

export function minionSprite(id) {
  const a = MINION_ART[id]
  if (!a) return null
  return { href: `sprites/minions/${id}/stand.png`, ...a }
}

/** 지금 바라보는 쪽(facing)에 맞춰 뒤집어야 하나 */
export const flipFor = (id, facing) => (MINION_ART[id]?.face ?? 1) !== (facing < 0 ? -1 : 1)
