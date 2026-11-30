import type { ShoppingExtra, ShoppingState } from '../types'

export type SharedList = Omit<ShoppingState, 'shoppingMode' | 'onlyFor'>

/**
 * Two phones share one shopping list. Each saves the whole list, so without care one phone's copy wipes out
 * what the other just did (Granny says "got it" to the cupboard check, then Oliwia's phone saves and it's back).
 * This merges thing by thing: what I changed since we last agreed (base) wins, everything else is theirs.
 */
export function mergeList(base: SharedList | null, mine: SharedList, theirs: SharedList): SharedList {
  const set = (b: string[] | undefined, m: string[] | undefined, t: string[] | undefined): string[] => {
    const B = new Set(b ?? []), M = new Set(m ?? []), T = new Set(t ?? [])
    if (!base) return [...new Set([...T, ...M])]
    const added = [...M].filter((x) => !B.has(x)), removed = new Set([...B].filter((x) => !M.has(x)))
    return [...new Set([...T, ...added])].filter((x) => !removed.has(x))
  }
  const rec = <V>(b: Record<string, V> | undefined, m: Record<string, V>, t: Record<string, V>): Record<string, V> => {
    const out: Record<string, V> = {}
    for (const k of new Set([...Object.keys(m), ...Object.keys(t), ...Object.keys(b ?? {})])) {
      const mineChanged = base ? JSON.stringify(m[k]) !== JSON.stringify(b?.[k]) : !(k in t)
      const v = mineChanged ? m[k] : t[k]
      if (v !== undefined) out[k] = v
    }
    return out
  }
  const extras = (): ShoppingExtra[] => {
    const B = new Map((base?.extras ?? []).map((e) => [e.id, e])), M = new Map(mine.extras.map((e) => [e.id, e]))
    const out: ShoppingExtra[] = []
    for (const e of theirs.extras) {
      const b = B.get(e.id), m = M.get(e.id)
      if (base && b && !m) continue // I removed it
      out.push(m && (!base || JSON.stringify(m) !== JSON.stringify(b)) ? m : e)
    }
    for (const m of mine.extras) if (!theirs.extras.some((e) => e.id === m.id) && !(base && B.has(m.id))) out.push(m) // I added it
    return out
  }
  const scalar = <K extends 'staplesAsked' | 'people'>(k: K): SharedList[K] => (base && mine[k] !== base[k] ? mine[k] : theirs[k] ?? mine[k])
  const lastBought: Record<string, string> = { ...theirs.lastBought }
  for (const [k, d] of Object.entries(mine.lastBought)) if (!lastBought[k] || d > lastBought[k]) lastBought[k] = d
  return {
    ...theirs,
    ticked: rec(base?.ticked, mine.ticked, theirs.ticked),
    extras: extras(),
    staples: set(base?.staples, mine.staples, theirs.staples),
    out: set(base?.out, mine.out, theirs.out),
    hidden: set(base?.hidden, mine.hidden, theirs.hidden),
    cupboardChecked: set(base?.cupboardChecked, mine.cupboardChecked, theirs.cupboardChecked),
    alsoFor: set(base?.alsoFor, mine.alsoFor, theirs.alsoFor),
    lastBought,
    staplesAsked: scalar('staplesAsked'),
    people: scalar('people'),
  }
}
