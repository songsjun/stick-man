// Rooms for two players, against a local Worker that runs battles 20 times faster:
//   npx wrangler@4 dev --test-scheduled --var ROOM_SPEED:20
import test from 'node:test'
import assert from 'node:assert/strict'
import rules from '../../battle.js'
import { call, enter, open, until, visit, visitor } from './rooms.mjs'

const friends = async map => {
  const a = await open(undefined, map), b = await enter(a.code, undefined, undefined, map)
  await until(() => a.at?.ready.length === 2 && b.at, 'both in the room')
  return [a, b]
}
const fight = async map => {
  const [a, b] = await friends(map)
  a.send({ type: 'ready', round: 0 }); b.send({ type: 'ready', round: 0 })
  await until(() => a.at.round === 1 && b.at.round === 1, 'the first round')
  return [a, b]
}

test('two players play until a castle falls, then again', async () => {
  const [a, b] = await fight()
  assert.deepEqual([a.at.side, b.at.side], [0, 1])
  // A room that was opened without a map has the first one.
  assert.deepEqual([a.at.map, b.at.map], [rules.maps[0].id, rules.maps[0].id])
  for (const [i, kind] of [2, 5, 2, 5, 2].entries()) a.recruit(kind, i + 1)
  b.recruit(0, 1)
  await until(() => a.at.game.winner !== undefined && b.at.game.winner !== undefined, 'the end')
  assert.deepEqual(a.at.game, b.at.game)
  const { game } = a.at
  assert.deepEqual([game.winner, game.hp[1], game.count], [0, 0, [5, 1]])
  // The combination of the troops formed by itself, and nothing the page asks changes that.
  assert.ok(a.seen.some(m => m.game?.formation[0] === 6), 'Maniple')
  a.send({ type: 'ready', round: 1 })
  await until(() => b.at.ready[0], 'a rematch is offered')
  assert.equal(b.at.round, 1)
  b.send({ type: 'ready', round: 1 })
  await until(() => a.at.round === 2 && b.at.round === 2, 'the second round')
  assert.deepEqual([a.at.game.count, a.at.taken], [[0, 0], 0])
  a.leave(); await until(() => b.closed, 'closed')
})

test('a soldier counts once, however often it is sent', async () => {
  const [a, b] = await fight()
  for (let i = 0; i < 3; i++) a.recruit(1, 1)
  a.recruit(3, 2)
  await until(() => a.at.taken === 2, 'both taken')
  assert.deepEqual(a.at.game.units.map(u => [u.id, u.kind, u.side]), [['0-1', 1, 0], ['0-2', 3, 0]])
  for (const bad of [{ kind: 7 }, { kind: '1' }, { kind: 1, number: 1.5 }, { kind: 1, round: 0 }]) a.send({ type: 'recruit', number: 9, round: 1, ...bad })
  a.send('not json'); b.recruit(4, 1)
  await until(() => b.at.taken === 1, 'the other side')
  assert.equal(b.at.game.units.length, 3)
  a.leave(); b.leave()
})

test('nobody can send an army at once', async () => {
  const [a, b] = await fight()
  for (let i = 1; i <= 12; i++) a.recruit(2, i)
  await until(() => a.seen.some(m => m.refused), 'a refusal')
  assert.ok(a.at.game.count[0] < 12)
  a.leave(); b.leave()
})

test('a lost connection comes back to the same battle', async () => {
  const [a, b] = await fight()
  b.recruit(3, 1); await until(() => a.at.game.count[1] === 1, 'recruit')
  b.drop(); await until(() => a.at.away[1], 'gone')
  assert.equal(a.closed, undefined)
  const again = await enter(a.code, b.key)
  await until(() => again.at && !a.at.away[1], 'back')
  assert.deepEqual([again.at.side, again.at.taken, again.at.round], [1, 1, 1])
  again.recruit(3, 1); again.recruit(3, 2) // the first one was already taken
  await until(() => a.at.game.count[1] === 2, 'goes on')
  // The same player in a second tab: the first one is told.
  const twin = await enter(a.code, b.key)
  await until(() => twin.at && again.ended === 4001, 'replaced')
  assert.equal(a.at.away[1], false)
  a.leave(); await until(() => twin.closed, 'closed')
})

test('strangers cannot disturb a room', async () => {
  const [a, b] = await friends()
  const c = await enter(a.code)
  await until(() => c.ended, 'refused')
  assert.match(c.closed, /two players/)
  // Neither can they create one or join with a made-up key.
  assert.equal((await call(visit(), 'POST', '/v1/rooms', { body: { key: 'me' } })).status, 400)
  const none = await enter('ZZZZZZ'); await until(() => none.ended, 'no such room'); assert.match(none.closed, /closed/)
  const page = await call(visit(), 'POST', '/v1/rooms', { body: { key: crypto.randomUUID() }, headers: { Origin: 'https://example.com' } })
  assert.equal(page.status, 403)
  assert.deepEqual([a.closed, b.closed], [undefined, undefined])
  a.leave(); b.leave()
})

test('a guest who leaves early makes place, a host closes the room', async () => {
  const [a, b] = await friends()
  a.send({ type: 'ready', round: 0 }); await until(() => b.at.ready[0], 'ready')
  b.leave(); await until(() => a.at.ready.length === 1, 'free again')
  assert.deepEqual(a.at.ready, [false])
  const c = await enter(a.code); await until(() => c.at?.side === 1, 'another guest')
  a.leave(); await until(() => c.closed, 'closed')
  assert.match(c.closed, /left/)
  const late = await enter(a.code); await until(() => late.ended, 'late'); assert.match(late.closed, /closed/)
})

test('a guest who went away gets the seat again, even as somebody new', async () => {
  const [a, b] = await friends()
  b.drop(); await until(() => a.at.away[1], 'gone')
  const c = await enter(a.code); await until(() => c.at?.side === 1 && !a.at.away[1], 'joined again')
  for (const p of [a, c]) p.send({ type: 'ready', round: 0 })
  await until(() => c.at.round === 1, 'battle')
  // Once a match has begun, the seat waits for its player.
  c.drop(); await until(() => a.at.away[1], 'gone again')
  const d = await enter(a.code); await until(() => d.closed, 'refused'); assert.match(d.closed, /two players/)
  a.leave()
})

test('it also works without a WebSocket', async () => {
  const a = await open(), b = visitor(a.code)
  await b.ask()
  assert.equal(b.at.side, 1)
  a.send({ type: 'ready', round: 0 }); await until(() => a.at.ready[0], 'ready'); await b.ask({ type: 'ready', round: 0 })
  assert.equal(b.at.round, 1)
  await b.ask({ type: 'recruit', round: 1, number: 1, kind: 2 }, { type: 'recruit', round: 1, number: 1, kind: 2 }, 'x')
  assert.deepEqual([b.at.taken, b.at.game.count], [1, [0, 1]])
  await until(() => a.at.game.count[1] === 1, 'seen by the other')
  // Without a seat, a page learns nothing about a room.
  const c = visitor(a.code); await c.ask()
  assert.match(c.closed, /two players/)
  c.closed = undefined; await c.ask(); assert.match(c.closed, /closed/)
  await b.ask(...[2, 3, 4, 5].map(number => ({ type: 'recruit', round: 1, number, kind: 2 })))
  await until(async () => (await b.ask()).at.game.winner !== undefined, 'the end')
  assert.deepEqual([b.at.game.winner, b.at.away], [1, [false, false]])
  await b.ask({ type: 'leave' }); await until(() => a.closed, 'closed'); assert.match(a.closed, /left/)
})

test('a silent page without a WebSocket counts as away', { timeout: 40_000 }, async () => {
  const a = await open(), b = visitor(a.code)
  await b.ask(); await until(() => a.at.ready.length === 2 && !a.at.away[1], 'here')
  await until(() => a.at.away[1], 'away', 25_000)
  await b.ask(); assert.deepEqual(b.at.away, [false, false])
  a.leave()
})

test('trying many codes is stopped', async () => {
  const ip = visit(), tries = []
  for (let i = 0; i < 50; i++) tries.push(await enter('ZZZZZ' + 'ABCDEFGHJK'[i % 10], undefined, ip))
  await until(() => tries.every(t => t.ended), 'all answered')
  assert.ok(tries.some(t => /Too many/.test(t.closed)))
})

test('on two roads the room keeps to itself what the clouds hide', async () => {
  const [a, b] = await fight('two-roads'), { findMap, inSight } = rules, map = findMap('two-roads')
  const at = m => ({ map, units: m.game.units, winner: m.game.winner })
  // The ink ends the preparation early, and the sixth soldier has to wait.
  for (let i = 1; i <= 5; i++) { a.recruit(2, i, 0); b.recruit(6, i, i % 2) }
  await until(() => a.at.taken === 5 && b.at.taken === 5, 'all sent')
  assert.equal(a.at.game.count[1], 0, 'nobody tells how many the other side has')
  assert.equal(a.at.game.units.length, 5)
  await until(() => a.at.game.frame >= 1620, 'the early start')
  a.recruit(2, 6, 1)
  await until(() => a.refused?.ink || a.at.taken === 6, 'an answer without ink')
  a.recruit(2, 9, 2); a.recruit(2, 9, 'x')
  await until(() => a.at.game.winner !== undefined && b.at.game.winner !== undefined, 'the end')
  assert.deepEqual([a.at.game.hp, a.at.game.count, a.at.game.winner], [b.at.game.hp, b.at.game.count, b.at.game.winner])
  let hidden = 0, met = 0
  for (const [side, p] of [a, b].entries()) for (const m of p.seen) {
    if (!m.game || m.game.winner !== undefined) continue
    const foes = m.game.units.filter(u => u.side !== side)
    met += foes.length
    // Their places are rounded to a thousandth.
    for (const u of foes) assert.ok(inSight(at(m), side, u.road, u.x) || inSight(at(m), side, u.road, u.x - 0.002) || inSight(at(m), side, u.road, u.x + 0.002), 'seen without a soldier near it')
    if (m.game.frame > 1800 && foes.length < m.game.units.length && !foes.length) hidden++
    assert.ok(Number.isInteger(m.game.ink) && !Array.isArray(m.game.ink))
    for (const road of [0, 1]) if (!foes.some(u => u.road === road)) assert.equal(m.game.formation[1 - side + 2 * road], 0)
  }
  assert.ok(hidden && met)
  a.leave()
})
