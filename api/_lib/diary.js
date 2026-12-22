// 키체의 하루 일기 (Gemini) — 요청 검사 · 프롬프트 만들기 · 응답 꺼내기. 네트워크를 모르는 순수 함수만 둔다 (테스트용).
//
// 게임은 그날 있었던 일을 문장이 아니라 id 로만 보낸다 (누가·무슨 행동·무슨 선물·결과).
// 문장은 여기서 데이터 파일로 만든다. 그래서 이 주소를 아무나 불러도 이 집 이야기 말고는 쓸 수 없다.
import { DEFAULT_MODEL } from './special.js'

export const WRITER = 'khice'
export const MAX_FACTS = 10
export const MIN_CHARS = 120
export const MAX_CHARS = 520 // 마: 200~500자. 조금 넘친 건 문장 끝에서 자른다
const TEI_CALL = '그이' // 마가 고른 세 가지(그이·그 사람·테이) 중 하나

const LABEL = /^[가-힣 ]{1,10}$/
const ID = /^[a-z][a-z0-9_]{0,48}$/
const HHMM = /^\d\d:\d\d$/
const DATE = /^(별빛|그림자) \d{1,2}월 \d{1,2}일$/
const OUTCOME = { great: '아주 즐겁게', good: '사이좋게', awkward: '조금 어색하게', fight: '투닥거리며' }

// 행동 id 를 꾸미는 앞뒤 말 (gather_xxx, crew_xxx, xxx_done 등) → 원래 id
const PREFIXES = ['gather_', 'crew_', 'follow_', 'return_']
const SUFFIXES = ['_refuse', '_done', '_start']

const arr = (x) => (Array.isArray(x) ? x : x ? Object.values(x).find(Array.isArray) ?? [] : [])

/** 요청을 검사하고 정리한다. 이상하면 { error } */
export function readDiaryRequest(body, data) {
  if (!body || typeof body !== 'object') return { error: '본문이 없습니다' }
  const ids = new Set(data.characters.characters.map((c) => c.id))
  const label = (v) => (typeof v === 'string' && LABEL.test(v) ? v : null)
  const id = (v) => (typeof v === 'string' && ID.test(v) ? v : null)
  const facts = []
  for (const f of Array.isArray(body.facts) ? body.facts.slice(0, MAX_FACTS) : []) {
    if (!f || typeof f !== 'object' || !id(f.kind)) continue
    const actors = (Array.isArray(f.actors) ? f.actors : []).filter((a) => ids.has(a)).slice(0, 4)
    facts.push({
      kind: f.kind, key: id(f.key), actors,
      outcome: OUTCOME[f.outcome] ? f.outcome : null,
      gift: id(f.gift),
      hhmm: typeof f.hhmm === 'string' && HHMM.test(f.hhmm) ? f.hhmm : null,
      heard: f.heard === true,
    })
  }
  const weather = (Array.isArray(body.weather) ? body.weather : []).map(label).filter(Boolean).slice(0, 4)
  return {
    date: typeof body.date === 'string' && DATE.test(body.date) ? body.date : null,
    weather,
    mood: label(body.mood),
    wasOut: body.wasOut === true,
    facts,
  }
}

/** 데이터에서 id 로 이름을 찾는 표 */
function lookup(data) {
  const byId = new Map()
  const put = (list, kind) => { for (const x of arr(list)) if (x?.id) byId.set(`${kind}:${x.id}`, x) }
  put(data.interactions, 'i')
  put(data.actions, 'a')
  put(data.events?.events, 'e')
  put(data.places?.npcs, 'n')
  put(data.notes?.notes, 'note')
  put(data.gifts?.items, 'g')
  put(data.minions?.minions, 'm')
  const evByLines = new Map(arr(data.events?.events).map((e) => [e.lines, e]))
  const chars = Object.fromEntries(data.characters.characters.map((c) => [c.id, c]))
  const actionLabel = (key) => {
    if (!key) return null
    let k = key
    for (const p of PREFIXES) if (k.startsWith(p)) k = k.slice(p.length)
    for (const s of SUFFIXES) { const i = k.indexOf(s); if (i > 0) k = k.slice(0, i) }
    return (byId.get(`i:${k}`) ?? byId.get(`a:${k}`))?.label
      ?? arr(data.actions).find((a) => a.lines === key || a.returnLines === key)?.label ?? null
  }
  return { byId, evByLines, chars, actionLabel }
}

/** 사실 하나 → 짧은 한국어 한 줄. 모르는 건 null (버린다) */
export function describeFact(f, data, L = lookup(data)) {
  const name = (id) => (id === WRITER ? '나(키체)' : id === 'tei' ? `${TEI_CALL}(테이)` : L.chars[id]?.short ?? null)
  const [a, b] = f.actors.map(name)
  const gift = f.gift ? L.byId.get(`g:${f.gift}`)?.label ?? null : null
  let text = null
  switch (f.kind) {
    case 'interaction': {
      const what = L.actionLabel(f.key)
      if (!what || !a) break
      text = `${a}${b ? `와 ${b}` : ''}: ${what}${f.outcome ? ` (${OUTCOME[f.outcome]})` : ''}${gift ? ` — 선물은 ${gift}` : ''}`
      break
    }
    case 'refuse': { const what = L.actionLabel(f.key); if (what && a && b) text = `${b}가 ${a}의 '${what}' 제안을 거절함`; break }
    case 'action': case 'gather': case 'outing': case 'return': case 'complete': {
      const what = L.actionLabel(f.key)
      if (!what) break
      const who = f.actors.map(name).filter(Boolean).join(', ')
      text = `${who || '누군가'}: ${what}${f.kind === 'complete' ? ' (다 완성함)' : f.kind === 'gather' ? ' (다 같이)' : ''}`
      break
    }
    case 'event': { const ev = L.evByLines.get(f.key); if (ev) text = `집에 생긴 일: ${ev.label}`; break }
    case 'npc': { const n = L.byId.get(`n:${(f.key ?? '').replace(/^npc_/, '')}`); if (n && a) text = `${a}가 바깥에서 ${n.short ?? n.name}을(를) 만남`; break }
    case 'note': { const n = L.byId.get(`note:${(f.key ?? '').replace(/^note_/, '')}`); const from = n?.from ? L.byId.get(`n:${n.from}`)?.short : null; text = `혈맹 쪽지가 옴${from ? ` (${from})` : ''}`; break }
    case 'minion': { const m = L.byId.get(`m:${(f.key ?? '').replace(/^minion_/, '')}`); if (m && a) text = `꼬마 친구 ${m.name}가 나타나 ${a}를 졸졸 따라다님`; break }
    case 'fall': if (a) text = `${a}가 자다가 침대에서 떨어짐 (쿵!)`; break
    case 'laugh': if (a) text = `${a}가 웃음이 터짐`; break
    case 'obsession': if (a) text = `${a}가 무언가에 푹 빠짐`; break
    case 'surprise': if (a && b) text = `${a}가 ${b}의 흑마법을 처음 보고 깜짝 놀람`; break
    case 'touch': if (a) text = `${a}: 어디선가 따뜻한 손길을 느낌`; break
    case 'witness': if (a) text = `${a}가 넘어진 사람을 살피러 감`; break
    default: break
  }
  if (!text) return null
  return `${f.hhmm ? `${f.hhmm} ` : ''}${text}${f.heard ? ' [키체는 외출 중이라 나중에 전해 들음]' : ''}`
}

/** → { system, user } */
export function buildDiaryPrompt(req, data, voices) {
  const v = voices.characters[WRITER] ?? {}
  const system = [
    '너는 작은 관찰형 게임 속 캐릭터 "키체"가 되어, 잠들기 전에 오늘 하루 일기를 쓴다. 한국어.',
    `# 세계\n${voices.world}`,
    `# 키체\n${v.who ?? ''}\n말투: ${v.voice ?? ''}`,
    ['# 규칙',
      '- 키체의 1인칭 일기. 반말 혼잣말 일기체. 28살 어른의 차분하고 담담한 말투. 느낌표는 정말 신난 순간에 한두 번까지만, "으응"·"헤헤" 같은 말은 쓰지 않는다. 먹을 것 얘기가 자연스럽게 섞인다.',
      `- 남편 테이는 일기에서 "${TEI_CALL}"라고 부른다. 다른 사람은 이름으로.`,
      `- ${MIN_CHARS + 80}~500자. 한두 문단. 제목·날짜·목록·마크다운·이모지 없이 글만.`,
      '- 아래 "오늘 있었던 일"만 쓴다. 없는 사건이나 새 설정을 지어내지 않는다. 다 쓰지 않고 마음에 남은 것 위주로 골라도 된다.',
      '- [전해 들음] 표시가 붙은 일은 키체가 직접 보지 못했다. "돌아와 보니 ~했대", "~했다고 한다"처럼 쓴다.',
      '- 플레이어나 게임이라는 말은 쓰지 않는다.',
      '- 답은 JSON 하나만: {"text":"…"}',
    ].join('\n'),
  ].join('\n\n')
  const L = lookup(data)
  const lines = req.facts.map((f) => describeFact(f, data, L)).filter(Boolean)
  const user = [
    req.date && `날짜: ${req.date}`,
    req.weather.length && `날씨: ${req.weather.join(' → ')}`,
    req.mood && `오늘 키체 기분: 대체로 ${req.mood}`,
    req.wasOut && '키체는 오늘 한동안 밖에 나가 있었다.',
    `# 오늘 있었던 일\n${lines.length ? lines.join('\n') : '(별일 없이 조용한 하루)'}`,
    '오늘 일기를 써 줘.',
  ].filter(Boolean).join('\n')
  return { system, user, facts: lines.length }
}

export const DIARY_SCHEMA = { type: 'OBJECT', properties: { text: { type: 'STRING' } }, required: ['text'] }

export function geminiDiaryRequest({ system, user }, { key, model = DEFAULT_MODEL }) {
  return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: DIARY_SCHEMA, maxOutputTokens: 1200, temperature: 0.9 },
      }),
    },
  }
}

/** 모델이 쓴 글을 다듬는다. 너무 짧거나 모양이 틀리면 null */
export function cleanDiaryText(text) {
  let s = String(text ?? '').replace(/\r/g, '').replace(/[*#`]/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
  s = s.replace(/^["'“”]+|["'“”]+$/g, '').trim()
  if (s.length < MIN_CHARS) return null
  if (s.length > MAX_CHARS) {
    const cut = s.slice(0, MAX_CHARS)
    const end = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('!'), cut.lastIndexOf('?'), cut.lastIndexOf('…'))
    s = end > MIN_CHARS ? cut.slice(0, end + 1) : cut
  }
  return s
}

/** Gemini 응답 → 일기 글 | null */
export function readGeminiDiary(res) {
  const cand = res?.candidates?.[0]
  if (!cand || cand.finishReason !== 'STOP') return null
  const raw = (cand.content?.parts ?? []).map((p) => p.text ?? '').join('')
  let parsed
  try { parsed = JSON.parse(String(raw).trim().replace(/^```(?:json)?\s*|\s*```$/g, '')) } catch { return null }
  return cleanDiaryText(parsed?.text)
}
