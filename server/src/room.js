// A room for two players. Each room is one Durable Object, named by its code. It
// runs the battle with the same battle.js as the page, and both pages only draw what
// it sends. A player is the secret key that their page made up. See server/README.md.
import { DurableObject } from 'cloudflare:workers'
import rules from '../../battle.js'

const { Battle, maps, findMap, inSight } = rules
const SECOND = 1000, MINUTE = 60 * SECOND
// How long a player may be gone once a match has begun. In a room that still waits
// for its first match, only the guest's seat is given up then.
const AWAY = MINUTE
// Pages send a ping every few seconds in battle. After this long without one, the
// player counts as gone although nobody closed the connection.
const SILENT = 12 * SECOND
// A room where nothing happens.
const IDLE = 30 * MINUTE
// Results outlive their room, because a report can arrive later. See result().
const KEEP = 24 * 60 * MINUTE
const TICK = 50, SEND = 150, SAVE = 5 * SECOND
// Pages know these codes, too. After any other end of a connection they try again.
const CLOSED = 4000, REPLACED = 4001

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    // seats: { key, ready, taken, away, asked }. taken is the number of the last
    // soldier from that seat, away the time since when its player is gone, asked the
    // last visit of a page that cannot open a WebSocket.
    const saved = ctx.storage.kv.get('room')
    this.room = saved?.room ?? null
    // Storage keeps a plain copy, in which arrows still point at the same soldiers.
    // The map comes from this version of the code: a copy may lack a newer setting.
    this.battle = saved?.battle ? Object.assign(newBattle(saved.room.map), saved.battle, { map: findMap(saved.room.map) }) : null
    // Only for tests, which cannot wait for a whole battle.
    this.speed = Number(env.ROOM_SPEED) || 1
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    // The object can restart in the middle of a battle. It goes on where it was saved.
    if (this.battle && this.battle.winner === undefined) this.run()
  }

  // ---- Called by the Worker ----

  // Only the dedicated matchmaking object receives these calls. Serialize
  // reservations across the room-opening RPC so two arrivals cannot take
  // the same waiting seat. A retry gets the same assignment.
  match(key, cancel, codes) {
    return this.ctx.blockConcurrencyWhile(async () => {
      const sql = this.ctx.storage.sql
      const now = Date.now()
      sql.exec('CREATE TABLE IF NOT EXISTS tickets (ticket TEXT PRIMARY KEY, code TEXT, expires INTEGER NOT NULL)')
      sql.exec('DELETE FROM tickets WHERE expires <= ?', now)
      if (!this.alarmAt) {
        this.ctx.storage.kv.put('queue', true)
        this.alarmAt = now + MINUTE
        this.ctx.storage.setAlarm(this.alarmAt)
      }
      const save = (ticket, code, ttl) => sql.exec('INSERT OR REPLACE INTO tickets VALUES (?, ?, ?)', ticket, code, Date.now() + ttl)
      // An empty code prevents a late poll from reviving a cancelled search.
      if (cancel) {
        save(key, '', 20 * SECOND)
        return { cancelled: true }
      }
      const own = sql.exec('SELECT code FROM tickets WHERE ticket = ?', key).toArray()[0]
      if (own?.code === '') return { cancelled: true }
      if (own?.code) return { code: own.code }
      const other = sql.exec('SELECT ticket FROM tickets WHERE code IS NULL AND ticket != ? LIMIT 1', key).toArray()[0]
      if (!other) {
        save(key, null, 7 * SECOND)
        return { waiting: true }
      }
      for (const code of codes) {
        const room = this.env.ROOMS.getByName(code)
        if (!await room.open(code, other.ticket, key)) continue
        save(other.ticket, code, MINUTE)
        save(key, code, MINUTE)
        return { code }
      }
      return { waiting: true }
    })
  }

  // False when the code is taken. Whoever opens the room picks the map for good.
  // Without one, as for players who search online, it is the first map.
  open(code, key, opponent = null, map) {
    if (this.room) return false
    this.room = { code, map, round: 0, seats: [seat(key)], results: [], touched: Date.now(), closed: 0 }
    if (opponent) {
      this.room.quick = true
      this.room.seats.push(seat(opponent))
      for (const s of this.room.seats) {
        s.away = Date.now()
        s.ready = true
      }
    }
    this.save()
    return true
  }

  async fetch(request) {
    const asked = new URL(request.url).searchParams
    const { side, refusal } = this.sit(asked.get('key'), asked.get('maps')?.split(','))
    if (refusal) return refuse(refusal)
    const { 0: page, 1: socket } = new WebSocketPair()
    // The same player again, after a lost connection or in a second tab.
    for (const old of this.sockets(side)) old.close(REPLACED, 'Replaced')
    this.ctx.acceptWebSocket(socket, [String(side)])
    socket.serializeAttachment({ side, heard: Date.now() })
    this.arrive(side)
    return new Response(null, { status: 101, webSocket: page })
  }

  // For networks that let no WebSocket through: the page calls this over and over.
  // Only a page that joins may take a seat, because the Worker counts those visits.
  visit(key, joins, messages, known) {
    const { side, refusal } = this.sit(key, known, !joins)
    if (refusal) return [{ closed: refusal }]
    const own = this.room.seats[side], answers = []
    own.asked = Date.now()
    if (joins || own.away) this.arrive(side)
    for (const m of messages) this.hear(side, m, answer => answers.push(answer))
    // The room may be gone by now, or the seat of this page.
    const state = this.room && !this.room.closed && this.room.seats[side] === own && this.view(side)
    return [...answers, ...(state ? [state] : [])]
  }

  // known are the ids of the maps that the page can show. A page from before there
  // were maps says nothing and can show the first one.
  sit(key, known, onlySeated) {
    const { room } = this
    let side = room ? room.seats.findIndex(s => s.key === key) : -1
    if (!room || room.closed) return { refusal: side < 0 ? 'This room is closed. Ask your friend for a new invite.' : room.farewell }
    if (findMap(room.map) !== maps[0] && !known?.includes(room.map)) {
      return { refusal: 'This room plays on a newer map. Reload the page and join again.' }
    }
    if (side < 0) {
      if (onlySeated || room.quick) return { refusal: 'This room is closed. Ask your friend for a new invite.' }
      // Before the first match, a guest who is gone does not keep the seat. It may be
      // the same guest, who went back and joined once more.
      if (room.seats.length === 2 && !room.round && room.seats[1].away) room.seats.length = 1
      if (room.seats.length === 2) return { refusal: 'This room already has two players.' }
      side = room.seats.push(seat(key)) - 1
    }
    return { side }
  }

  arrive(side) {
    this.room.seats[side].away = 0
    this.room.touched = Date.now()
    if (!this.start()) this.save()
    this.tell()
  }

  // What happened in one round, for the player with this key. Nobody can make up a
  // score for a match that was not played here, and only one account can have it.
  result(round, side, key, player) {
    if (this.room?.seats[side]?.key !== key) return null
    const result = this.room.results.find(r => r.round === round)
    if (!result) return null
    if (result.claims[side] === null) {
      result.claims[side] = player
      this.save()
    }
    return result.claims[side] === player ? result : null
  }

  // ---- Connections ----

  sockets(side) {
    return this.ctx.getWebSockets(side === undefined ? undefined : String(side)).filter(s => s.readyState === WebSocket.OPEN)
  }

  // The last sign of life from a page, 0 if it has no connection.
  heard(side) {
    return Math.max(this.room.seats[side].asked, ...this.sockets(side).map(s =>
      Math.max(s.deserializeAttachment().heard, this.ctx.getWebSocketAutoResponseTimestamp(s)?.getTime() ?? 0)))
  }

  // An open connection is enough, except in a battle.
  here(side) {
    return this.sockets(side).length > 0 || Date.now() - this.room.seats[side].asked < SILENT
  }

  webSocketMessage(socket, text) {
    // Someone who was sent away can still talk until they hear about it.
    if (socket.readyState !== WebSocket.OPEN) return
    const mine = socket.deserializeAttachment(), now = Date.now()
    // No hand is this fast.
    if (now - mine.heard >= SECOND) { mine.heard = now; mine.sent = 0 }
    mine.sent = (mine.sent ?? 0) + 1
    if (mine.sent > 20 || text.length > 200) return socket.close(CLOSED, 'Too much')
    socket.serializeAttachment(mine)
    let m
    try { m = JSON.parse(text) } catch { return }
    this.hear(mine.side, m, answer => socket.send(JSON.stringify(answer)))
  }

  hear(side, m, answer) {
    const { room, battle } = this
    if (!room || room.closed) return
    if (m?.type === 'leave') {
      // A guest who leaves early makes place for another one.
      if (room.quick) return this.close('Your opponent left. Search again for another match.', side)
      if (side === 1 && !room.round) return this.free()
      return this.close('Your friend left. Create another room to play again.', side)
    }
    if (m?.type === 'ready' && m.round === room.round && !(battle && battle.winner === undefined)) {
      room.seats[side].ready = true
      room.touched = Date.now()
      if (!this.start()) this.save()
      return this.tell()
    }
    if (m?.type === 'recruit' && m.round === room.round && battle?.winner === undefined) this.recruit(side, m, answer)
  }

  // A number that was already used comes from a page that did not hear the answer.
  recruit(side, { number, kind, road = 0 }, answer) {
    const { battle } = this, own = this.room.seats[side]
    if (!battle || !Number.isInteger(number) || !battle.map.troops.includes(kind)) return
    if (!Number.isInteger(road) || road < 0 || road >= battle.map.roads) return
    if (number > own.taken) {
      // The leaderboard believes the same number, see scores.js.
      if (battle.count[side] >= 5 + battle.map.prep + (battle.frame - 1800) / 60) return answer({ refused: 'That was too fast. Try again.', number })
      // The page counts the ink too, but a message can be faster than its clock.
      if (!battle.affords(side)) return answer({ refused: 'Waiting for ink…', number, ink: true })
      battle.spawn(side, { kind, road })
      battle.units.at(-1).id = side + '-' + number
      own.taken = number
      this.save()
    }
    this.tell()
  }

  webSocketClose(socket, code) {
    // Answers the browser's goodbye. Nothing to answer when the line just broke.
    try { socket.close(code === 1005 || code === 1006 ? 1000 : code) } catch {}
    this.gone(socket)
  }

  webSocketError(socket) {
    this.gone(socket)
  }

  gone(socket) {
    const { side } = socket.deserializeAttachment(), own = this.room?.seats[side]
    if (!own || this.room.closed || own.away || this.here(side)) return
    own.away = Date.now()
    this.save()
    this.tell()
  }

  // ---- The match ----

  // Begins once both players are here and ready.
  start() {
    const { room } = this
    if (room.seats.length < 2 || !room.seats.every(s => s.ready && !s.away)) return false
    room.round++
    for (const s of room.seats) { s.ready = false; s.taken = 0 }
    this.battle = newBattle(room.map)
    this.save()
    this.run()
    return true
  }

  // The timer also keeps the object in memory for as long as the battle lasts.
  run() {
    clearInterval(this.timer)
    this.due = Date.now()
    this.told = this.saved = 0
    this.timer = setInterval(() => {
      try { this.tick() } catch (error) {
        console.error(error)
        this.close('Something went wrong in this room. Create another one to play again.')
      }
    }, TICK)
  }

  tick() {
    const { battle, room } = this, now = Date.now(), before = battle.frame
    // After a pause of the object, the battle goes on instead of catching up.
    if (now - this.due > SECOND) this.due = now - TICK
    const step = SECOND / 60 / this.speed
    for (; this.due <= now && battle.winner === undefined; this.due += step) battle.step()
    if (battle.winner !== undefined) return this.finish()
    for (const [side, own] of room.seats.entries()) {
      if (now - this.heard(side) < SILENT) own.away = 0
      else own.away ||= now
      if (own.away && now - own.away >= AWAY) return this.close('Your friend is gone. Create another room to play again.')
    }
    // Nothing moves in the preparation, so the clock is all there is to send.
    if (now - this.told >= (battle.frame < 1800 ? 500 : SEND) || before < 1800 && battle.frame >= 1800) this.tell()
    if (now - this.saved >= SAVE) this.save()
  }

  finish() {
    const { battle, room } = this
    clearInterval(this.timer)
    for (const [side, own] of room.seats.entries()) if (this.here(side)) own.away = 0
    const alive = [0, 1].map(side => battle.units.filter(u => u.side === side).length)
    room.results.push({
      round: room.round, map: room.map, winner: battle.winner, hp: battle.hp, recruits: battle.count, frames: battle.frame,
      kills: [battle.count[1] - alive[1], battle.count[0] - alive[0]], claims: [null, null]
    })
    room.touched = Date.now()
    this.save()
    this.tell()
  }

  // ---- What the pages see ----

  view(side) {
    const { room: { code, map, round, seats }, battle } = this
    return {
      side, taken: seats[side].taken, code, map, round, ...(this.room.quick && { quick: true }), ready: seats.map(s => s.ready), away: seats.map(s => !!s.away),
      ...(battle && { game: picture(battle, side) })
    }
  }

  tell() {
    this.told = Date.now()
    for (const side of this.room.seats.keys()) {
      for (const socket of this.sockets(side)) socket.send(JSON.stringify(this.view(side)))
    }
  }

  // ---- Storage ----

  save() {
    const { room, battle } = this
    this.saved = Date.now()
    this.ctx.storage.kv.put('room', { room, battle: battle && { ...battle } })
    const times = room.closed ? [room.closed + KEEP]
      : room.quick && !room.round ? [room.touched + 20 * SECOND]
      // Only in case the object goes away in a battle and nobody comes back.
      : battle && battle.winner === undefined ? [Date.now() + 5 * MINUTE]
      : [room.touched + IDLE, ...room.seats.filter((s, side) => s.away && (room.round || side)).map(s => s.away + AWAY),
        // A page without a WebSocket does not say goodbye.
        ...room.seats.filter((s, side) => !s.away && s.asked && !this.sockets(side).length).map(s => s.asked + SILENT)]
    const next = Math.min(...times)
    // Each change of the alarm counts as a write. One that rings early only sets the next.
    if (!this.alarmAt || next < this.alarmAt) {
      this.alarmAt = next
      this.ctx.storage.setAlarm(next)
    }
  }

  async alarm() {
    const { room, battle } = this, now = Date.now()
    this.alarmAt = 0
    if (!room && this.ctx.storage.kv.get('queue')) {
      const sql = this.ctx.storage.sql
      sql.exec('DELETE FROM tickets WHERE expires <= ?', now)
      if (sql.exec('SELECT 1 FROM tickets LIMIT 1').toArray().length) {
        this.alarmAt = now + MINUTE
        return this.ctx.storage.setAlarm(this.alarmAt)
      }
    }
    if (!room || room.closed && now >= room.closed + KEEP) return this.forget()
    if (room.closed || battle && battle.winner === undefined) return this.save()
    if (room.quick && !room.round) {
      if (now >= room.touched + 20 * SECOND) return this.close('Opponent did not connect. Search again.')
      return this.save()
    }
    if (now >= room.touched + IDLE) return this.close('This room was closed because nothing happened for a while.')
    const silent = room.seats.filter((s, side) => !s.away && !this.here(side))
    for (const s of silent) s.away = now
    if (silent.length) this.tell()
    const lost = room.seats.findIndex((s, side) => s.away && now >= s.away + AWAY && (room.round || side))
    if (lost < 0) return this.save()
    if (room.round) return this.close('Your friend is gone. Create another room to play again.')
    this.free()
  }

  // Takes the guest's seat back before the first match.
  free() {
    for (const socket of this.sockets(1)) socket.close(CLOSED, 'Left')
    this.room.seats.length = 1
    this.room.seats[0].ready = false
    this.save()
    this.tell()
  }

  // Ends the room for everyone. The player who left needs no message.
  close(message, leaver) {
    const { room } = this
    clearInterval(this.timer)
    for (const side of room.seats.keys()) {
      for (const socket of this.sockets(side)) {
        if (side !== leaver) socket.send(JSON.stringify({ closed: message }))
        socket.close(CLOSED, 'Closed')
      }
    }
    this.battle = null
    if (!room.results.length) return this.forget()
    room.closed = Date.now()
    // For a player who only hears about it later.
    room.farewell = message
    this.save()
  }

  forget() {
    this.room = this.battle = null
    this.alarmAt = 0
    this.ctx.storage.deleteAlarm()
    return this.ctx.storage.deleteAll()
  }
}

const seat = key => ({ key, ready: false, taken: 0, away: 0, asked: 0 })

const newBattle = map => new Battle([], null, 'Duel', undefined, findMap(map))

// A browser cannot read why a connection was refused, so it is opened to say so.
// Someone who already has a seat tries again when the refusal is only for now.
export function refuse(message, forNow) {
  const { 0: page, 1: socket } = new WebSocketPair()
  socket.accept()
  socket.send(JSON.stringify(forNow ? { busy: message } : { closed: message }))
  socket.close(CLOSED, 'Refused')
  return new Response(null, { status: 101, webSocket: page })
}

// What a page needs to draw the battle, about 100 bytes for each soldier. Whatever the
// clouds hide from this side stays here, so that no changed page can show it.
const short = n => Math.round(n * 1000) / 1000
function picture(battle, side) {
  const { frame, winner, hp, map } = battle, foe = 1 - side
  let { count, formation, units, arrows } = battle
  if (map.sight && winner === undefined) {
    const fallen = count[foe] - units.filter(u => u.side === foe).length
    units = units.filter(u => u.side === side || inSight(battle, side, u.road, u.x))
    // Of the enemy, this side knows those it sees and those it has beaten.
    const known = fallen + units.filter(u => u.side === foe).length
    count = count.map((n, i) => i === side ? n : known)
    formation = formation.map((f, army) => army % 2 === side || units.some(u => u.side === foe && u.road === army >> 1) ? f : 0)
    arrows = arrows.filter(a => units.includes(a.target))
  }
  return {
    frame, winner, hp, count, formation, ink: battle.ink?.[side],
    units: units.map(u => ({
      id: u.id, kind: u.kind, side: u.side, road: u.road, lane: u.lane, home: short(u.home), x: short(u.x), hp: u.hp, walk: short(u.walk),
      direction: u.direction, moving: u.moving || undefined, strike: u.strike, aim: u.aim && { x: short(u.aim.x), lane: u.aim.lane },
      hurt: u.hurt, anvil: u.anvil || undefined, flanking: u.flanking || undefined
    })),
    arrows: arrows.map(a => ({ side: a.side, start: a.start, target: a.target.id }))
  }
}
