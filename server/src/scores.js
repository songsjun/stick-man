// The leaderboards of each map: against the AI and between two players.
import rules from '../../battle.js'

// The ranking rule, all of it: more kills first, then the shorter battle, then
// whoever did it first. ahead is true for a score s that beats the bound one.
// A change here also needs the statement under "换排名规则" in server/README.md.
const ranking = {
  order: 's.kills DESC, s.frames, s.ended_at',
  reverse: 's.kills, s.frames DESC, s.ended_at DESC',
  ahead: '(s.kills > ? OR s.kills = ? AND (s.frames < ? OR s.frames = ? AND s.ended_at < ?))',
  bind: r => [r.kills, r.kills, r.frames, r.frames, r.ended_at],
  beats: (a, b) => a.kills - b.kills || b.frames - a.frames || b.ended_at - a.ended_at,
  // The least that would have passed the next player: more kills or less time.
  goal: (mine, next) => mine.kills === next.kills
    ? { name: next.name, frames: mine.frames - next.frames }
    : { name: next.name, kills: next.kills - mine.kills + (mine.frames < next.frames ? 0 : 1) }
}
// A city needs this many players for a board of its own.
const LOCAL = 3
const PREPARATION = 1800, LONGEST = 12_600
// Seconds between recruits of the AI: aiPaces in battle.js. Not taken from the
// report, where anyone could write another number.
export const paces = { Relaxed: 7, Steady: 5, Quick: 3, Blitz: 2 }
// Nobody draws more than one soldier a second for long.
const believable = (recruits, frames, map) => recruits <= 5 + map.prep + (frames - PREPARATION) / 60

// Frames that pass at once where the battle begins as soon as the ink is used up.
const early = map => map.ink ? PREPARATION : 0

// Kills of a match that may go on a board, otherwise null: only a win that
// destroyed the castle counts. The battle runs in the browser, so a forged report
// is possible. This refuses numbers that do not fit together, without replaying.
export function countKills(r, map = rules.maps[0]) {
  const own = r.seat, foe = 1 - own
  if (r.ended !== 'finished' || r.mode !== 'solo' || r.winner !== own || r.hp[foe] !== 0) return null
  if (r.frames <= PREPARATION || r.frames > LONGEST || r.seconds < (r.frames - early(map)) / 60 * 0.95 - 3) return null
  const alive = new Map(), seen = [0, 0]
  let last = PREPARATION - 60 * map.prep, lost = 0
  for (const [frame, what, side, , number] of r.timeline) {
    if (frame < last || frame > r.frames) return null
    last = frame
    if (what === 'recruit') {
      if (side !== 0 && side !== 1 || alive.has(number)) return null
      alive.set(number, side)
      seen[side]++
    } else if (what === 'lost') {
      if (alive.get(number) !== side) return null
      alive.delete(number)
      if (side === foe) lost++
    }
  }
  if (r.drawings.filter(d => d.used >= 0).length < r.recruits[own] || !r.recruits.every(n => believable(n, r.frames, map))) return null
  // A soldier that falls in the very step it arrives is in the count of recruits but
  // not in the timeline.
  if (seen.some((n, side) => n > r.recruits[side] || n + 8 < r.recruits[side])) return null
  // The AI starts with as many soldiers as the player, then recruits on a clock, or as
  // fast as the ink allows.
  const pace = map.ink ? Math.min(paces[r.pace], map.ink.every) : paces[r.pace]
  if (!(r.recruits[foe] <= 5 + r.frames / 60 / pace)) return null
  return lost + r.recruits[foe] - seen[foe]
}

// The same for a duel. The room ran the battle, so its word counts and not the
// report's. played is what it remembers, or null for a match it does not know.
export function duelKills(r, played) {
  const same = (a, b) => a[0] === b[0] && a[1] === b[1]
  if (r.ended !== 'finished' || !played || played.winner !== r.seat || played.hp[1 - r.seat] !== 0) return null
  if (r.winner !== played.winner || r.frames !== played.frames || !same(r.hp, played.hp) || !same(r.recruits, played.recruits)) return null
  return played.kills[r.seat]
}

// Scores compete within one realm: 'live' or the host of a test site for the first
// map, and with the id of the map behind it for every other, as in 'live/two-roads'.
export function realmOf(site, env, map = rules.maps[0]) {
  const realm = env.LIVE_SITES.split(',').map(s => s.trim()).includes(site) ? 'live' : site
  return realm && map !== rules.maps[0] ? realm + '/' + map.id : realm
}

export async function saveScore(db, id, r, v, player, kills, endedAt, env, map) {
  const realm = realmOf(v.site, env, map)
  if (!realm) return
  await db.prepare(
    `INSERT INTO scores (report_id, player_id, realm, board, kills, frames, difficulty, pace, country, region, city, ended_at, counted)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (report_id) DO NOTHING`
  ).bind(id, player, realm, r.mode, kills, r.frames - PREPARATION, r.difficulty, r.pace, v.country, v.region, v.city,
    endedAt, Number(r.mode === 'solo')).run()
  if (r.mode === 'solo') await markBest(db, player, realm, 'solo')
}

// What the two reports of a duel say about each other. match_id is read first and
// bound, because SQLite would work out every match there is for a subquery.
async function agreementOf(db, id) {
  const { match_id: match } = await db.prepare('SELECT match_id FROM reports WHERE id = ?').bind(id).first()
  return db.prepare('SELECT match_id, agreement FROM matches WHERE match_id = ?').bind(match).first()
}

// Called for every report of a duel: the loser's may arrive last. Both must tell
// the same story, and one browser playing itself does not count.
export async function settleDuel(db, id) {
  const { match_id: match, agreement } = await agreementOf(db, id)
  if (agreement !== 'agreed') return
  const { results } = await db.prepare(
    `UPDATE scores SET counted = 1 WHERE counted = 0 AND report_id IN (SELECT id FROM reports WHERE match_id = ?1) AND (
       SELECT COUNT(DISTINCT player_id) = 2 FROM reports WHERE match_id = ?1)
     RETURNING player_id, realm`
  ).bind(match).all()
  for (const row of results) await markBest(db, row.player_id, row.realm, 'duel')
}

// One best match for everywhere and one for each city, so that a better match on a
// trip does not take the player off the board at home.
function markBest(db, player, realm, board) {
  const top = city => `(SELECT s.report_id FROM scores s
    WHERE s.player_id = ?1 AND s.realm = ?2 AND s.board = ?3 AND s.counted = 1${city}
    ORDER BY ${ranking.order} LIMIT 1)`
  const mark = (flag, best) => db.prepare(
    `UPDATE scores SET ${flag} = (report_id = ${best})
     WHERE player_id = ?1 AND realm = ?2 AND board = ?3 AND ${flag} <> (report_id = ${best})`
  ).bind(player, realm, board)
  return db.batch([
    mark('best', top('')),
    mark('best_local', top(' AND s.country IS scores.country AND s.region IS scores.region AND s.city IS scores.city'))
  ])
}

// The best score of every other player who wants to be seen, in one place.
function others(where, player) {
  const city = where.city ? ' AND s.country IS ? AND s.region IS ? AND s.city = ?' : ''
  return {
    from: `FROM scores s LEFT JOIN names n ON n.player_id = s.player_id
      WHERE s.realm = ? AND s.board = ? AND s.${where.city ? 'best_local' : 'best'} = 1${city} AND s.player_id <> ? AND COALESCE(n.listed, 1) = 1`,
    bind: [where.realm, where.board, ...(where.city ? [where.country, where.region, where.city] : []), player ?? 0]
  }
}
const columns = 'n.name, s.kills, s.frames, s.difficulty, s.pace, s.ended_at'
const shown = (row, rank, me) => ({
  rank, name: row.name ?? null, kills: row.kills, frames: row.frames, difficulty: row.difficulty, pace: row.pace, ...(me && { me })
})
const countAhead = (db, group, r) =>
  db.prepare(`SELECT COUNT(*) AS n ${group.from} AND ${ranking.ahead}`).bind(...group.bind, ...ranking.bind(r))

// Where one match stands among the best matches of all other players.
export async function standing(db, player, id) {
  const run = await db.prepare(
    `SELECT s.*, n.name, COALESCE(n.listed, 1) AS listed FROM scores s LEFT JOIN names n ON n.player_id = s.player_id
     WHERE s.report_id = ? AND s.player_id = ?`).bind(id, player).first()
  if (!run) return { counted: false, reason: 'unranked' }
  if (!run.counted) {
    const { agreement } = await agreementOf(db, id)
    return { counted: false, reason: agreement === 'single' ? 'waiting' : 'unranked' }
  }
  const world = others({ realm: run.realm, board: run.board }, player)
  const city = run.city && others(run, player)
  const total = group => db.prepare('SELECT COUNT(*) AS n ' + group.from).bind(...group.bind)
  const mine = db.prepare(
    `SELECT s.kills, s.frames, s.ended_at FROM scores s
     WHERE s.player_id = ? AND s.realm = ? AND s.board = ? AND s.counted = 1 AND s.report_id <> ?
     ORDER BY ${ranking.order} LIMIT 1`).bind(player, run.realm, run.board, id)
  const [own, everyone, locals] = (await db.batch([mine, total(world), ...(city ? [total(city)] : [])])).map(r => r.results[0])
  const local = !!locals && locals.n + 1 >= LOCAL
  const group = local ? city : world, rivals = local ? locals.n : everyone.n
  const near = (ahead, order) => db.prepare(
    `SELECT ${columns} ${group.from} AND ${ahead ? '' : 'NOT '}${ranking.ahead} ORDER BY ${order} LIMIT 2`)
    .bind(...group.bind, ...ranking.bind(run))
  const [above, before, after, bestAbove] = (await db.batch([
    countAhead(db, group, run), near(true, ranking.reverse), near(false, ranking.order), countAhead(db, group, own ?? run)
  ])).map(r => r.results)
  const rank = above[0].n + 1
  // This match beat everything the player had done before.
  const better = !own || ranking.beats(run, own) > 0
  return {
    counted: true, board: run.board, scope: local ? 'city' : 'world', city: local ? run.city : null,
    rank, total: rivals + 1, listed: !!run.listed,
    // Nobody to beat means no record yet.
    record: rank === 1 && better && rivals ? 'board' : own && better ? 'own' : null,
    best: better ? null : { kills: own.kills, frames: own.frames, rank: bestAbove[0].n + 1 },
    goal: before.length ? ranking.goal(run, before[0]) : null,
    near: [
      ...before.reverse().map((row, i, list) => shown(row, rank - list.length + i)),
      shown(run, rank, true),
      ...after.map((row, i) => shown(row, rank + 1 + i))
    ]
  }
}

// The first places of a board, with the asking player's own best among them.
export async function topScores(db, player, where, size = 20) {
  const group = others(where, null)
  const place = where.city ? ' AND s.best_local = 1 AND s.country IS ? AND s.region IS ? AND s.city = ?' : ' AND s.best = 1'
  const [rows, total, own] = (await db.batch([
    db.prepare(`SELECT s.player_id, ${columns} ${group.from} ORDER BY ${ranking.order} LIMIT ${size}`).bind(...group.bind),
    db.prepare('SELECT COUNT(*) AS n ' + group.from).bind(...group.bind),
    db.prepare(
      `SELECT ${columns}, COALESCE(n.listed, 1) AS listed FROM scores s LEFT JOIN names n ON n.player_id = s.player_id
       WHERE s.player_id = ? AND s.realm = ? AND s.board = ?${place}`)
      .bind(player ?? 0, where.realm, where.board, ...(where.city ? [where.country, where.region, where.city] : []))
  ])).map(r => r.results)
  // The page says how many are missing.
  if (where.city && total[0].n < LOCAL) return { total: total[0].n, needed: LOCAL, rows: [], own: null }
  const above = own[0]?.listed && !rows.some(r => r.player_id === player) && await countAhead(db, group, own[0]).first()
  return {
    total: total[0].n,
    rows: rows.map((row, i) => shown(row, i + 1, row.player_id === player)),
    // Only when the player's own place is further down.
    own: above ? shown(own[0], above.n + 1, true) : null
  }
}
