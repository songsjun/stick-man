// Runs against a local Worker, whose battles are 20 times faster. See server/README.md.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import rules from '../../battle.js'
import { cleanName } from '../src/names.js'
import { paces } from '../src/scores.js'
import { base, enter, open, until, visit } from './rooms.mjs'

// Every page in ALLOWED_ORIGINS. The other tests call from the first one.
const origins = ['https://stickman.kapy.bar', 'https://stick-man.filda.workers.dev', 'https://toktokfly.github.io', 'https://stick-man-fork.filda.workers.dev']
const [origin] = origins
const wrangler = (process.env.WRANGLER || 'npx wrangler@4').split(' ')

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
    { ...solo, hp: [1] }, { ...solo, hp: ['1', 2] }, { ...solo, frames: -20_000 }, { ...solo, rules: null },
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
  const pages = { '/': '/index.html', '/economy/': '/economy/index.html', '/recorder.js': '/recorder.js', '/battle.js': '/battle.js' }
  for (const [path, source] of Object.entries(pages)) {
    const response = await fetch(base + path)
    assert.equal(response.status, 200, path)
    assert.ok(await response.text() === file(source), path)
  }
  const hidden = [
    '/wrangler.jsonc', '/.assetsignore', '/.gitignore', '/.git/config', '/.wrangler/', '/server/README.md',
    '/server/src/index.js', '/server/src/room.js', '/server/migrations/0001_init.sql', '/server/test/api.test.mjs', '/nothing'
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

// ---- Leaderboards ----
// A match against the AI that ends with its castle destroyed.
function won(kills, seconds, more = {}) {
  const { side = 0, foes = kills + 1, ...rest } = more
  const timeline = [[1, 'recruit', side, 2, 0]]
  for (let i = 1; i <= foes; i++) timeline.push([2 + i, 'recruit', 1 - side, 0, i])
  for (let i = 1; i <= kills; i++) timeline.push([1900 + i, 'lost', 1 - side, 0, i])
  const pair = (own, foe) => side ? [foe, own] : [own, foe]
  return {
    ...solo, pace: 'Quick', rules: { aiPaces: { Quick: 3 } }, winner: side, hp: pair(500, 0), recruits: pair(1, foes),
    frames: 1800 + seconds * 60, seconds: 30 + seconds, timeline, ...rest
  }
}
const standingOf = async (ip, token, id) => (await call(ip, 'GET', '/v1/scores/' + id, { token })).body
async function play(name, report, { place, origin: from, token } = {}) {
  const ip = visit(), id = crypto.randomUUID()
  token ??= await join(ip)
  if (name) assert.equal((await call(ip, 'PUT', '/v1/name', { token, body: { name } })).status, 200)
  assert.equal((await put(ip, token, report, id, from && { Origin: from })).status, 201)
  if (place) sql(`UPDATE scores SET city = '${place}', region = NULL, country = 'CA' WHERE report_id = '${id}'`)
  return { ip, token, id, at: () => standingOf(ip, token, id) }
}
const clearBoards = () => sql('DELETE FROM scores')
const brief = rows => rows.map(r => `${r.rank} ${r.name} ${r.kills}${r.me ? ' me' : ''}`)

test('ranks by kills, then by the shorter battle, one place for each player', async () => {
  clearBoards()
  const a = await play('Ann', won(20, 60)), b = await play('Bob', won(22, 90)), c = await play('Cat', won(20, 50))
  await play(null, won(5, 20), { token: b.token }) // worse than Bob's best: no second place
  for (const [i, city] of ['A', 'B', 'C'].entries()) sql(`UPDATE scores SET city = '${city}' WHERE report_id = '${[a, b, c][i].id}'`)
  const s = await a.at()
  assert.deepEqual(brief(s.near), ['1 Bob 22', '2 Cat 20', '3 Ann 20 me'])
  assert.deepEqual([s.scope, s.rank, s.total, s.record, s.goal], ['world', 3, 3, null, { name: 'Cat', frames: 600 }])
  assert.deepEqual((await c.at()).goal, { name: 'Bob', kills: 2 }) // Cat was faster, so 22 is enough
  const top = await b.at()
  assert.deepEqual([top.rank, top.goal, top.record], [1, null, 'board'])
  assert.ok(!JSON.stringify([s, top]).includes(a.ip) && !/player_id|report_id|"ip"/.test(JSON.stringify([s, top])))
})

test('a city has its own board from three players on, and records are real', async () => {
  clearBoards()
  const place = 'Edmonton'
  await play('World', won(40, 90), { place: 'Paris' })
  const a = await play('Ann', won(10, 60), { place })
  assert.deepEqual([(await a.at()).scope, (await a.at()).rank, (await a.at()).record], ['world', 2, null])
  const b = await play('Bob', won(11, 60), { place }), c = await play('Cat', won(12, 60), { place })
  const s = await c.at()
  assert.deepEqual([s.scope, s.city, s.rank, s.total, s.record], ['city', place, 1, 3, 'board'])
  // The same again is first place without a record.
  const again = await play(null, won(11, 60), { place, token: c.token })
  const t = await again.at()
  assert.deepEqual([t.rank, t.record, t.best], [2, null, { kills: 12, frames: 3600, rank: 1 }])
  // Better than one's own best, not than the board's.
  const more = await play(null, won(11, 30), { place, token: a.token })
  assert.deepEqual([(await more.at()).rank, (await more.at()).record], [2, 'own'])
  assert.equal((await b.at()).rank, 3)
})

test('only a destroyed castle and numbers that fit together count', async () => {
  clearBoards()
  const reject = async (why, report) => {
    const s = await (await play(null, report)).at()
    assert.deepEqual(s, { counted: false, reason: 'unranked' }, why)
  }
  await reject('lost', won(10, 60, { winner: 1, hp: [0, 500] }))
  await reject('won on time', won(10, 180, { hp: [500, 461] }))
  await reject('draw', won(10, 60, { winner: 2, hp: [0, 0] }))
  await reject('left', won(10, 60, { ended: 'abandoned', winner: null }))
  await reject('economy', won(10, 60, { mode: 'economy', pace: null }))
  await reject('faster than real time', won(10, 60, { seconds: 20 }))
  await reject('more enemies than the AI can send', won(60, 40))
  await reject('counts differ', won(10, 60, { recruits: [1, 30] }))
  await reject('no drawing', won(10, 60, { drawings: [] }))
  // One enemy fell the moment it arrived, so the timeline never saw it.
  assert.equal((await (await play(null, won(10, 60, { recruits: [1, 12] }))).at()).near[0].kills, 11)
  clearBoards()
  const twice = won(10, 60)
  twice.timeline.push([3000, 'lost', 1, 0, 1])
  await reject('one soldier dies twice', twice)
  assert.equal(sql('SELECT COUNT(*) AS n FROM scores')[0].n, 0)
})

// One round in a real room, up to a castle that falls. The host wins.
async function duelled() {
  const a = await open(), b = await enter(a.code)
  await until(() => a.at?.ready.length === 2 && b.at, 'two players')
  for (const p of [a, b]) p.send({ type: 'ready', round: 0 })
  await until(() => a.at.round === 1 && b.at.round === 1, 'a battle')
  for (let i = 1; i <= 5; i++) a.recruit(2, i)
  b.recruit(0, 1); b.recruit(3, 2)
  await until(() => b.at.game.winner !== undefined, 'the end')
  const { winner, hp, count, frame } = b.at.game
  assert.deepEqual([winner, hp[1]], [0, 0])
  a.leave()
  const report = (player, more) => ({
    ...duel(a.code + ':1', player === a ? 0 : 1), winner, hp, recruits: count, frames: frame, seconds: 60, proof: player.key, ...more
  })
  return { report, a, b }
}

test('a match counts for its map, and for the first one when it names none', async () => {
  clearBoards()
  const [{ id: first }] = rules.maps, on = id => won(8, 60, { rules: { aiPaces: { Quick: 3 }, map: { id } } })
  await play('Before', won(9, 60)); await play('Now', on(first))
  assert.equal((await (await play('Lost', on('no-such-map'))).at()).counted, false)
  const board = query => call(visit(), 'GET', '/v1/boards/solo/world' + query)
  for (const query of ['', '?map=' + first]) assert.deepEqual(brief((await board(query)).body.rows), ['1 Before 9', '2 Now 8'])
  assert.equal((await board('?map=no-such-map')).status, 400)
  assert.equal((await call(visit(), 'POST', '/v1/rooms', { body: { key: crypto.randomUUID(), map: 'no-such-map' } })).status, 400)
})

test('a duel counts once both players report what their room saw', async () => {
  clearBoards()
  const { report, a, b } = await duelled()
  const winner = await play('Win', report(a))
  assert.deepEqual(await winner.at(), { counted: false, reason: 'waiting' })
  const loser = await play('Lose', report(b)), s = await winner.at()
  assert.deepEqual([s.counted, s.board, s.rank, s.near[0].kills], [true, 'duel', 1, 2])
  assert.equal((await loser.at()).counted, false)
  assert.ok(!JSON.stringify(sql(`SELECT * FROM reports WHERE id = '${winner.id}'`)).includes(a.key))
})

test('a duel that the room did not see that way does not count', async () => {
  clearBoards()
  const { report, a, b } = await duelled(), ta = await join(visit()), tb = await join(visit())
  const tried = async (mine, theirs = {}, winner = ta, loser = tb) => {
    // Without the reports of the last try, which would take the seats of the match.
    const x = await play(null, report(a, mine), { token: winner }), y = await play(null, report(b, theirs), { token: loser })
    const { counted } = await x.at()
    sql(`DELETE FROM reports WHERE id IN ('${x.id}', '${y.id}')`)
    return counted
  }
  assert.equal(await tried({ proof: undefined }), false) // an old page
  assert.equal(await tried({ proof: crypto.randomUUID() }), false) // somebody else
  assert.equal(await tried({ proof: b.key }), false) // the other seat
  assert.equal(await tried({ frames: 2000 }, { frames: 2000 }), false)
  assert.equal(await tried({ recruits: [5, 40] }, { recruits: [5, 40] }), false)
  assert.equal(await tried({ room: a.code + ':2' }, { room: a.code + ':2' }), false)
  assert.equal(await tried({}, { ended: 'abandoned', winner: null }), false)
  assert.equal(await tried({}, {}, ta, ta), false) // one browser on both sides
  assert.equal(await tried({}, {}, await join(visit())), false) // a second account for the same win
  assert.equal(await tried({}), true)
})

test('a better match elsewhere leaves the place at home', async () => {
  clearBoards()
  const place = 'Edmonton', a = await play('Ann', won(10, 60), { place })
  await play('Bob', won(9, 60), { place })
  const c = await play('Cat', won(8, 60), { place })
  await play(null, won(20, 60), { token: a.token, place: 'Calgary' })
  // The place is only known after the score was saved, so choose the best again as the README says.
  sql(readFileSync(new URL('../README.md', import.meta.url), 'utf8').match(/UPDATE scores SET best = \(report_id[^`]*/)[0])
  assert.deepEqual(brief((await c.at()).near), ['1 Ann 10', '2 Bob 9', '3 Cat 8 me'])
  const world = (await call(visit(), 'GET', '/v1/boards/solo/world')).body
  assert.deepEqual(brief(world.rows), ['1 Ann 20', '2 Bob 9', '3 Cat 8'])
})

test('the Worker and the page agree on the AI and on names', async () => {
  const rules = readFileSync(new URL('../../battle.js', import.meta.url), 'utf8')
  assert.deepEqual(paces, new Function('return ' + rules.match(/const aiPaces=(\{.*?\})/)[1])())
  const script = readFileSync(new URL('../../scores.js', import.meta.url), 'utf8')
  // The page's own code, with a pick that takes every animal instead of one.
  const list = script.match(/const dinosaurs=\([^]*?\.split\(' '\)/)[0], usual = script.match(/function usual\(city\)\{[^]*?\n \}/)[0]
  const { dinosaurs, every } = new Function(`const made=[],pick=list=>{made.push(list);return ''};${list};${usual}
    return {dinosaurs,every(city){made.length=0;const place=usual(city);return made[0].map(animal=>place+animal)}}`)()
  const cities = readFileSync(new URL('cities.txt', import.meta.url), 'utf8').trim().split('\n')
  assert.ok(cities.length > 200 && dinosaurs.length === 50)
  assert.deepEqual(every(), dinosaurs)
  assert.ok(every('Edmonton').includes('Edmonton Dilophosaurus'))
  // The Worker takes every name the page can make, and takes it unchanged.
  const names = [undefined, ...cities].flatMap(every)
  assert.deepEqual(names.filter(name => cleanName(name) !== name), [])
})

test('the test site has boards of its own', async () => {
  clearBoards()
  await play('Live', won(10, 60))
  await play('Test', won(20, 60), { origin: origins[3] })
  const read = from => call(visit(), 'GET', '/v1/boards/solo/world', { headers: { Origin: from } })
  assert.deepEqual(brief((await read(origins[0])).body.rows), ['1 Live 10'])
  assert.deepEqual(brief((await read(origins[1])).body.rows), ['1 Live 10'])
  assert.deepEqual(brief((await read(origins[3])).body.rows), ['1 Test 20'])
})

test('a board shows the first 20 and the asking player', async () => {
  clearBoards()
  const all = []
  for (let i = 0; i < 22; i++) all.push(await play('P' + i, won(40 - i, 100)))
  const { ip, token } = all[21]
  const seen = (await call(ip, 'GET', '/v1/boards/solo/world', { token })).body
  assert.deepEqual([seen.total, seen.rows.length, brief([seen.own])[0]], [22, 20, '22 P21 19 me'])
  assert.equal(brief((await call(ip, 'GET', '/v1/boards/solo/world', { token: all[0].token })).body.rows)[0], '1 P0 40 me')
  assert.equal((await call(ip, 'GET', '/v1/boards/gold/world')).status, 404)
})

test('names are cleaned, refused, changed and hidden', async () => {
  clearBoards()
  const ip = visit(), token = await join(ip)
  const set = body => call(ip, 'PUT', '/v1/name', { token, body })
  for (const [given, kept] of [['  埃德蒙顿双脊龙 ', '埃德蒙顿双脊龙'], ['A\u200bnn\u202e  Lee', 'Ann Lee'], ["O'Neil-2", "O'Neil-2"], ['Scunthorpe', 'Scunthorpe'], ['Takashi Fukuda', 'Takashi Fukuda'], ['你妈妈好', '你妈妈好'], ['St. Albert Rex', 'St. Albert Rex'], ['J R R', 'J R R'], ['Cassandra', 'Cassandra'], ['Zoë', 'Zoë']]) {
    const { status, body } = await set({ name: given })
    assert.deepEqual([status, body.name], [200, kept], given)
  }
  for (const bad of ['', '   ', '<b>x</b>', 'a@b.ca', 'www.x.com', 'QQ 123456', '1234', 'F-u c-k', 'sh1t', 'fuuuck', 's e x', 'cunts', 'f\u0443ck', '傻 逼', '傻B', '\u3164', 'a.b', 'x'.repeat(33), '龙'.repeat(17), 7, null]) {
    assert.equal((await set({ name: bad })).status, 422, String(bad))
  }
  assert.equal((await call(ip, 'PUT', '/v1/name', { body: { name: 'x' } })).status, 401)
  await play('Other', won(10, 60))
  await play(null, won(20, 60), { token })
  const board = async who => brief((await call(visit(), 'GET', '/v1/boards/solo/world', who)).body.rows)
  assert.deepEqual(await board(), ['1 Zoë 20', '2 Other 10'])
  await set({ listed: false })
  assert.deepEqual(await board(), ['1 Other 10'])
  await set({ listed: true, name: 'New' })
  assert.deepEqual(await board(), ['1 New 20', '2 Other 10'])
})

test('tells a visitor their own rough place only', async () => {
  const { status, body } = await call(visit(), 'GET', '/v1/place')
  assert.equal(status, 200)
  assert.deepEqual(Object.keys(body).sort(), ['city', 'country', 'region'])
})

test('login code restores the same nickname and logout revokes only one session', async () => {
  const ip = visit()
  const post = (action, body, token) => call(ip, 'POST', '/v1/account/' + action, { body, token })
  const created = await post('signup', { name: 'Prairie Hawk' })
  assert.equal(created.status, 201)
  const { code, token } = created.body
  assert.equal((await post('login', { code: 'invalid' })).status, 401)
  const rename = (token, name) => call(ip, 'PUT', '/v1/name', { token, body: { name } })
  assert.equal((await rename(token, 'Blue Hawk')).status, 200)
  const second = await post('login', { code: code.toLowerCase().match(/.{4}/g).join('-') })
  assert.equal(second.body.name, 'Blue Hawk')
  assert.ok(second.body.token !== token)
  assert.equal((await post('logout', {}, token)).status, 200)
  assert.equal((await rename(token, 'Red Hawk')).status, 401)
  assert.equal((await rename(second.body.token, 'Gold Hawk')).status, 200)
})
