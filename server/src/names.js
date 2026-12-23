// Player names are public and many players are children, so the Worker decides
// what a name may look like. A word list never catches everything: the README
// says how to take a name off by hand.

// Room for 16 Chinese characters or 32 Latin letters.
const WIDTH = 32
const wide = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\u{20000}-\u{3ffff}]/u

// Found anywhere in the name, with spaces, dots and lookalike digits removed.
const anywhere = [
  'fuck', 'fuk', 'shit', 'nigger', 'nigga', 'faggot', 'bitch', 'whore', 'penis', 'vagina', 'porn', 'hitler',
  'rapist', 'pussy', 'asshole', 'caonima', 'shabi',
  '傻逼', '傻比', '傻屄', '煞笔', '沙比', '草泥马', '操你', '操他', '肏', '他妈的', '你妈', '鸡巴', '屌', '婊', '妓', '强奸',
  '色情', '性交', '做爱', '阴茎', '阴道', '希特勒', '纳粹', '自杀', '去死'
]
// Only as a word of their own: they are also parts of harmless words.
const words = ['ass', 'cock', 'cum', 'cunt', 'dick', 'fag', 'nazi', 'rape', 'retard', 'sex', 'sexy', 'slut', 'tits', 'kys']

const plain = text => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
  .replace(/[013457$@]/g, c => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', $: 's', '@': 'a' })[c])

// The name as it will be shown, or null when it cannot be used.
export function cleanName(text) {
  if (typeof text !== 'string' || text.length > 200) return null
  const name = text.normalize('NFKC').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim()
  const width = [...name].reduce((n, c) => n + (wide.test(c) ? 2 : 1), 0)
  if (!/\p{L}/u.test(name) || width > WIDTH) return null
  // No @, slash, colon or dot, so no address of any kind.
  if (!/^[\p{L}\p{M}\p{N} _'’·!?-]+$/u.test(name) || /\p{M}{3}/u.test(name)) return null
  // A phone number or another account does not belong here.
  if (name.replace(/\P{N}/gu, '').length > 4) return null
  const seen = plain(name), joined = seen.replace(/[^\p{L}]/gu, '')
  if (anywhere.some(word => joined.includes(word))) return null
  if (seen.split(/[^\p{L}]+/u).some(word => words.includes(word))) return null
  return name
}
