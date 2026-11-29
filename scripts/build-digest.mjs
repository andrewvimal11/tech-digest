// Builds digest.json for the Tech Digest watch app.
// Sources (free, no API keys): Hacker News front page via Algolia, dev.to for a QA pick.
// Node 18+ (uses global fetch). Run: node scripts/build-digest.mjs
import { writeFileSync } from 'node:fs'

const MAX_TITLE = 70
const DAY_MS = 24 * 60 * 60 * 1000

const clip = (s, n = MAX_TITLE) => {
  s = String(s || '').replace(/\s+/g, ' ').trim()
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s
}

const host = (url) => {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return 'news.ycombinator.com' }
}

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'tech-digest-bot' } })
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return res.json()
}

async function hnTop(n = 5) {
  const since = Math.floor((Date.now() - DAY_MS) / 1000)
  const data = await getJson(
    `https://hn.algolia.com/api/v1/search?tags=story&numericFilters=created_at_i>${since},points>50&hitsPerPage=100`,
  )
  const seen = new Set()
  return data.hits
    .filter((h) => h.title && !/^(Ask|Show|Tell|Launch) HN/i.test(h.title))
    .sort((a, b) => b.points - a.points)
    .filter((h) => {
      const key = h.title.toLowerCase().slice(0, 40)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, n)
    .map((h) => ({
      title: clip(h.title),
      detail: `${h.points} pts · ${host(h.url)}`,
    }))
}

async function qaPick() {
  const tags = ['testing', 'playwright', 'selenium', 'qa']
  const lists = await Promise.allSettled(
    tags.map((t) => getJson(`https://dev.to/api/articles?tag=${t}&top=2&per_page=10`)),
  )
  const articles = lists
    .filter((r) => r.status === 'fulfilled')
    .flatMap((r) => r.value)
    .filter((a) => Date.now() - new Date(a.published_at).getTime() < 3 * DAY_MS)
    .sort((a, b) => (b.public_reactions_count || 0) - (a.public_reactions_count || 0))
  return articles[0] ? clip(articles[0].title, 80) : null
}

const date = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata',
}).format(new Date())

const items = await hnTop(5)
if (items.length < 3) throw new Error(`Only ${items.length} stories found; keeping old digest`)

let qa = null
try { qa = await qaPick() } catch (e) { console.warn('QA pick failed:', e.message) }

const digest = { date, items, qa }
writeFileSync('digest.json', JSON.stringify(digest, null, 2) + '\n')
console.log(JSON.stringify(digest, null, 2))
