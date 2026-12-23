// Packs the game for upload to game portals. The live site is not touched: this
// reads the game's own files and writes changed copies.
//
//   node portals/build.mjs --name "One-Line Legion" [--gd-id <game id>] [--out dir]
//
// A portal serves the game from an address of its own, where neither the room
// server nor the match records may be used. So every package is the game against
// the AI, on its own: no rooms, no leaderboard, no records, no request to any
// server. Only the GameDistribution package loads something, that portal's own
// advertising code.
//
// Each change below has to match exactly once. When the game's text has moved on,
// the build stops and says which change needs another look.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateRawSync, crc32 } from 'node:zlib'

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '..')
const options = {}
for (let i = 2; i < process.argv.length; i += 2) options[process.argv[i].replace(/^--/, '')] = process.argv[i + 1]
const name = options.name ?? 'Ink Siege', out = resolve(options.out ?? join(root, 'portals', 'dist'))
if (!/^[\w -]+$/.test(name) || !/[ ]/.test(name)) throw Error('The name needs two words or more, of letters and digits')
// GameDistribution shows this id once the game is added there.
const gdId = options['gd-id'] ?? ''
if (gdId && !/^[\w-]+$/.test(gdId)) throw Error('That is no game id')
const cut = name.lastIndexOf(' '), first = name.slice(0, cut).toUpperCase(), last = name.slice(cut + 1).toUpperCase()

const source = file => readFileSync(join(root, file), 'utf8')
function change(text, edits, file) {
  for (const [from, to] of edits) {
    const found = text.split(from).length - 1
    if (found !== 1) throw Error(`${file}: expected once, found ${found} times: ${String(from).slice(0, 90)}`)
    text = text.replace(from, () => to)
  }
  return text
}
// From one line up to and not including another.
function between(text, from, to, file) {
  const a = text.indexOf(from), b = text.indexOf(to, a)
  if (a < 0 || b < 0 || text.indexOf(from, a + 1) >= 0) throw Error(`${file}: cannot find ${from.slice(0, 60)}`)
  return text.slice(a, b)
}
const english = ["get('lang')||navigator.language)", "get('lang')||'en')"]

function page(portal) {
  const file = 'index.html'
  let text = source(file)
  text = change(text, [
    ['<title>Ink Siege · Draw your army</title>', `<title>${name}</title>`],
    ['<h1>INK <em>SIEGE</em></h1>', `<h1>${first} <em>${last}</em></h1>`],
    ['<script src="recorder.js"></script>\n', ''],
    // Against the AI only.
    ["  nameField()\n  button('Single player'", "  button('Single player'"],
    ["}else button('Multiplayer',multiplayer,'blue')", '}'],
    [between(text, "  if(location.protocol==='file:'){\n   button('Multiplayer'", "  }else button('Multiplayer'", file), '  {'],
    ["'<h2>Choose your battle</h2>'", "'<h2>Draw your army!</h2>'"],
    ["'Single player',()=>{view='solo';enter()}", "'Play',()=>window.portal.ad(()=>{view='solo';enter()})"],
    [' Multiplayer starts with empty armies.', ''],
    [' In multiplayer, every number still counts for the whole army.', ''],
    ["const roomServer='https://ink-siege.kapysfamily.chatgpt.site/game-api'", "const roomServer=''"],
    [between(text, " if(location.hash==='#create'){", '})()\n}</script></body>', file), ''],
    // An advertisement stops the battle and all sound.
    ["if(!dialog.open&&!document.hidden&&!window.sketchBook?.teaching)carry", "if(!dialog.open&&!document.hidden&&!window.portal.paused&&!window.sketchBook?.teaching)carry"],
    ["const audible=()=>enabled&&", "const audible=()=>!window.portal.paused&&enabled&&"],
    ["enabled&&!document.hidden?1:0", "enabled&&!document.hidden&&!window.portal.paused?1:0"],
    [" return {update,rally,finish,cue,", " return {update,rally,finish,cue,volume,"],
    ["[['Rematch',start,'gold'],['Edit army',editArmy]]", "[['Rematch',()=>window.portal.ad(start,true),'gold'],['Edit army',()=>window.portal.ad(editArmy)]]"],
    ['<script src="guide.js"></script>', '<script src="portal.js"></script>\n<script src="guide.js"></script>']
  ], file)
  // A longer name in smaller letters, so that it fits where the short one did.
  const shrink = Math.min(1, 9 / name.length)
  if (shrink < 1) text = change(text, [['</style>\n<link rel="icon"', `#brand h1{zoom:${Math.max(.62, shrink).toFixed(2)}}\n</style>\n<link rel="icon"`]], file)
  // Portals show the game in a wide, low frame. Everything has to fit without scrolling.
  text = change(text, [['</style>\n<link rel="icon"', `@media(min-width:1101px) and (max-height:940px){
 body:not(.lobby) header{height:clamp(84px,13svh,120px)}
 body:not(.lobby):not(.playing) :is(#book>p,#note){display:none}
 body:not(.lobby):not(.playing) main{margin-top:8px;margin-bottom:8px}
 body:not(.lobby):not(.playing) aside{gap:16px}
 body:not(.lobby):not(.playing) aside section{padding:14px 20px}
 body:not(.lobby):not(.playing) #slots{margin:10px 0 6px}
}
@media(min-width:1101px) and (max-height:700px){
 body:not(.lobby):not(.playing) aside{gap:12px}
 body:not(.lobby):not(.playing) aside section{padding:9px 20px}
}
</style>\n<link rel="icon"`]], file)
  if (!portal.share) {
    text = change(text, [
      ['<script src="film.js"></script>\n', ''],
      // A portal's frame may refuse downloads, and a button must not do nothing.
      ['</style>\n<link rel="icon"', '#exportInk{display:none!important}\n</style>\n<link rel="icon"']
    ], file)
  }
  if (/filda|kapysfamily|kapy\.bar/.test(text.replace(/location\.(origin|assign|replace)\([^)]*\)|location\.origin!=='[^']*'/g, ''))) throw Error('An address of the live site is left in index.html')
  return text
}

function scores() {
  return change(source('scores.js'), [
    english,
    ["You won on time! Destroy the red castle to get on the leaderboard. Its lowest was '+low+' HP.", "You won on time! Next goal: destroy the red castle. Its lowest was '+low+' HP."],
    ["'The red castle was down to '+low+' HP. Destroy it to get on the leaderboard!'", "'The red castle was down to '+low+' HP. Destroy it next time!'"],
    ['Destroy the red castle to get on the leaderboard!', 'Destroy the red castle to win big!']
  ], 'scores.js')
}

// The picture and the video of a battle, to keep. No address on them and no links.
function film() {
  const file = 'film.js', text = source(file)
  return change(text, [
    english,
    ["const home='https://stickman.kapy.bar/'", "const home=''"],
    ['  qr(c,W-54-size,H-54-size,size)\n', ''],
    ["  write(c,home.replace(/^https:..|\\/$/g,''),W-54-size-26,H-66,38,{align:'right',width:480,color:'#205adb'})\n", ''],
    ["W-54-size-26,H-122,44,{align:'right',width:600}", "W-54,H-90,52,{align:'right',width:600}"],
    ["  write(c,home.replace(/^https:..|\\/$/g,''),W/2,H-52,40,{align:'center',color:'#205adb'})\n", ''],
    ["write(c,'INK',0,0,92", `write(c,'${first}',0,0,92`],
    ["c.measureText('INK ')", `c.measureText('${first} ')`],
    ["write(c,'SIEGE',wide", `write(c,'${last}',wide`],
    ["' in INK SIEGE'", `' in ${name}'`],
    ["'Ink Siege\\0'", `'${name}\\0'`],
    ["'ink-siege.'", `'${name.toLowerCase().replace(/ /g, '-')}.'`],
    ["say('分享战绩','Share')", "say('分享战绩','Save picture or video')"],
    ['row(copy(),back())', 'row(back())'],
    ['  links();show()', '  show()'],
    [between(text, '  function links(){', '  async function show(){', file), ''],
    [between(text, "  const copy=()=>act(", '  const back=()=>act(', file), '']
  ], file)
}

const portals = {
  itch: { share: true },
  newgrounds: {},
  crazygames: {},
  gamedistribution: { ads: true }
}
const portalScript = ads => source('portals/portal.js') + (ads ? '\n' + change(source('portals/gamedistribution.js'), [["'GAME_ID'", `'${gdId}'`]], 'gamedistribution.js') : '')

// A plain ZIP file, with fixed dates so that the same game gives the same file.
function zip(files) {
  const parts = [], index = []
  let at = 0
  for (const [path, text] of files) {
    const data = Buffer.from(text), packed = deflateRawSync(data, { level: 9 }), title = Buffer.from(path)
    const facts = Buffer.alloc(26)
    facts.writeUInt16LE(20, 0); facts.writeUInt16LE(0x800, 2); facts.writeUInt16LE(8, 4)
    facts.writeUInt16LE(0, 6); facts.writeUInt16LE(0x5d99, 8)
    facts.writeUInt32LE(crc32(data), 10); facts.writeUInt32LE(packed.length, 14); facts.writeUInt32LE(data.length, 18)
    facts.writeUInt16LE(title.length, 22)
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), facts, title, packed])
    const more = Buffer.alloc(14)
    more.writeUInt32LE(at, 10)
    index.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), facts, more, title]))
    parts.push(local); at += local.length
  }
  const list = Buffer.concat(index), end = Buffer.alloc(22)
  end.write('PK\x05\x06', 'latin1')
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, list, end])
}

rmSync(out, { recursive: true, force: true })
for (const [portal, settings] of Object.entries(portals)) {
  const files = [
    ['index.html', page(settings)],
    ['portal.js', portalScript(settings.ads)],
    ['guide.js', source('guide.js')],
    ['verdict.js', source('verdict.js')],
    ['practice.js', source('practice.js')],
    ...(settings.share ? [['film.js', film()]] : []),
    ['scores.js', scores()]
  ]
  const folder = join(out, portal)
  mkdirSync(folder, { recursive: true })
  for (const [path, text] of files) writeFileSync(join(folder, path), text)
  const packed = zip(files)
  writeFileSync(join(out, `${name.toLowerCase().replace(/ /g, '-')}-${portal}.zip`), packed)
  console.log(portal.padEnd(17), files.length + ' files', Math.round(packed.length / 1024) + ' KB', settings.ads && !gdId ? '(still needs --gd-id)' : '')
}
