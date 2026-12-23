// Player names are public and many players are children, so the Worker decides
// what a name may look like. A word list never catches everything: the README
// says how to take a name off by hand.

// Room for 16 Chinese characters or 32 Latin letters.
const WIDTH = 32
const wide = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\u{20000}-\u{3ffff}]/u

// Found anywhere in the name, whatever stands between the letters.
const anywhere = [
  'fuck', 'nigger', 'nigga', 'faggot', 'bitch', 'whore', 'vagina', 'hitler', 'rapist', 'asshole', 'caonima',
  '傻逼', '傻比', '傻屄', '傻b', '煞笔', '沙比', '草泥马', '操你', '操他', '操死', '肏', '他妈的', '你妈的', '妈逼', '妈比', '鸡巴', '屌', '婊',
  '妓女', '强奸', '色情', '性交', '做爱', '阴茎', '阴道', '希特勒', '纳粹', '自杀', '去死'
]
// Only as words of their own: they are also parts of names like Takashi or Fukuda.
const words = [
  'anus', 'ass', 'cock', 'cum', 'cunt', 'dick', 'fag', 'fuk', 'nazi', 'penis', 'porn', 'porno', 'pussy', 'rape', 'retard',
  'sex', 'sexy', 'shit', 'shitty', 'bullshit', 'slut', 'tit', 'kys', 'sb', 'cnm', 'nmsl', 'shabi'
]

const once = text => text.replace(/(\p{L})\1+/gu, '$1')
const plain = text => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
  .replace(/[013457$@]/g, c => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', $: 's', '@': 'a' })[c])
const banned = new Set(words.flatMap(word => [once(word), once(word + 's')]))

// The name as it will be shown, or null when it cannot be used.
export function cleanName(text) {
  if (typeof text !== 'string' || text.length > 200) return null
  // Characters that show nothing go first. The Hangul fillers count as letters.
  const name = text.normalize('NFKC').replace(/[\p{Cc}\p{Cf}\u115f\u1160\u3164\uffa0]/gu, '').replace(/\s+/g, ' ').trim()
  const width = [...name].reduce((n, c) => n + (wide.test(c) ? 2 : 1), 0)
  if (!/\p{L}/u.test(name) || width > WIDTH) return null
  // No @, slash or colon, and a dot only before a space, so no address of any kind.
  if (!/^[\p{L}\p{M}\p{N} _'’·!?.-]+$/u.test(name) || /\.[^ ]/.test(name) || /\p{M}{3}/u.test(name)) return null
  // Letters of two alphabets that look the same hide words.
  if (/\p{Script=Latin}/u.test(name) && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(name)) return null
  // A phone number or another account does not belong here.
  if (name.replace(/\P{N}/gu, '').length > 4) return null
  const seen = plain(name), joined = once(seen.replace(/[^\p{L}]/gu, ''))
  if (anywhere.some(word => joined.includes(once(word)))) return null
  // Letters on their own, as in s e x, make one word.
  const list = seen.replace(/[^\p{L}]+/gu, ' ').trim().replace(/(?<=^| )(\p{L}) (?=\p{L}( |$))/gu, '$1').split(' ')
  return list.some(word => banned.has(once(word))) ? null : name
}
