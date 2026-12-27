import { forgetNativeReminders } from './push'
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useStore, type SyncMeta } from '../store'
import { uid as uid_ } from './util'
import { mergeList, type SharedList } from './listMerge'
import type { LogEntry, PlanItem, Recipe, ShoppingState, WeightEntry } from '../types'

/**
 * Local-first sync. The phone keeps a full copy (works offline); changes are pushed to
 * Supabase a moment after they happen and pulled again whenever the app comes back to the front.
 * `sync.snap` remembers what the cloud had at the last sync, so we can tell local edits,
 * new items and deletions apart without timestamps.
 */

type Coll = 'recipes' | 'logs' | 'plan' | 'weights'
const TABLE: Record<Exclude<Coll, 'weights'>, string> = { recipes: 'recipes', logs: 'log_entries', plan: 'plan_items' }

function hash(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36) + s.length.toString(36)
}
const h = (v: unknown) => hash(JSON.stringify(v))

type Local = ReturnType<typeof useStore.getState>
const profileDoc = (s: Pick<Local, 'profile' | 'targets' | 'lang' | 'units' | 'shopping' | 'pwaDismissedAt'>) =>
  ({ profile: s.profile, targets: s.targets, lang: s.lang, units: s.units, shopping: s.shopping, pwaDismissedAt: s.pwaDismissedAt })

const items = (s: Local, c: Coll): { id: string }[] =>
  c === 'weights' ? s.weights.map((w) => ({ ...w, id: w.date })) : (s[c] as { id: string }[])

// Planning and shopping together (household.sql): their meals join my plan and we keep one list.
type Household = { linkId: string; partners: string[]; list: SharedList | null }
// The shared list as both phones last agreed on it, to merge changes thing by thing (listMerge.ts)
const BASE_KEY = 'bp-list-base'
const listBase = (): SharedList | null => { try { return JSON.parse(localStorage.getItem(BASE_KEY) ?? 'null') } catch { return null } }
const setListBase = (l: SharedList | null) => { try { localStorage.setItem(BASE_KEY, JSON.stringify(l)) } catch { /* private mode */ } }
let household: Household | null = null
export const inHousehold = () => !!household
type CookState = { profile: { household?: number } | null; shopping: ShoppingState }
/** How many she cooks for. Planning together, it's one number for the household (at least everyone in it). */
export const cookingFor = (s: CookState): number => {
  const own = s.profile?.household ?? 1
  return household ? s.shopping.people ?? Math.max(own, household.partners.length + 1) : own
}
/** Change it: for the household too when she plans with someone, so it's the same on both phones. */
export function setCookingFor(n: number) {
  const s = useStore.getState()
  if (s.profile) s.updateProfile({ ...s.profile, household: n }, false)
  if (household) s.setShopping({ people: n })
}
const sharedList = (s: ShoppingState): SharedList => { const { shoppingMode: _m, onlyFor: _o, ...rest } = s; return rest } // eslint-disable-line @typescript-eslint/no-unused-vars

async function findHousehold(uid: string): Promise<Omit<Household, 'list'> | null> {
  const { data, error } = await supabase.from('links').select('id, requester, addressee').eq('status', 'accepted').eq('household', true)
  if (error || !data?.length) return null // not set up, or not planning with anyone
  return { linkId: data[0].id, partners: data.map((l) => (l.requester === uid ? l.addressee : l.requester)) }
}

type Remote = {
  profile: ReturnType<typeof profileDoc> | null
  recipes: Recipe[]
  logs: LogEntry[]
  plan: PlanItem[]
  weights: WeightEntry[]
}

async function pull(uid: string): Promise<Remote> {
  const hh = await findHousehold(uid)
  const [p, r, l, pl, w, hl] = await Promise.all([
    supabase.from('profiles').select('data').eq('id', uid).maybeSingle(),
    // Includes recipes of linked family members (see family.sql)
    supabase.from('recipes').select('data, user_id'),
    supabase.from('log_entries').select('data').eq('user_id', uid),
    supabase.from('plan_items').select('data, user_id').in('user_id', [uid, ...(hh?.partners ?? [])]),
    supabase.from('weights').select('date, kg').eq('user_id', uid).order('date'),
    hh ? supabase.from('household_lists').select('data').eq('link_id', hh.linkId).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ])
  household = hh ? { ...hh, list: (hl.data?.data as SharedList | undefined) ?? null } : null
  const err = p.error || r.error || l.error || pl.error || w.error
  if (err) throw err
  return {
    profile: (p.data?.data as Remote['profile']) ?? null,
    recipes: (r.data ?? []).map((x) => {
      const { ownerId: _drop, ...rec } = x.data as Recipe // eslint-disable-line @typescript-eslint/no-unused-vars
      return x.user_id === uid ? rec : { ...rec, ownerId: x.user_id as string }
    }),
    logs: (l.data ?? []).map((x) => x.data as LogEntry),
    plan: (pl.data ?? []).map((x) => {
      const { ownerId: _drop, ...item } = x.data as PlanItem // eslint-disable-line @typescript-eslint/no-unused-vars
      return x.user_id === uid ? item : { ...item, ownerId: x.user_id as string }
    }),
    weights: (w.data ?? []).map((x) => ({ date: x.date as string, kg: Number(x.kg) })),
  }
}

function snapshotOf(r: Remote): SyncMeta['snap'] {
  const snap: SyncMeta['snap'] = { recipes: {}, logs: {}, plan: {}, weights: {}, profile: {}, photos: {} }
  for (const x of r.recipes) snap.recipes[x.id] = h(x)
  for (const x of r.logs) snap.logs[x.id] = h(x)
  for (const x of r.plan) snap.plan[x.id] = h(x)
  for (const x of r.weights) snap.weights[x.date] = h({ ...x, id: x.date })
  if (r.profile) snap.profile.me = h(r.profile)
  if (household?.list) snap.profile.list = h(household.list)
  return snap
}

function applyRemote(r: Remote) {
  const s = useStore.getState()
  s.loadRemote({
    profile: r.profile?.profile ?? null,
    targets: r.profile?.targets ?? null,
    shopping: household?.list ? { ...household.list, shoppingMode: s.shopping.shoppingMode, onlyFor: s.shopping.onlyFor } : r.profile?.shopping ?? s.shopping,
    lang: r.profile?.lang ?? s.lang,
    units: r.profile?.units ?? s.units,
    pwaDismissedAt: r.profile?.pwaDismissedAt ?? s.pwaDismissedAt,
    recipes: r.recipes,
    logs: r.logs,
    plan: r.plan,
    weights: r.weights,
  })
}

/** Keep the local version of anything edited since the last sync; take the cloud's for the rest. */
function mergeColl<T extends { id: string }>(local: T[], remote: T[], snap: Record<string, string>): T[] {
  const localById = new Map(local.map((x) => [x.id, x]))
  const out: T[] = []
  for (const r of remote) {
    const l = localById.get(r.id)
    out.push(l && h(l) !== snap[r.id] ? l : r)
    localById.delete(r.id)
  }
  for (const l of localById.values()) if (!(l.id in snap)) out.push(l) // made on this phone, not pushed yet
  return out
}

/** Run once after signing in, and again whenever the app returns to the foreground. */
export async function syncNow(uid: string): Promise<void> {
  const remote = await pull(uid)
  const s = useStore.getState()

  if (s.sync.ownerId !== uid) {
    if (s.sync.ownerId === null && !remote.profile && s.profile) {
      // First sign-in on a phone that already has data: move it into the new account.
      s.setSync({ ownerId: uid, snap: {} })
    } else {
      applyRemote(remote)
      useStore.getState().setSync({ ownerId: uid, snap: snapshotOf(remote) })
      return
    }
  } else {
    const snap = s.sync.snap
    const localProfileChanged = h(profileDoc(s)) !== snap.profile?.me
    const merged: Remote = {
      profile: localProfileChanged || !remote.profile ? profileDoc(s) : remote.profile,
      recipes: mergeColl(s.recipes, remote.recipes, snap.recipes ?? {}),
      logs: mergeColl(s.logs, remote.logs, snap.logs ?? {}),
      plan: mergeColl(s.plan, remote.plan, snap.plan ?? {}),
      weights: mergeColl(s.weights.map((w) => ({ ...w, id: w.date })), remote.weights.map((w) => ({ ...w, id: w.date })), snap.weights ?? {})
        .map(({ date, kg }) => ({ date, kg })).sort((a, b) => a.date.localeCompare(b.date)),
    }
    if (household) {
      const mine = sharedList(s.shopping)
      const theirs = household.list
      const firstTime = !snap.profile?.list
      // Edited here since the last sync: keep ours. Joining a list for the first time: add our own extras and staples to it.
      if (theirs && firstTime) household.list = { ...theirs, extras: [...theirs.extras, ...mine.extras.filter((e) => !theirs.extras.some((x) => x.name.toLowerCase() === e.name.toLowerCase()))], staples: [...new Set([...theirs.staples, ...mine.staples])] }
      // Changed here since the last sync: merge, so we don't wipe out what the other phone did meanwhile.
      else if (!theirs) household.list = mine
      else if (h(mine) !== snap.profile?.list) household.list = mergeList(listBase(), mine, theirs)
      setListBase(household.list)
    }
    if (merged.profile?.profile || remote.profile) applyRemote(merged)
    useStore.getState().setSync({ ownerId: uid, snap: { ...snapshotOf(remote), photos: snap.photos ?? {} } })
  }
  if (household) shareRecipesWith(household.partners)
  followFriendsChanges()
  await push(uid)
}

/**
 * A plan we share only shows meals whose recipe both of us can see. A recipe from a friend the other person isn't
 * linked to (her cousin's, say) can't be seen by them, so it's copied into my own recipes and the plan points at the copy.
 */
function shareRecipesWith(partners: string[]) {
  const s = useStore.getState()
  const swap = new Map<string, string>()
  const added: Recipe[] = []
  for (const p of s.plan) {
    if (p.ownerId || swap.has(p.recipeId)) continue
    const r = s.recipes.find((x) => x.id === p.recipeId)
    if (!r?.ownerId || partners.includes(r.ownerId)) continue
    const have = [...s.recipes, ...added].find((x) => !x.ownerId && x.copyOf === r.id)
    const { ownerId: _o, ...plain } = r // eslint-disable-line @typescript-eslint/no-unused-vars
    const copy = have ?? { ...plain, id: uid_(), copyOf: r.id, copyFrom: r.ownerId, copyBase: recipeContent(r), favourite: false, createdAt: Date.now() }
    if (!have) added.push(copy)
    swap.set(r.id, copy.id)
  }
  if (!swap.size) return
  useStore.setState({ recipes: [...s.recipes, ...added], plan: s.plan.map((p) => (!p.ownerId && swap.has(p.recipeId) ? { ...p, recipeId: swap.get(p.recipeId)! } : p)) })
}

/** What a recipe says (not whose it is, its id, favourite or translations), as a hash. */
function recipeContent(r: Recipe): string {
  const { id: _i, ownerId: _o, favourite: _f, createdAt: _c, copyOf: _co, copyFrom: _cf, copyBase: _cb, tr: _t, ...content } = r // eslint-disable-line @typescript-eslint/no-unused-vars
  // The same picture copied into my folder is still the same photo (the file name ends with the picture's hash).
  const photo = content.photo?.startsWith('sb:') ? content.photo.match(/-([^-/]+)\.jpg$/)?.[1] ?? content.photo : content.photo
  return h({ ...content, photo })
}

/** A copy she hasn't edited follows the friend's changes to the original. Once she edits it, it's hers and stays as it is. */
function followFriendsChanges() {
  const s = useStore.getState()
  let changed = false
  const recipes = s.recipes.map((c) => {
    if (c.ownerId || !c.copyOf) return c
    const orig = s.recipes.find((x) => x.id === c.copyOf && x.ownerId)
    if (!orig) return c // not linked any more, or she deleted it: the copy stays as it is
    const now = recipeContent(orig)
    // Copies made before this was added: they follow from now on if they still match.
    if (!c.copyBase) { if (recipeContent(c) !== now) return c; changed = true; return { ...c, copyBase: now } }
    if (now === c.copyBase || recipeContent(c) !== c.copyBase) return c // nothing new, or she's edited her copy
    changed = true
    const { id: _i, ownerId: _o, favourite: _f, createdAt: _c, ...content } = orig // eslint-disable-line @typescript-eslint/no-unused-vars
    return { ...c, ...content, copyBase: now }
  })
  if (changed) useStore.setState({ recipes })
}

async function photoForCloud(uid: string, kind: string, id: string, photo: string | undefined, photos: Record<string, string>, mine = true): Promise<string | undefined> {
  // My copy of a friend's recipe: her photo is in her folder, which only people linked to her can see,
  // so it's copied into mine (then the person I plan with sees it too).
  if (mine && photo?.startsWith('sb:') && !photo.startsWith(`sb:${uid}/`)) return copyPhoto(uid, kind, id, photo.slice(3))
  if (!photo?.startsWith('data:')) return photo
  // Each version of a photo gets its own file name, so a new photo shows straight away
  // (the same name would keep showing the old picture from the cache until the app restarts).
  const key = `${uid}/${kind}-${id}`
  const ph = hash(photo)
  const path = `${key}-${ph}.jpg`
  if (photos[key] !== ph) {
    const blob = await (await fetch(photo)).blob()
    const { error } = await supabase.storage.from('photos').upload(path, blob, { upsert: true, contentType: 'image/jpeg' })
    if (error) throw error
    const old = photos[key]
    const stale = [`${key}.jpg`, ...(old ? [`${key}-${old}.jpg`] : [])].filter((x) => x !== path)
    supabase.storage.from('photos').remove(stale).catch(() => { /* tidy-up only */ })
    photos[key] = ph
  }
  return `sb:${path}`
}

async function copyPhoto(uid: string, kind: string, id: string, from: string): Promise<string> {
  const ph = from.match(/-([^-/]+)\.jpg$/)?.[1] ?? hash(from)
  const to = `${uid}/${kind}-${id}-${ph}.jpg`
  const bucket = supabase.storage.from('photos')
  const { error } = await bucket.copy(from, to)
  if (error && !/exist/i.test(error.message)) {
    // Copying isn't allowed everywhere: download it and upload it again.
    const { data, error: e2 } = await bucket.download(from)
    if (e2 || !data) return `sb:${from}` // can't read it either: keep pointing at hers
    const { error: e3 } = await bucket.upload(to, data, { upsert: true, contentType: 'image/jpeg' })
    if (e3) return `sb:${from}`
  }
  return `sb:${to}`
}

let pushing: Promise<void> | null = null
let again = false

/** Send local changes (new, edited, deleted) to the cloud. */
export function push(uid: string): Promise<void> {
  if (pushing) { again = true; return pushing }
  pushing = (async () => {
    try {
      do {
        again = false
        await pushOnce(uid)
      } while (again)
    } finally {
      pushing = null
    }
  })()
  return pushing
}

async function pushOnce(uid: string) {
  const s = useStore.getState()
  if (s.sync.ownerId !== uid) return
  const snap: SyncMeta['snap'] = JSON.parse(JSON.stringify(s.sync.snap))
  const photos = (snap.photos ??= {})
  const now = new Date().toISOString()

  for (const c of ['recipes', 'logs', 'plan', 'weights'] as Coll[]) {
    const cur = items(s, c)
    const prev = (snap[c] ??= {})
    // A copy of a friend's recipe still showing her photo goes up again, so the photo gets copied to my folder.
    const foreign = (x: { id: string }) => c === 'recipes' && !(x as Recipe).ownerId && !!(x as Recipe).photo?.startsWith('sb:') && !(x as Recipe).photo!.startsWith(`sb:${uid}/`)
    const changed = cur.filter((x) => prev[x.id] !== h(x) || foreign(x))
    const curIds = new Set(cur.map((x) => x.id))
    const removed = Object.keys(prev).filter((id) => !curIds.has(id))

    if (changed.length) {
      if (c === 'weights') {
        const { error } = await supabase.from('weights').upsert(changed.map((w) => { const x = w as unknown as WeightEntry; return { user_id: uid, date: x.date, kg: x.kg, updated_at: now } }))
        if (error) throw error
        for (const x of changed) prev[x.id] = h(x)
      } else {
        const rows = []
        const moved = new Map<string, string>() // recipe id -> its photo, now in my folder
        for (const x of changed as (Recipe | LogEntry | PlanItem)[]) {
          const photo = 'photo' in x ? await photoForCloud(uid, c, x.id, x.photo, photos, !(x as Recipe).ownerId) : undefined
          const { ownerId, ...plain } = x as Recipe
          const data = 'photo' in x ? { ...plain, photo } : plain
          if (foreign(x) && photo && photo !== (x as Recipe).photo) moved.set(x.id, photo)
          rows.push({ id: x.id, user_id: ownerId ?? uid, data, updated_at: now, ...('date' in x ? { date: x.date } : {}) })
        }
        const { error } = await supabase.from(TABLE[c]).upsert(rows)
        if (error) throw error
        if (moved.size) useStore.setState({ recipes: useStore.getState().recipes.map((r) => (moved.has(r.id) ? { ...r, photo: moved.get(r.id) } : r)) })
        for (const x of changed) prev[x.id] = h(moved.has(x.id) ? { ...x, photo: moved.get(x.id) } : x)
      }
    }
    if (removed.length) {
      const q = c === 'weights'
        ? supabase.from('weights').delete().eq('user_id', uid).in('date', removed)
        : supabase.from(TABLE[c]).delete().in('id', removed)
      const { error } = await q
      if (error) throw error
      for (const id of removed) delete prev[id]
    }
  }

  if (household) {
    const list = sharedList(useStore.getState().shopping)
    const lh = h(list)
    if ((snap.profile ??= {}).list !== lh) {
      const { error } = await supabase.from('household_lists').upsert({ link_id: household.linkId, data: list, updated_at: now })
      if (error) throw error
      snap.profile.list = lh
      setListBase(list)
    }
  }
  const doc = profileDoc(s)
  const ph = h(doc)
  if (s.profile && (snap.profile ??= {}).me !== ph) {
    const { error } = await supabase.from('profiles').upsert({ id: uid, data: doc, updated_at: now })
    if (error) throw error
    snap.profile.me = ph
  } else if (!s.profile && snap.profile?.me) {
    const { error } = await supabase.from('profiles').delete().eq('id', uid)
    if (error) throw error
    delete snap.profile.me
  }
  useStore.getState().setSync({ ownerId: uid, snap })
}

/** Push shortly after every change, and pull when the app comes back to the front. */
export function startAutoSync(uid: string): () => void {
  let timer: number | undefined
  const schedule = () => { window.clearTimeout(timer); timer = window.setTimeout(() => push(uid).catch(console.error), 1200) }
  const unsub = useStore.subscribe((st, prev) => {
    if (st.recipes !== prev.recipes || st.logs !== prev.logs || st.plan !== prev.plan || st.weights !== prev.weights ||
      st.profile !== prev.profile || st.targets !== prev.targets || st.shopping !== prev.shopping || st.lang !== prev.lang || st.units !== prev.units || st.pwaDismissedAt !== prev.pwaDismissedAt) schedule()
  })
  const onVis = () => {
    if (document.visibilityState === 'visible') syncNow(uid).catch(console.error)
    else push(uid).catch(console.error)
  }
  document.addEventListener('visibilitychange', onVis)
  window.addEventListener('online', onVis)
  // Planning together: pick up the other person's changes every 20 seconds while the app is open.
  const poll = window.setInterval(() => { if (household && document.visibilityState === 'visible') syncNow(uid).catch(console.error) }, 20_000)
  return () => { unsub(); window.clearTimeout(timer); window.clearInterval(poll); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('online', onVis) }
}

/** Sign out: send anything unsaved, then clear this phone. */
export async function signOutEverywhere() {
  const s = useStore.getState()
  if (s.sync.ownerId) await push(s.sync.ownerId).catch(console.error)
  await forgetNativeReminders().catch(() => {})
  await supabase.auth.signOut()
  useStore.getState().resetAll()
  useStore.getState().setSync({ ownerId: null, snap: {} })
}

/** Delete the account for good: her photos, then the account itself (its data goes with it, see supabase/delete-account.sql). */
export async function deleteAccount(): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getUser()
    const uid = data.user?.id
    if (!uid) return false
    // First make sure it can be done at all, then photos (she can't reach them once the account is gone), then the account.
    const { error: notReady } = await supabase.rpc('delete_my_account', { really: false })
    if (notReady) throw notReady
    const bucket = supabase.storage.from('photos')
    for (let i = 0; i < 50; i++) {
      const { data: files, error } = await bucket.list(uid, { limit: 100 })
      if (error) throw error
      if (!files?.length) break
      const { error: e2 } = await bucket.remove(files.map((f) => `${uid}/${f.name}`))
      if (e2) throw e2
    }
    const { error } = await supabase.rpc('delete_my_account', { really: true })
    if (error) throw error
    await forgetNativeReminders().catch(() => {})
    await supabase.auth.signOut({ scope: 'local' })
    useStore.getState().resetAll()
    useStore.getState().setSync({ ownerId: null, snap: {} })
    return true
  } catch (e) { console.error(e); return false }
}

const signed = new Map<string, { url: string; exp: number }>()
/** Photos are data URLs until synced, then `sb:<path>` in the private bucket; this returns something an <img> can show. */
export function usePhoto(src: string | undefined): string | undefined {
  const cached = src?.startsWith('sb:') ? signed.get(src) : undefined
  const [url, setUrl] = useState<string | undefined>(src?.startsWith('sb:') ? (cached && cached.exp > Date.now() ? cached.url : undefined) : src)
  useEffect(() => {
    if (!src?.startsWith('sb:')) { setUrl(src); return }
    const c = signed.get(src)
    if (c && c.exp > Date.now()) { setUrl(c.url); return }
    let alive = true
    supabase.storage.from('photos').createSignedUrl(src.slice(3), 60 * 60 * 24 * 7).then(({ data }) => {
      if (data?.signedUrl && alive) {
        signed.set(src, { url: data.signedUrl, exp: Date.now() + 1000 * 60 * 60 * 24 * 6 })
        setUrl(data.signedUrl)
      }
    })
    return () => { alive = false }
  }, [src])
  return url
}
