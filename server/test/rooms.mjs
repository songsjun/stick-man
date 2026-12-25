// A player for the tests: what the page does, without the page.
export const base = process.env.API || 'http://localhost:8787'
export const origin = 'https://stickman.kapy.bar'
// The rate limits count per address, so each test pretends to be a new visitor.
// Cloudflare overwrites this header in production. Only the local server believes it.
const net = '10.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250) + '.'
let visitors = 0
export const visit = () => net + ++visitors

export async function until(check, what, ms = 20_000) {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (await check()) return
    await new Promise(done => setTimeout(done, 20))
  }
  throw Error('Timeout: ' + what)
}
export async function call(ip, method, path, { body, headers } = {}) {
  const response = await fetch(base + path, {
    method, headers: { Origin: origin, 'CF-Connecting-IP': ip, ...headers }, body: body && JSON.stringify(body)
  })
  return { status: response.status, body: await response.json() }
}
export async function open(ip = visit(), map) {
  const key = crypto.randomUUID(), { body } = await call(ip, 'POST', '/v1/rooms', { body: { key, map } })
  return enter(body.code, key, ip, map)
}
// A player whose network lets no WebSocket through.
export function visitor(code, key = crypto.randomUUID(), ip = visit()) {
  let joins = true
  const player = {
    code, key, at: undefined, closed: undefined, refused: undefined,
    async ask(...messages) {
      const { body } = await call(ip, 'POST', '/v1/rooms/' + code, { body: { key, joins, messages } })
      joins = false
      for (const m of body) {
        if (m.closed || m.busy) player.closed = m.closed ?? m.busy
        else if (m.refused) player.refused = m.refused
        else player.at = m
      }
      return player
    }
  }
  return player
}
export async function enter(code, key = crypto.randomUUID(), ip = visit(), map) {
  const socket = new WebSocket(`${base.replace(/^http/, 'ws')}/v1/rooms/${code}?key=${key}${map ? '&maps=' + map : ''}`, { headers: { Origin: origin, 'CF-Connecting-IP': ip } })
  // at is the last state, closed the last words of the room, ended the close code.
  const player = {
    code, key, seen: [], at: undefined, closed: undefined, ended: undefined,
    send: data => socket.send(JSON.stringify(data)),
    recruit: (kind, number, road) => player.send({ type: 'recruit', round: player.at.round, number, kind, road }),
    leave: () => player.send({ type: 'leave' }),
    drop: () => socket.close()
  }
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    player.seen.push(m)
    if (m.closed || m.busy) player.closed = m.closed ?? m.busy
    else if (m.refused) player.refused = m
    else if (m.code) player.at = m
  }
  socket.onclose = e => { player.ended = e.code }
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = () => fail(Error('No connection')) })
  return player
}
