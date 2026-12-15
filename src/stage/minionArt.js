// 꼬마 친구 임시 그림 (16×16 칸, 화면에선 2배 = 32×32). 마가 원본 이미지를 주면 PixelLab 도트로 바꾼다
// 글자: . 빈칸  o 테두리  a 몸  b 그림자  w 흰자  e 눈  c 볼/포인트
const PAL = {
  punuti: { o: '#3a2a35', a: '#f1c6d6', b: '#d79ab3', w: '#ffffff', e: '#2a1d24', c: '#ff8fae' },
  nutseater: { o: '#2e1f14', a: '#b27a48', b: '#8a5631', w: '#f3e3c8', e: '#1c130c', c: '#e8b780' },
  starbird: { o: '#2b2a3f', a: '#ffd86b', b: '#e0a93c', w: '#ffffff', e: '#1d1c2b', c: '#fff4b0' },
}
const BODY = {
  // 동그란 몸 + 짧은 발 (걸을 때 발이 번갈아)
  round: [
    '................',
    '................',
    '................',
    '.....oooooo.....',
    '....oaaaaaao....',
    '...oaaaaaaaao...',
    '..oaaweaaweaao..',
    '..oaaeeaaeeaao..',
    '..ocaaaaaaaaco..',
    '..oaaaaooaaaao..',
    '..obaaaaaaaabo..',
    '...obaaaaaabo...',
    '....obbbbbbo....',
    '.....oooooo.....',
  ],
  squirrel: [
    '................',
    '.........ooo....',
    '..o..o..oaaao...',
    '.oao.oaooaaaao..',
    '.oaaoaaaoaaaao..',
    '.oaaaaaaaoaaao..',
    '.oawaaawaoaaao..',
    '.oaeaaaeaobaao..',
    '.ocaaaaacobaao..',
    '..oaaooaaobao...',
    '..ooaccaaoboo...',
    '..oaacccaao.....',
    '..oaaaaaaao.....',
    '...ooooooo......',
  ],
  bird: [
    '................',
    '......o.o.......',
    '.....oco........',
    '....oaaaao......',
    '...oaaaaaao.....',
    '...oawaaawoo....',
    '...oaeaaaeocco..',
    '..ooaaaaaaocco..',
    '.obboaaaaao.o...',
    '.obbboaaaao.....',
    '..obbboaaao.....',
    '...ooobbbo......',
    '......ooo.......',
    '................',
  ],
}
const SHAPE = { punuti: 'round', nutseater: 'squirrel', starbird: 'bird' }
const FEET = {
  0: ['....o.....o.....', '...oo.....oo....'],
  1: ['.....o...o......', '....oo...oo.....'],
}

/** → [[x, y, w, color], ...] 가로 칸 묶음 (16×16, 발 기준 맨 아래) */
export function minionRuns(id, pose = 'stand', frame = 0) {
  const pal = PAL[id] ?? PAL.punuti
  const shape = BODY[SHAPE[id] ?? 'round']
  let rows = [...shape]
  if (id === 'starbird') {
    // 날갯짓: 날개를 한 칸 올렸다 내렸다
    if (frame) rows = rows.map((r, y) => (y >= 8 && y <= 10 ? r.replace(/^\.ob/, '..o').replace(/^\.\.ob/, '.obb') : r))
    rows.push('................', '................')
  } else if (pose === 'lie' || pose === 'sit') {
    rows = ['................', '................', ...rows]
  } else {
    rows.push(...FEET[pose === 'walk' ? frame % 2 : 0])
  }
  if (pose === 'lie') rows = rows.map((r) => r.replace(/we/g, 'oo').replace(/ew/g, 'oo').replace(/ee/g, 'aa').replace(/e/g, 'o').replace(/w/g, 'a')) // 눈 감기
  rows = rows.slice(-16)
  const out = []
  rows.forEach((r, y) => {
    let x = 0
    while (x < r.length) {
      const ch = r[x]
      if (ch === '.') { x++; continue }
      let n = 1
      while (r[x + n] === ch) n++
      out.push([x, y, n, pal[ch]])
      x += n
    }
  })
  return out
}
