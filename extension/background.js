// 탭별 켜기·끄기 + 단축키(기본 Alt+Shift+M). 바꾸려면 chrome://extensions/shortcuts (웨일은 whale://extensions/shortcuts)
// 켠 탭 목록은 storage.session 에 둠: 브라우저를 닫으면 잊음, 시크릿 창 탭은 따로.
importScripts('settings.js')
const P = globalThis.MOMO_PET
const TABS_KEY = 'momoPetTabs'

async function onTabs() {
  const got = await chrome.storage.session.get(TABS_KEY)
  return new Set(got[TABS_KEY] ?? [])
}
async function settings() {
  const got = await chrome.storage.local.get(P.KEY)
  return P.normalize(got[P.KEY])
}

async function setTab(tabId, on) {
  const tabs = await onTabs()
  if (on) tabs.add(tabId)
  else tabs.delete(tabId)
  await chrome.storage.session.set({ [TABS_KEY]: [...tabs] })
  // 페이지에 알림. 스크립트가 아직 없는 탭(설치 전부터 열려 있던 탭)이면 넣어 줌 → 넣어지면 스스로 상태를 물어봄
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'tab', on })
  } catch {
    if (on) await chrome.scripting.executeScript({ target: { tabId }, files: ['settings.js', 'content.js'] }).catch(() => {})
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === 'get-tab') {
    const tabId = msg.tabId ?? sender.tab?.id
    onTabs().then((t) => reply({ on: t.has(tabId) }))
    return true
  }
  if (msg?.type === 'set-tab') {
    setTab(msg.tabId, msg.on).then(() => reply({ ok: true }))
    return true
  }
})

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const tabs = await onTabs()
  if (tabs.delete(tabId)) await chrome.storage.session.set({ [TABS_KEY]: [...tabs] })
})

// 단축키: 지금 탭에 보이면 숨기기(모든 탭 모드도 끔), 안 보이면 이 탭에 띄우기
chrome.commands.onCommand.addListener(async (cmd, tab) => {
  if (cmd !== 'toggle-pets') return
  tab ??= (await chrome.tabs.query({ active: true, currentWindow: true }))[0]
  if (!tab?.id) return
  const s = await settings()
  const visible = s.allTabs || (await onTabs()).has(tab.id)
  if (visible) {
    if (s.allTabs) { s.allTabs = false; await chrome.storage.local.set({ [P.KEY]: s }) }
    await setTab(tab.id, false)
  } else await setTab(tab.id, true)
})

// 열린 일반 탭 전부에 스크립트 넣기. 이미 있는 탭은 content.js 가 알아서 한 번만 돈다 (window.__momoPet)
// chrome:// · whale:// · 웹 스토어 같은 페이지는 브라우저가 막아서 실패 → 조용히 넘어감
async function injectAllTabs() {
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] })
  for (const tab of tabs) {
    chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['settings.js', 'content.js'] }).catch(() => {})
  }
}

// "모든 탭" 모드로 설치·업데이트되면 이미 열려 있던 탭에도 바로 넣기
chrome.runtime.onInstalled.addListener(async () => {
  if ((await settings()).allTabs) injectAllTabs()
})

// "모든 탭"을 새로 켜면, 설치 전부터 열려 있어 스크립트가 없는 탭에도 넣기 (새로고침 안 해도 뜨게)
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local' || !ch[P.KEY]) return
  const was = P.normalize(ch[P.KEY].oldValue).allTabs
  const now = P.normalize(ch[P.KEY].newValue).allTabs
  if (now && !was) injectAllTabs()
})
