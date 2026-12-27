// JSON API between the game page and D1. See server/README.md.
import rules from '../../battle.js'
import { cleanName } from './names.js'
import { refuse } from './room.js'
import { countKills, duelKills, realmOf, saveScore, settleDuel, standing, topScores } from './scores.js'

export { Room } from './room.js'

const { findMap } = rules
const MAX_BODY = 300_000
const DAILY_REPORTS = 200
const DAILY_PRACTICE = 2000
const DAY = 24 * 60 * 60 * 1000
// Two duel reports belong together when the room and round match and the two
// ends are this close. Room codes can come round again later.
const PAIR_WINDOW = 10 * 60 * 1000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

class Refusal extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export default {
  async fetch(request, env) {
    // Any other path only gets here when the game has no such file.
    if (!new URL(request.url).pathname.startsWith('/v1/')) return new Response('Not found', { status: 404 })
    const origin = request.headers.get('Origin')
    const allowed = env.ALLOWED_ORIGINS.split(',').map(s => s.trim())
    const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' }
    if (origin && allowed.includes(origin)) headers['Access-Control-Allow-Origin'] = origin
    try {
      if (origin && !allowed.includes(origin)) throw new Refusal(403, 'Origin not allowed')
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: {
            ...headers,
            'Access-Control-Allow-Methods': 'GET, POST, PUT',
            'Access-Control-Allow-Headers': 'Authorization, Content-Type',
            'Access-Control-Max-Age': '7200'
          }
        })
      }
      if (request.method === 'POST' && new URL(request.url).pathname === '/v1/matchmaking') {
        // Polls share the school-friendly room limit, not the account limit.
        await limit(env.ROOM_POLLS, request.headers.get('CF-Connecting-IP') || 'unknown')
        const { key, cancel } = await readJson(request) ?? {}
        if (typeof key !== 'string' || !UUID.test(key)) throw new Refusal(400, 'Invalid ticket')
        const queue = env.ROOMS.getByName('matchmaking-v1')
        const result = await queue.match(key, cancel === true, Array.from({ length: 5 }, roomCode))
        return Response.json(result, { headers })
      }
      const room = new URL(request.url).pathname.match(/^\/v1\/rooms\/([A-Z0-9]{6})$/)
      if (room && request.headers.get('Upgrade') === 'websocket') return await enterRoom(request, env, room[1])
      const [status, body] = room && request.method === 'POST' ? await visitRoom(request, env, room[1]) : await route(request, env)
      return Response.json(body, { status, headers })
    } catch (error) {
      if (error instanceof Refusal) {
        return Response.json({ error: error.message }, { status: error.status, headers })
      }
      // Includes D1's own errors, such as a used-up daily quota on the free plan.
      console.error(error)
      return Response.json({ error: 'Temporarily unavailable' }, { status: 503, headers })
    }
  },

  async scheduled(event, env) {
    const days = Number(env.IP_DAYS)
    if (!(days > 0)) return
    await env.DB.prepare('UPDATE reports SET ip = NULL WHERE ip IS NOT NULL AND received_at < ?')
      .bind(event.scheduledTime - days * DAY).run()
  }
}

async function route(request, env) {
  const path = new URL(request.url).pathname
  const call = request.method + ' ' + path
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
  await limit(env.REQUESTS, ip)

  const action = path.match(/^\/v1\/account\/(signup|login|logout)$/)
  if (action && request.method === 'POST') return account(request, env, action[1], ip)
  if (call === 'GET /v1/health') {
    // Fails until the migrations have been applied.
    await env.DB.prepare('SELECT site FROM reports LIMIT 1').all()
    return [200, { ok: true }]
  }
  if (call === 'POST /v1/players') {
    await limit(env.SIGNUPS, ip)
    return createPlayer(env.DB)
  }
  if (call === 'POST /v1/practice') {
    const player = await authenticate(request, env.DB)
    const drawings = parsePractice(await readJson(request))
    return savePractice(env.DB, player, drawings, visitor(request).site)
  }
  if (call === 'POST /v1/rooms') {
    await limit(env.ROOM_VISITS, ip)
    return createRoom(env, await readJson(request))
  }
  const report = path.match(/^\/v1\/reports\/([^/]+)$/)
  if (report && request.method === 'PUT') {
    if (!UUID.test(report[1])) throw new Refusal(400, 'Invalid report id')
    const player = await authenticate(request, env.DB)
    const data = parseReport(await readJson(request))
    return saveReport(env, player, report[1], data, visitor(request))
  }
  if (call === 'GET /v1/place') {
    const { country, region, city } = visitor(request)
    return [200, { country, region, city }]
  }
  if (call === 'PUT /v1/name') {
    const player = await authenticate(request, env.DB)
    return saveName(env.DB, player, await readJson(request))
  }
  const score = path.match(/^\/v1\/scores\/([^/]+)$/)
  if (score && request.method === 'GET') {
    if (!UUID.test(score[1])) throw new Refusal(400, 'Invalid report id')
    return [200, await standing(env.DB, await authenticate(request, env.DB), score[1])]
  }
  const board = path.match(/^\/v1\/boards\/(solo|duel)\/(city|world)$/)
  if (board && request.method === 'GET') {
    // Anyone may look. A known player also finds their own place.
    const player = request.headers.has('Authorization') ? await authenticate(request, env.DB) : null
    const map = findMap(new URL(request.url).searchParams.get('map'))
    if (!map) throw new Refusal(400, 'Unknown map')
    const { site, country, region, city } = visitor(request)
    // Browsers leave Origin out when a page reads from its own host.
    const where = { realm: realmOf(site ?? new URL(request.url).host, env, map), board: board[1] }
    if (board[2] === 'world') return [200, { city: null, ...await topScores(env.DB, player, where) }]
    if (!city) return [200, { city: null, total: 0, rows: [], own: null }]
    return [200, { city, ...await topScores(env.DB, player, { ...where, country, region, city }) }]
  }
  throw new Refusal(404, 'Not found')
}

// ---- Rooms for two players, see room.js ----
// Without letters and digits that look alike.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function roomCode() {
  return [...crypto.getRandomValues(new Uint8Array(6))].map(n => ALPHABET[n % 32]).join('')
}

async function createRoom(env, data) {
  if (!UUID.test(data?.key)) throw new Refusal(400, 'Invalid key')
  const map = findMap(data.map)
  if (!map) throw new Refusal(400, 'Unknown map')
  for (let i = 0; i < 5; i++) {
    const code = roomCode()
    if (await env.ROOMS.getByName(code).open(code, data.key, null, map.id)) return [201, { code }]
  }
  throw new Refusal(503, 'No free room code')
}

// What the room of a duel remembers. proof is the key of the reporting player's
// seat there. It is checked and never stored.
async function playedIn(env, player, { mode, ended, endedAgo, room, seat, proof }) {
  if (mode !== 'duel' || ended !== 'finished' || !UUID.test(proof)) return null
  const [code, round] = room.split(':')
  try {
    return await env.ROOMS.getByName(code).result(Number(round), seat, proof, player)
  } catch (error) {
    console.error(error)
    // The page sends the report again later, but a broken room does not hold it up for long.
    if (endedAgo < 60 * 60 * 1000) throw new Refusal(503, 'Room unavailable')
    return null
  }
}

async function enterRoom(request, env, code) {
  if (!UUID.test(new URL(request.url).searchParams.get('key'))) throw new Refusal(400, 'Invalid key')
  // Also keeps anyone from trying codes until one fits.
  const { success } = await env.ROOM_VISITS.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' })
  return success ? env.ROOMS.getByName(code).fetch(request) : refuse('Too many tries. Wait a minute and try again.', true)
}

// The same without a WebSocket, several times a second.
async function visitRoom(request, env, code) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
  await limit(env.ROOM_POLLS, ip)
  const { key, joins, messages, maps } = await readJson(request) ?? {}
  if (!UUID.test(key) || !Array.isArray(messages) || messages.length > 20) throw new Refusal(400, 'Invalid visit')
  if (joins) {
    const { success } = await env.ROOM_VISITS.limit({ key: ip })
    if (!success) return [200, [{ busy: 'Too many tries. Wait a minute and try again.' }]]
  }
  return [200, await env.ROOMS.getByName(code).visit(key, !!joins, messages, Array.isArray(maps) ? maps : [])]
}

async function limit(limiter, key) {
  const { success } = await limiter.limit({ key })
  if (!success) throw new Refusal(429, 'Too many requests')
}

async function readJson(request) {
  if (Number(request.headers.get('Content-Length')) > MAX_BODY) throw new Refusal(413, 'Body too large')
  const text = await request.text()
  if (text.length > MAX_BODY) throw new Refusal(413, 'Body too large')
  try {
    return JSON.parse(text)
  } catch {
    throw new Refusal(400, 'Invalid JSON')
  }
}

async function hash(token) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}

async function createPlayer(db) {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
  await db.prepare('INSERT INTO players (token_hash, created_at) VALUES (?, ?)')
    .bind(await hash(token), Date.now()).run()
  return [201, { token }]
}

// Guest tokens are separate from short-lived account sessions. The reusable
// login code is shown once on signup and is never saved in the browser.
async function account(request, env, action, ip) {
  const db = env.DB
  if (action === 'logout') {
    const token = request.headers.get('Authorization')?.match(/^Bearer (s\.[\w-]{43})$/)?.[1]
    if (token) await db.prepare('DELETE FROM login_sessions WHERE session_hash = ?').bind(await hash(token)).run()
    return [200, { ok: true }]
  }
  await limit(env.SIGNUPS, ip)
  const data = await readJson(request)
  const signup = action === 'signup'
  const nickname = signup && typeof data?.name === 'string' && cleanName(data.name)
  if (signup && !nickname) throw new Refusal(422, 'Choose another nickname.')
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const code = signup
    ? Array.from(crypto.getRandomValues(new Uint8Array(24)), b => alphabet[b % 32]).join('')
    : String(data?.code || '').toUpperCase().replace(/[\s-]/g, '')
  if (!/^[A-HJ-NP-Z2-9]{24}$/.test(code)) throw new Refusal(401, 'Check your login code.')
  const identity = await hash('ink-account:' + code)
  const now = Date.now()
  // This Worker is also deployed to databases provisioned before accounts.
  await db.prepare(`CREATE TABLE IF NOT EXISTS login_sessions (
    session_hash TEXT PRIMARY KEY, player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL
  ) STRICT`).run()
  const token = 's.' + btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
  const expires = now + 8 * 60 * 60 * 1000
  const statements = [db.prepare('DELETE FROM login_sessions WHERE expires <= ?').bind(now)]
  if (signup) statements.push(
    db.prepare('INSERT INTO players (token_hash, created_at) VALUES (?, ?)').bind(identity, now),
    db.prepare('INSERT INTO names (player_id, name, updated_at) SELECT id, ?, ? FROM players WHERE token_hash = ?').bind(nickname, now, identity)
  )
  statements.push(
    db.prepare('INSERT INTO login_sessions (session_hash, player_id, expires) SELECT ?, id, ? FROM players WHERE token_hash = ?')
      .bind(await hash(token), expires, identity),
    db.prepare('SELECT name FROM names JOIN players ON players.id = names.player_id WHERE token_hash = ?').bind(identity)
  )
  const result = await db.batch(statements)
  const player = result.at(-1).results[0]
  if (!player) throw new Refusal(401, 'Check your login code.')
  return [signup ? 201 : 200, { token, expires, name: player.name, ...(signup && { code }) }]
}

async function authenticate(request, db) {
  const session = request.headers.get('Authorization')?.match(/^Bearer (s\.[\w-]{43})$/)?.[1]
  if (session) {
    const row = await db.prepare('SELECT player_id FROM login_sessions WHERE session_hash = ? AND expires > ?')
      .bind(await hash(session), Date.now()).first()
    if (!row) throw new Refusal(401, 'Session expired. Log in again.')
    return row.player_id
  }
  const token = request.headers.get('Authorization')?.match(/^Bearer ([\w-]{43})$/)?.[1]
  const player = token &&
    await db.prepare('SELECT id FROM players WHERE token_hash = ?').bind(await hash(token)).first()
  if (!player) throw new Refusal(401, 'Unknown player')
  return player.id
}

const whole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max
const pair = (v, max) => Array.isArray(v) && v.length === 2 && v.every(n => whole(n, 0, max))
const label = v => v === null || typeof v === 'string' && /^[\w -]{1,20}$/.test(v)

// A battle begins at frame 1800, and a long preparation before frame 0.
const EARLIEST = -10_000

// Checks shape and size only. The game's own limits change with every tuning,
// so they are not repeated here. Unusual values are for the analysis to judge.
function parseReport(data) {
  const need = ok => { if (!ok) throw new Refusal(400, 'Invalid report') }
  need(data && typeof data === 'object')
  const { mode, seat, room, difficulty, pace, ended, winner, hp, recruits, frames, seconds, endedAgo, pen, view } = data
  const { rules, timeline, drawings } = data
  need(['solo', 'economy', 'duel'].includes(mode) && whole(seat, 0, 1))
  need(mode === 'duel' ? typeof room === 'string' && /^[A-Z0-9]{6}:\d{1,9}$/.test(room) : room === null && seat === 0)
  need(label(difficulty) && label(pace) && label(pen))
  need(ended === 'finished' ? whole(winner, 0, 2) : ended === 'abandoned' && winner === null)
  need(pair(hp, 1e6) && pair(recruits, 1e4) && whole(frames, EARLIEST, 1e6) && whole(seconds, 0, 1e6))
  need(whole(endedAgo, 0, Number.MAX_SAFE_INTEGER) && pair(view, 1e5))
  need(rules && typeof rules === 'object' && !Array.isArray(rules))
  need(Array.isArray(timeline) && timeline.length <= 5000 &&
    timeline.every(e => Array.isArray(e) && e.length <= 8 && whole(e[0], EARLIEST, 1e6) && typeof e[1] === 'string'))
  need(Array.isArray(drawings) && drawings.length <= 500 &&
    drawings.every(d => d && typeof d === 'object' && whole(d.frame, EARLIEST, 1e6) && (d.lines === null || Array.isArray(d.lines))))
  const params = JSON.stringify(rules)
  need(params.length <= 20_000)
  return { ...data, params }
}

// Finished drawings from the practice page, a few at a time.
function parsePractice(data) {
  const need = ok => { if (!ok) throw new Refusal(400, 'Invalid practice') }
  const point = p => Array.isArray(p) && p.length === 2 && p.every(n => whole(n, -1e5, 1e5))
  need(Array.isArray(data?.drawings) && whole(data.drawings.length, 1, 50))
  return data.drawings.map(d => {
    need(d && typeof d === 'object' && UUID.test(d.id) && whole(d.meant, 0, 6) && whole(d.read, -1, 6))
    need(typeof d.uncertain === 'boolean' && typeof d.guide === 'boolean' && whole(d.tries, 1, 1e4))
    need(d.ms === null || whole(d.ms, 0, 1e9))
    need(d.error === null || typeof d.error === 'string' && d.error.length <= 200)
    need(label(d.pen) && pair(d.view, 1e5) && /^[0-9a-f]{16}$/.test(d.reader))
    need(whole(d.ago, 0, Number.MAX_SAFE_INTEGER))
    need(Array.isArray(d.lines) && d.lines.length > 0 && d.lines.every(line => Array.isArray(line) && line.every(point)))
    const lines = JSON.stringify(d.lines)
    need(lines.length <= 20_000)
    return { ...d, lines }
  })
}

// Facts about the connection. Cloudflare fills these in, so the page cannot
// choose them. Any place field can be missing, and a VPN moves them all.
function visitor(request) {
  const cf = request.cf ?? {}
  const origin = request.headers.get('Origin')
  const degrees = v => v == null || Number.isNaN(Number(v)) ? null : Math.round(v * 10) / 10
  return {
    // Already checked against ALLOWED_ORIGINS. Tells test matches from real ones.
    site: origin && new URL(origin).host,
    ip: request.headers.get('CF-Connecting-IP'),
    country: cf.country ?? null,
    region: cf.region ?? null,
    city: cf.city ?? null,
    latitude: degrees(cf.latitude),
    longitude: degrees(cf.longitude),
    ...client(request.headers.get('User-Agent') || '')
  }
}

// Coarse on purpose: the full User-Agent would help single out one device.
// Order matters, since most browsers also claim to be Chrome or Safari.
function client(agent) {
  const browser = [
    ['Edge', /Edg(?:e|A|iOS)?\/(\d+)/], ['Opera', /OPR\/(\d+)/], ['Samsung', /SamsungBrowser\/(\d+)/],
    ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/], ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/(\d+).*Safari/]
  ].map(([name, pattern]) => [name, agent.match(pattern)?.[1]]).find(([, version]) => version)
  const os = [
    ['iOS', /iPhone|iPad|iPod/], ['Android', /Android/], ['ChromeOS', /CrOS/],
    ['Windows', /Windows/], ['macOS', /Mac OS X/], ['Linux', /Linux/]
  ].find(([, pattern]) => pattern.test(agent))
  const device = /iPad|Tablet|Android(?!.*Mobile)/.test(agent) ? 'tablet' : /Mobile|iPhone/.test(agent) ? 'phone' : 'desktop'
  return { browser: browser ? browser.join(' ') : null, os: os ? os[0] : null, device: agent ? device : null }
}

async function saveName(db, player, data) {
  const { name, listed } = data ?? {}
  const clean = name === undefined ? null : cleanName(name)
  if (name !== undefined && clean === null) throw new Refusal(422, 'Name not allowed')
  if (listed !== undefined && typeof listed !== 'boolean') throw new Refusal(400, 'Invalid name')
  await db.prepare(
    `INSERT INTO names (player_id, name, listed, updated_at) VALUES (?1, ?2, COALESCE(?3, 1), ?4)
     ON CONFLICT (player_id) DO UPDATE SET name = COALESCE(?2, name), listed = COALESCE(?3, listed), updated_at = ?4`
  ).bind(player, clean, listed === undefined ? null : Number(listed), Date.now()).run()
  return [200, { name: clean }]
}

async function saveReport(env, player, id, r, v) {
  const played = await playedIn(env, player, r)
  const db = env.DB
  const now = Date.now()
  const ruleset = await hash(r.params)
  const endedAt = now - Math.min(r.endedAgo, 30 * DAY)
  const row = {
    id, room: r.room, seat: r.seat, player_id: player, mode: r.mode, ruleset,
    difficulty: r.difficulty, pace: r.pace, ended: r.ended, winner: r.winner,
    hp0: r.hp[0], hp1: r.hp[1], recruits0: r.recruits[0], recruits1: r.recruits[1],
    frames: r.frames, seconds: r.seconds, timeline: JSON.stringify(r.timeline), drawings: JSON.stringify(r.drawings),
    pen: r.pen, view_w: r.view[0], view_h: r.view[1], ended_at: endedAt, received_at: now, ...v
  }
  const names = Object.keys(row), n = names.length
  const quota = `(SELECT COUNT(*) FROM reports WHERE player_id = ? AND received_at > ?) < ${DAILY_REPORTS}`
  // Join the other player's match if it is waiting for this seat. One statement,
  // so two reports arriving together cannot both start a match.
  const matchId = `COALESCE((
    SELECT o.match_id FROM reports o
    WHERE o.room = ?${n + 1} AND o.seat <> ?${n + 2} AND ABS(o.ended_at - ?${n + 3}) <= ${PAIR_WINDOW}
      AND NOT EXISTS (SELECT 1 FROM reports t WHERE t.match_id = o.match_id AND t.seat = ?${n + 2})
    ORDER BY ABS(o.ended_at - ?${n + 3}) LIMIT 1), ?1)`
  // An abandoned report may be replaced once, when its player came back.
  const fixed = ['id', 'room', 'seat', 'player_id', 'mode']
  const update = names.filter(name => !fixed.includes(name)).map(name => `${name} = excluded.${name}`)
  const [, saved] = await db.batch([
    db.prepare(`INSERT INTO rulesets (hash, params, first_seen) SELECT ?, ?, ? WHERE ${quota} ON CONFLICT DO NOTHING`)
      .bind(ruleset, r.params, now, player, now - DAY),
    db.prepare(
      `INSERT INTO reports (match_id, ${names.join(', ')})
       SELECT ${matchId}, ${names.map((_, i) => '?' + (i + 1)).join(', ')}
       WHERE (SELECT COUNT(*) FROM reports WHERE player_id = ?${n + 4} AND received_at > ?${n + 5}) < ${DAILY_REPORTS}
       ON CONFLICT (id) DO UPDATE SET ${update.join(', ')}
       WHERE reports.player_id = excluded.player_id AND reports.ended = 'abandoned'`
    ).bind(...Object.values(row), r.room, r.seat, endedAt, player, now - DAY)
  ])
  if (saved.meta.changes) {
    // A match is worth keeping even when the boards are out of order.
    try {
      // A report without a map comes from a page from before there were maps.
      const map = findMap(r.mode === 'duel' ? played?.map : r.rules.map?.id)
      const kills = r.mode === 'duel' ? duelKills(r, played) : countKills(r, map)
      if (kills !== null && map) await saveScore(db, id, r, v, player, kills, endedAt, env, map)
      if (r.mode === 'duel' && r.ended === 'finished') await settleDuel(db, id)
    } catch (error) {
      console.error(error)
    }
    return [201, { saved: true }]
  }
  // Nothing written: a repeat, someone else's id, or over the daily limit.
  const owner = await db.prepare('SELECT player_id FROM reports WHERE id = ?').bind(id).first()
  if (!owner) throw new Refusal(429, 'Daily limit reached')
  if (owner.player_id !== player) throw new Refusal(400, 'Report id is taken')
  return [200, { saved: true }]
}

// Only the site is taken from the connection: practice needs no address or place.
async function savePractice(db, player, drawings, site) {
  const now = Date.now()
  const results = await db.batch(drawings.map(d => {
    const row = {
      id: d.id, player_id: player, meant: d.meant, read: d.read, uncertain: Number(d.uncertain), error: d.error,
      tries: d.tries, ms: d.ms, lines: d.lines, guide: Number(d.guide), pen: d.pen,
      view_w: d.view[0], view_h: d.view[1], reader: d.reader, site,
      drawn_at: now - Math.min(d.ago, 30 * DAY), received_at: now
    }
    const names = Object.keys(row)
    // A drawing that arrives twice is stored once.
    return db.prepare(
      `INSERT INTO practice (${names.join(', ')}) SELECT ${names.map(() => '?').join(', ')}
       WHERE (SELECT COUNT(*) FROM practice WHERE player_id = ? AND received_at > ?) < ${DAILY_PRACTICE}
       ON CONFLICT (id) DO NOTHING`
    ).bind(...Object.values(row), player, now - DAY)
  }))
  return [200, { saved: results.reduce((n, r) => n + r.meta.changes, 0) }]
}
