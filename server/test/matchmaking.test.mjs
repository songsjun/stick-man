// Run against an isolated local Worker so only test players enter this queue.
import test from 'node:test'
import assert from 'node:assert/strict'
import { call, visit, visitor } from './rooms.mjs'

const ip = visit()
async function search(key, cancel = false) {
  const res = await call(ip, 'POST', '/v1/matchmaking', { body: { key, cancel } })
  assert.equal(res.status, 200)
  return res.body
}

test('cancel, retry and four simultaneous searches do not duplicate seats', async () => {
  const cancelled = crypto.randomUUID()
  assert.deepEqual(await search(cancelled), { waiting: true })
  assert.deepEqual(await search(cancelled), { waiting: true })
  assert.deepEqual(await search(cancelled, true), { cancelled: true })
  assert.deepEqual(await search(cancelled), { cancelled: true })
  const keys = Array.from({ length: 4 }, () => crypto.randomUUID())
  await Promise.all(keys.map(key => search(key)))
  const results = await Promise.all(keys.map(key => search(key)))
  const codes = new Set(results.map(r => r.code))
  assert.equal(codes.size, 2)
  for (const code of codes) {
    assert.match(code, /^[A-Z0-9]{6}$/)
    const pair = keys.filter((key, i) => results[i].code === code)
    assert.equal(pair.length, 2)
    const [a, b] = pair.map(key => visitor(code, key))
    await a.ask()
    assert.equal(a.at.round, 0)
    assert.equal(a.at.quick, true)
    const stranger = await visitor(code).ask()
    assert.ok(stranger.closed)
    await b.ask()
    await a.ask()
    assert.equal(a.at.round, 1)
    assert.equal(b.at.round, 1)
    assert.notEqual(a.at.side, b.at.side)
    assert.ok(a.at.game.frame < 1800)
    await a.ask({ type: 'leave' })
  }
})
