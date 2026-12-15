// Node 전용 데이터 로더 (sim.js · 테스트 · 스크립트용). 브라우저는 data/index.js 를 쓴다.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const dir = dirname(fileURLToPath(import.meta.url))
const read = (name) => JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'))

export const DATA_FILES = ['characters', 'actions', 'interactions', 'places', 'events', 'lines', 'conversations', 'notes', 'gifts', 'minions']

export function loadData() {
  return Object.fromEntries(DATA_FILES.map((n) => [n, read(n)]))
}
