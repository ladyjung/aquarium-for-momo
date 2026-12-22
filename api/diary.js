// Vercel 서버리스 함수: POST /api/diary — 키체가 쓰는 하루 일기 (Google Gemini API 무료 등급, /api/line 과 같은 키).
// 설정: GEMINI_API_KEY (필수), GEMINI_MODEL (선택), DIARY_DAILY_CAP (선택, 기본 50).
// 키가 없거나 실패하면 204 → 게임은 "오늘은 피곤해서 정리만." 과 하이라이트 목록을 보여 준다. 자세한 건 docs/ai-lines.md.
import characters from '../data/characters.json' with { type: 'json' }
import interactions from '../data/interactions.json' with { type: 'json' }
import actions from '../data/actions.json' with { type: 'json' }
import events from '../data/events.json' with { type: 'json' }
import places from '../data/places.json' with { type: 'json' }
import notes from '../data/notes.json' with { type: 'json' }
import gifts from '../data/gifts.json' with { type: 'json' }
import minions from '../data/minions.json' with { type: 'json' }
import voices from '../data/voices.json' with { type: 'json' }
import { DEFAULT_MODEL, makeDailyCap } from './_lib/special.js'
import { readDiaryRequest, buildDiaryPrompt, geminiDiaryRequest, readGeminiDiary } from './_lib/diary.js'

const data = { characters, interactions, actions, events, places, notes, gifts, minions }
const allow = makeDailyCap(Number(process.env.DIARY_DAILY_CAP ?? 50))
const TIMEOUT_MS = 15000

const json = (status, body) => new Response(body == null ? null : JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
})

export async function POST(request, { fetchImpl = fetch } = {}) {
  const key = process.env.GEMINI_API_KEY
  if (!key) return json(204)
  let body
  try { body = await request.json() } catch { return json(400, { error: 'JSON 이 아닙니다' }) }
  const req = readDiaryRequest(body, data)
  if (req.error) return json(400, { error: req.error })
  if (!allow()) return json(429, { error: '오늘 호출 상한에 닿았습니다' })

  const { url, init } = geminiDiaryRequest(buildDiaryPrompt(req, data, voices), { key, model: process.env.GEMINI_MODEL || DEFAULT_MODEL })
  try {
    const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok) {
      const err = await res.text().catch(() => '')
      console.error('diary: Gemini API 실패', res.status, err.slice(0, 300))
      return json(204)
    }
    const text = readGeminiDiary(await res.json())
    return text ? json(200, { text }) : json(204)
  } catch (e) {
    console.error('diary: Gemini API 호출 오류', e?.message ?? e)
    return json(204)
  }
}
