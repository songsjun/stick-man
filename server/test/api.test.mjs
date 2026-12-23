// Runs against a local Worker. See server/README.md.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const base = process.env.API || 'http://localhost:8787'
// Every page in ALLOWED_ORIGINS. The other tests call from the first one.
const origins = ['https://stickman.kapy.bar', 'https://stick-man.filda.workers.dev', 'https://toktokfly.github.io', 'https://stick-man-fork.filda.workers.dev']
const [origin] = origins
const wrangler = (process.env.WRANGLER || 'npx wrangler@4').split(' ')
// The rate limits count per address, so each test pretends to be a new visitor.
// Cloudflare overwrites this header in production. Only the local server believes it.
const net = '10.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250) + '.'
let visitors = 0
const visit = () => net + ++visitors

function sql(command) {
  const [run, ...args] = [...wrangler, 'd1', 'execute', 'stickman', '--local', '--json', '--command', command]
  const out = execFileSync(run, args, { cwd: new URL('../..', import.meta.url), stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out)[0].results
}
async function call(ip, method, path, { token, body, headers } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { Origin: origin, 'CF-Connecting-IP': ip, ...(token && { Authorization: 'Bearer ' + token }), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
  })
  const text = await response.text()
  return { status: response.status, headers: response.headers, text, body: text ? JSON.parse(text) : null }
}
const join = async ip => (await call(ip, 'POST', '/v1/players')).body.token
const solo = {
  mode: 'solo', seat: 0, room: null, difficulty: 'Hard', pace: 'Quick', ended: 'finished', winner: 0,
  hp: [320, 0], recruits: [6, 9], frames: 5000, seconds: 90, endedAgo: 0, pen: 'touch', view: [390, 844],
  rules: { stats: [1, 2], repairRate: 50 },
  timeline: [[1, 'recruit', 0, 2, 0], [120, 'state', [500, 500], [[0, 0, 1], [0, 0, 0]]]],
  drawings: [{ frame: 0, tries: 1, read: 2, used: 2, ms: 1500, color: '#1d273b', lines: [[[0, 0], [5, 9]]] }]
}
const duel = (room, seat, more) => ({ ...solo, mode: 'duel', room, seat, difficulty: null, pace: null, ...more })
const put = (ip, token, body, id = crypto.randomUUID(), headers) =>
  call(ip, 'PUT', '/v1/reports/' + id, { token, body, headers })
const code = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('')
const matchOf = id => sql(`SELECT m.* FROM matches m JOIN reports r USING (match_id) WHERE r.id = '${id}'`)[0]

test('health check sees the migrated tables', async () => {
  assert.equal((await call(visit(), 'GET', '/v1/health')).status, 200)
})

test('stores a whole match', async () => {
  const ip = visit(), token = await join(ip), id = crypto.randomUUID()
  assert.equal((await put(ip, token, solo, id)).status, 201)
  const [row] = sql(`SELECT r.*, s.params FROM reports r JOIN rulesets s ON s.hash = r.ruleset WHERE r.id = '${id}'`)
  assert.deepEqual(JSON.parse(row.timeline), solo.timeline)
  assert.deepEqual(JSON.parse(row.drawings), solo.drawings)
  assert.deepEqual(JSON.parse(row.params), solo.rules)
  assert.deepEqual([row.winner, row.hp0, row.hp1, row.recruits1, row.frames, row.pen], [0, 320, 0, 9, 5000, 'touch'])
  assert.equal(matchOf(id).agreement, 'single')
})

test('takes the address from the connection and never returns it', async () => {
  const ip = visit(), token = await join(ip), id = crypto.randomUUID()
  const phone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1'
  const answers = [
    await put(ip, token, { ...solo, ip: '1.2.3.4', country: 'ZZ' }, id, { 'User-Agent': phone, 'X-Forwarded-For': '5.6.7.8' }),
    await put(ip, token, solo, id)
  ]
  const [row] = sql(`SELECT ip, country, browser, os, device FROM reports WHERE id = '${id}'`)
  assert.equal(row.ip, ip)
  assert.notEqual(row.country, 'ZZ')
  assert.deepEqual([row.browser, row.os, row.device], ['Safari 19', 'iOS', 'phone'])
  for (const answer of answers) assert.ok(!answer.text.includes(ip))
})

test('a repeat counts once, and only an abandoned report can be replaced', async () => {
  const ip = visit(), token = await join(ip), id = crypto.randomUUID()
  assert.equal((await put(ip, token, { ...solo, ended: 'abandoned', winner: null, frames: 900 }, id)).status, 201)
  assert.equal((await put(ip, token, solo, id)).status, 201)
  assert.equal((await put(ip, token, { ...solo, winner: 1 }, id)).status, 200)
  assert.deepEqual(sql(`SELECT ended, winner, frames FROM reports WHERE id = '${id}'`), [{ ended: 'finished', winner: 0, frames: 5000 }])
})

test('two reports of one duel become one match', async () => {
  const a = visit(), b = visit(), ta = await join(a), tb = await join(b), room = code() + ':1'
  const [ia, ib] = [crypto.randomUUID(), crypto.randomUUID()]
  // Sent at the same moment, as happens when a duel ends.
  await Promise.all([put(a, ta, duel(room, 0), ia), put(b, tb, duel(room, 1), ib)])
  const match = matchOf(ia)
  assert.deepEqual([match.reports, match.agreement, match.winner, match.same_rules], [2, 'agreed', 0, 1])
  assert.equal(matchOf(ib).match_id, match.match_id)
})

test('keeps both sides when a duel report differs', async () => {
  const a = visit(), b = visit(), ta = await join(a), tb = await join(b), name = code()
  const ids = Array.from({ length: 4 }, () => crypto.randomUUID())
  await put(a, ta, duel(name + ':1', 0), ids[0])
  await put(b, tb, duel(name + ':1', 1, { winner: 1, hp: [0, 400] }), ids[1])
  assert.deepEqual([matchOf(ids[0]).agreement, matchOf(ids[0]).winner], ['conflict', null])
  // One player closed the tab: the other report still tells the outcome.
  await put(a, ta, duel(name + ':2', 0, { ended: 'abandoned', winner: null, frames: 2000 }), ids[2])
  await put(b, tb, duel(name + ':2', 1), ids[3])
  assert.deepEqual([matchOf(ids[2]).agreement, matchOf(ids[2]).winner, matchOf(ids[2]).reports], ['partial', 0, 2])
})

test('does not join duels that only look alike', async () => {
  const a = visit(), b = visit(), ta = await join(a), tb = await join(b), name = code()
  const ids = Array.from({ length: 4 }, () => crypto.randomUUID())
  await put(a, ta, duel(name + ':1', 0), ids[0])
  await put(b, tb, duel(name + ':2', 1), ids[1]) // another round
  await put(b, tb, duel(name + ':1', 0), ids[2]) // the same seat
  await put(b, tb, duel(name + ':1', 1, { endedAgo: 3600_000 }), ids[3]) // an hour earlier
  assert.equal(new Set(ids.map(id => matchOf(id).match_id)).size, 4)
})

test('players cannot touch each other', async () => {
  const ip = visit(), a = await join(ip), b = await join(ip), id = crypto.randomUUID()
  await put(ip, a, { ...solo, ended: 'abandoned', winner: null }, id)
  assert.equal((await put(ip, b, solo, id)).status, 400)
  assert.equal(sql(`SELECT ended FROM reports WHERE id = '${id}'`)[0].ended, 'abandoned')
  for (const token of [undefined, 'x', 'A'.repeat(43)]) assert.equal((await put(ip, token, solo)).status, 401)
})

test('refuses malformed reports', async () => {
  const ip = visit(), token = await join(ip)
  const bad = [
    null, [], {}, { ...solo, mode: 'x' }, { ...solo, seat: 1 }, { ...solo, room: 'ABCDEF:1' }, duel('abc', 0),
    { ...solo, difficulty: "x'; DROP TABLE reports;--" }, { ...solo, winner: null }, { ...solo, ended: 'abandoned' },
    { ...solo, hp: [1] }, { ...solo, hp: ['1', 2] }, { ...solo, frames: -1 }, { ...solo, rules: null },
    { ...solo, rules: { a: 'x'.repeat(20_001) } }, { ...solo, timeline: [{}] }, { ...solo, drawings: 'x' }
  ]
  for (const body of bad) assert.equal((await put(ip, token, body)).status, 400, JSON.stringify(body)?.slice(0, 80))
  assert.equal((await put(ip, token, '{oops')).status, 400)
  assert.equal((await put(ip, token, { ...solo, pad: 'x'.repeat(300_000) })).status, 413)
  assert.equal((await put(ip, token, solo, 'not-a-uuid')).status, 400)
})

test('only listed pages may call it from a browser', async () => {
  const ip = visit()
  // Unrelated, not https, and only looking like a listed page.
  for (const Origin of ['https://example.com', 'http://stickman.kapy.bar', 'https://stickman.kapy.bar.example.com']) {
    const other = await call(ip, 'POST', '/v1/players', { headers: { Origin } })
    assert.equal(other.status, 403, Origin)
    assert.equal(other.headers.get('Access-Control-Allow-Origin'), null, Origin)
  }
  for (const Origin of origins) {
    const from = visit(), headers = { Origin }
    const allowed = response => assert.equal(response.headers.get('Access-Control-Allow-Origin'), Origin)
    const preflight = await call(from, 'OPTIONS', '/v1/players', { headers })
    assert.equal(preflight.status, 204, Origin)
    allowed(preflight)
    const joined = await call(from, 'POST', '/v1/players', { headers })
    allowed(joined)
    const id = crypto.randomUUID()
    const stored = await put(from, joined.body.token, { ...solo, site: 'elsewhere' }, id, headers)
    assert.equal(stored.status, 201, Origin)
    assert.equal(sql(`SELECT site FROM reports WHERE id = '${id}'`)[0].site, new URL(Origin).host)
    allowed(stored)
    // Errors need the header too, or the page cannot read why it was refused.
    allowed(await put(from, 'x', solo, undefined, headers))
  }
})

test('limits new players and requests per address', async () => {
  const refused = async (n, send) => {
    let count = 0
    for (let i = 0; i < n; i++) if ((await send()).status === 429) count++
    return count
  }
  const a = visit(), b = visit()
  assert.ok(await refused(15, () => call(a, 'POST', '/v1/players')) > 0)
  assert.ok(await refused(80, () => call(b, 'GET', '/v1/health')) > 0)
})

test('the daily job clears only old addresses', async () => {
  const ip = visit(), token = await join(ip), [old, recent] = [crypto.randomUUID(), crypto.randomUUID()]
  await put(ip, token, solo, old)
  await put(ip, token, solo, recent)
  sql(`UPDATE reports SET received_at = received_at - 31 * 86400000 WHERE id = '${old}'`)
  await (await fetch(base + '/cdn-cgi/handler/scheduled')).text()
  const rows = sql(`SELECT id, ip, city IS NOT NULL AS place, LENGTH(timeline) > 2 AS kept FROM reports WHERE id IN ('${old}', '${recent}')`)
  const byId = Object.fromEntries(rows.map(r => [r.id, r]))
  assert.equal(byId[old].ip, null)
  assert.equal(byId[recent].ip, ip)
  assert.equal(byId[old].kept, 1)
  assert.equal(byId[old].place, byId[recent].place)
})

test('unknown paths are 404', async () => {
  assert.equal((await call(visit(), 'GET', '/v1/nothing')).status, 404)
})

test('the same address serves the game, but not the files behind it', async () => {
  const file = path => readFileSync(new URL('../..' + path, import.meta.url), 'utf8')
  const pages = { '/': '/index.html', '/economy/': '/economy/index.html', '/recorder.js': '/recorder.js' }
  for (const [path, source] of Object.entries(pages)) {
    const response = await fetch(base + path)
    assert.equal(response.status, 200, path)
    assert.ok(await response.text() === file(source), path)
  }
  const hidden = [
    '/wrangler.jsonc', '/.assetsignore', '/.gitignore', '/.git/config', '/.wrangler/', '/server/README.md',
    '/server/src/index.js', '/server/migrations/0001_init.sql', '/server/test/api.test.mjs', '/nothing'
  ]
  for (const path of hidden) assert.equal((await fetch(base + path)).status, 404, path)
})

const drill = more => ({
  id: crypto.randomUUID(), meant: 4, read: 4, uncertain: false, error: null, tries: 1, ms: 2400, guide: true,
  pen: 'touch', view: [402, 690], reader: '0123456789abcdef', lines: [[[0, 0], [5, 9]]], ago: 1000, ...more
})
const practise = (ip, token, drawings) => call(ip, 'POST', '/v1/practice', { token, body: { drawings } })

test('stores practice apart from matches, without address or place', async () => {
  const ip = visit(), token = await join(ip)
  const some = [drill(), drill({ read: 2 }), drill({ read: -1, error: 'Not clear yet.', ms: null, tries: 3, guide: false })]
  const matches = sql('SELECT COUNT(*) AS n FROM matches')[0].n
  assert.deepEqual((await practise(ip, token, some)).body, { saved: 3 })
  // The same batch again changes nothing.
  assert.deepEqual((await practise(ip, token, some)).body, { saved: 0 })
  const rows = some.map(d => sql(`SELECT * FROM practice WHERE id = '${d.id}'`)[0])
  assert.deepEqual(rows.map(r => [r.meant, r.read, r.tries, r.ms, r.guide]), [[4, 4, 1, 2400, 1], [4, 2, 1, 2400, 1], [4, -1, 3, null, 0]])
  assert.deepEqual(JSON.parse(rows[0].lines), some[0].lines)
  assert.equal(rows[0].site, 'stickman.kapy.bar')
  assert.ok(Math.abs(rows[0].received_at - rows[0].drawn_at - 1000) < 50)
  assert.ok(!Object.keys(rows[0]).some(name => /ip|city|country|region|itude/.test(name)))
  assert.equal(sql('SELECT COUNT(*) AS n FROM matches')[0].n, matches)
})

test('refuses malformed practice', async () => {
  const ip = visit(), token = await join(ip)
  assert.equal((await practise(ip, 'x'.repeat(43), [drill()])).status, 401)
  const bad = [[], [drill({ meant: 7 })], [drill({ id: 'x' })], [drill({ lines: [] })], [drill({ lines: [[[0, '1']]] })],
    [drill({ reader: null })], [drill({ lines: [Array.from({ length: 4000 }, () => [100, 100])] })],
    Array.from({ length: 51 }, () => drill()), [drill(), drill({ read: 9 })]]
  for (const drawings of bad) assert.equal((await practise(ip, token, drawings)).status, 400)
})
