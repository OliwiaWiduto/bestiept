// import-recipe, as ONE file for the Supabase dashboard editor (the shared files are copied in).
// Made from supabase/functions/import-recipe/index.ts + _shared/ai.ts + _shared/recipe-page.ts.
import { createClient } from 'npm:@supabase/supabase-js@2'

// ---- shared: ai.ts ----
// Shared bits for BestiePT's AI functions (Supabase Edge Functions, Deno).

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

/** Signed-in user + a per-day limit, so a leaked link can't run up the AI bill. */
async function checkUser(req: Request, kind: string): Promise<{ ok: true } | { ok: false; res: Response }> {
  const auth = req.headers.get('Authorization') ?? ''
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return { ok: false, res: json({ error: 'signed_out' }, 401) }
  const { data: allowed, error } = await sb.rpc('use_ai', { ai_kind: kind })
  if (error) return { ok: false, res: json({ error: 'not_set_up' }, 500) }
  if (!allowed) return { ok: false, res: json({ error: 'daily_limit' }, 429) }
  return { ok: true }
}

type Block = { type: 'text'; text: string } | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } }

/** Ask Claude and force the answer into a fixed JSON shape (via a tool). */
async function askClaude<T>(opts: { system: string; content: Block[]; tool: { name: string; description: string; input_schema: unknown }; maxTokens?: number }): Promise<T> {
  const key = Deno.env.get('ANTHROPIC_API_KEY')
  if (!key) throw new Error('no_api_key')
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: Deno.env.get('AI_MODEL') ?? 'claude-sonnet-5-5',
      max_tokens: opts.maxTokens ?? 4000,
      system: `${opts.system}\n\nAlways give your answer by calling the ${opts.tool.name} tool, and never reply with plain text.`,
      tools: [opts.tool],
      tool_choice: { type: 'auto' }, // newer models reject forced tool use
      messages: [{ role: 'user', content: opts.content }],
    }),
  })
  if (!res.ok) throw new Error(`ai_${res.status}: ${(await res.text()).slice(0, 300)}`)
  const data = await res.json()
  const use = data.content?.find((c: { type: string }) => c.type === 'tool_use')
  if (!use) throw new Error('ai_no_answer')
  return use.input as T
}

/** "data:image/jpeg;base64,...." -> Claude image block */
function imageBlock(dataUrl: string): Block {
  const m = dataUrl.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/)
  if (!m) throw new Error('bad_image')
  return { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } }
}

const MACROS_SCHEMA = {
  type: 'object',
  properties: { kcal: { type: 'number' }, protein: { type: 'number' }, carbs: { type: 'number' }, fat: { type: 'number' }, fibre: { type: 'number' }, sugar: { type: 'number' } },
  required: ['kcal', 'protein', 'carbs', 'fat', 'fibre', 'sugar'],
}

// ---- shared: recipe-page.ts ----
// Pure helpers for reading recipe web pages. No Deno or Node APIs, so they can be unit tested anywhere.

export type PageRecipe = {
  title?: string
  servings?: number
  minutes?: number
  ingredients: string[]
  steps: string[]
  image?: string
  nutrition?: Record<string, string | number>
}

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/\s+/g, ' ').trim()

const stripTags = (s: string) => decode(s.replace(/<[^>]+>/g, ' '))

/** "PT1H15M" -> 75 */
function isoMinutes(v: unknown): number | undefined {
  if (typeof v !== 'string') return undefined
  const m = v.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i)
  if (!m) return undefined
  const total = (Number(m[1] || 0) * 24 + Number(m[2] || 0)) * 60 + Number(m[3] || 0)
  return total || undefined
}

function firstNumber(v: unknown): number | undefined {
  const s = Array.isArray(v) ? v.find((x) => /\d/.test(String(x))) : v
  const m = String(s ?? '').match(/\d+/)
  return m ? Number(m[0]) : undefined
}

function imageOf(v: unknown): string | undefined {
  if (!v) return undefined
  if (typeof v === 'string') return v
  if (Array.isArray(v)) return imageOf(v[0])
  if (typeof v === 'object') return (v as { url?: string }).url
  return undefined
}

function stepsOf(v: unknown): string[] {
  if (!v) return []
  if (typeof v === 'string') return v.split(/\n+|(?<=\.)\s+(?=[A-Z])/).map(stripTags).filter(Boolean)
  if (Array.isArray(v)) return v.flatMap((x) => {
    if (typeof x === 'string') return [stripTags(x)]
    const o = x as { '@type'?: string; text?: string; name?: string; itemListElement?: unknown }
    if (o.itemListElement) return stepsOf(o.itemListElement) // HowToSection
    return [stripTags(o.text ?? o.name ?? '')]
  }).filter(Boolean)
  return []
}

function isRecipe(o: unknown): boolean {
  const t = (o as { '@type'?: unknown })?.['@type']
  return t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'))
}

function findRecipe(node: unknown): Record<string, unknown> | undefined {
  if (!node || typeof node !== 'object') return undefined
  if (isRecipe(node)) return node as Record<string, unknown>
  if (Array.isArray(node)) { for (const n of node) { const r = findRecipe(n); if (r) return r } return undefined }
  const o = node as Record<string, unknown>
  for (const k of ['@graph', 'mainEntity', 'itemListElement', 'item']) { const r = findRecipe(o[k]); if (r) return r }
  return undefined
}

/** Most recipe sites embed schema.org Recipe data. Read it if it's there. */
function recipeFromJsonLd(html: string): PageRecipe | undefined {
  const blocks = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1])
  for (const b of blocks) {
    let data: unknown
    try { data = JSON.parse(b.trim()) } catch { continue }
    const r = findRecipe(data)
    if (!r) continue
    const ingredients = ((r.recipeIngredient ?? r.ingredients ?? []) as unknown[]).map((x) => stripTags(String(x))).filter(Boolean)
    return {
      title: r.name ? stripTags(String(r.name)) : undefined,
      servings: firstNumber(r.recipeYield),
      minutes: isoMinutes(r.totalTime) ?? ((isoMinutes(r.prepTime) ?? 0) + (isoMinutes(r.cookTime) ?? 0) || undefined),
      ingredients,
      steps: stepsOf(r.recipeInstructions),
      image: imageOf(r.image),
      nutrition: (r.nutrition && typeof r.nutrition === 'object') ? r.nutrition as Record<string, string | number> : undefined,
    }
  }
  return undefined
}

function metaContent(html: string, prop: string): string | undefined {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*>`, 'i')
  const tag = html.match(re)?.[0]
  const c = tag?.match(/content=["']([^"']*)["']/i)?.[1]
  return c ? decode(c) : undefined
}

/** Readable text of a page, for when there's no structured recipe data. */
function pageText(html: string, limit = 14000): string {
  const body = html
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h\d|br|tr)>/gi, '\n')
  return stripTags(body.replace(/\n/g, ' ¶ ')).replace(/( ?¶ ?)+/g, '\n').trim().slice(0, limit)
}

/** A Pinterest pin usually points at the original recipe site. */
function pinterestTarget(html: string): string | undefined {
  const candidates = [
    metaContent(html, 'og:see_also'),
    html.match(/"link"\s*:\s*"(https?:[^"]+)"/)?.[1]?.replace(/\\u002F/g, '/').replace(/\\\//g, '/'),
  ]
  return candidates.find((u) => u && !/pinterest\.|pin\.it/.test(u))
}

const isPinterest = (url: string) => /(^|\.)pinterest\.[a-z.]+$|^pin\.it$/i.test(new URL(url).hostname)

// ---- import-recipe ----
// POST { url } | { image: dataUrl } | { images: dataUrl[] } | { text }  ->  a recipe draft the app shows for review.
// POST { translate: { title, ingredients, steps, equipment }, lang }  ->  the same recipe text in another language, line for line.

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

async function getHtml(url: string): Promise<string> {
  const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-GB,en;q=0.9,pl;q=0.8' }, redirect: 'follow', signal: AbortSignal.timeout(12000) })
  if (!res.ok) throw new Error(`page_${res.status}`)
  return (await res.text()).slice(0, 2_000_000)
}

async function imageAsDataUrl(url: string | undefined, base: string): Promise<string | undefined> {
  if (!url) return undefined
  try {
    const res = await fetch(new URL(url, base), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) })
    const type = res.headers.get('content-type') ?? ''
    if (!res.ok || !type.startsWith('image/')) return undefined
    const buf = new Uint8Array(await res.arrayBuffer())
    if (buf.length > 1_500_000) return undefined
    let bin = ''
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
    return `data:${type.split(';')[0]};base64,${btoa(bin)}`
  } catch { return undefined }
}

const TOOL = {
  name: 'save_recipe',
  description: 'Save the recipe so the user can review it.',
  input_schema: {
    type: 'object',
    properties: {
      found: { type: 'boolean', description: 'false if there is no recipe in the input' },
      title: { type: 'string' },
      category: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
      servings: { type: 'integer' },
      minutes: { type: 'integer', description: 'total time, if known' },
      ingredients: { type: 'array', items: { type: 'string' }, description: 'one per line, metric where possible, e.g. "200g orzo", "2 garlic cloves, crushed"' },
      equipment: { type: 'array', items: { type: 'string' } },
      steps: { type: 'array', items: { type: 'string' }, description: 'short, clear steps a person can follow on their phone while cooking' },
      step_ingredients: {
        type: 'array',
        items: { type: 'array', items: { type: 'integer' } },
        description: 'one list per step, same order as steps: the 0-based positions (in your ingredients list) of every ingredient that step uses, even when the step doesn\'t name it ("mix the dry ingredients", "add the sauce", "pour in the rest", "toss everything together"). Leave a list empty when a step uses no ingredients (e.g. "preheat the oven").',
      },
      nutrition: { ...MACROS_SCHEMA, description: 'per serving; use the source figures if given, otherwise your best estimate' },
    },
    required: ['found', 'title', 'category', 'servings', 'ingredients', 'steps', 'step_ingredients', 'equipment', 'nutrition'],
  },
}

const system = (lang: string) => `You turn recipes into clean, structured data for a cooking app.
Keep the original recipe; don't invent ingredients or steps. Fix obvious OCR mistakes in photos.
Write ingredients and steps in ${lang === 'pl' ? 'Polish' : 'British English'} (translate if needed). Use metric units.
Split long method paragraphs into separate short steps. List equipment that's needed (pans, trays, blender...).
If nutrition isn't given, estimate it per serving from the ingredients.
For each step, work out which ingredients it uses, including ones it only implies: "the dry ingredients" means the flour, sugar, baking powder and so on; "the marinade" means what went into the marinade; "season" means salt and pepper. Each ingredient is usually used in at least one step.`

const TRANSLATE_TOOL = {
  name: 'save_translation',
  description: 'Save the translated recipe text.',
  input_schema: {
    type: 'object',
    properties: {
      title: { type: 'string' },
      ingredients: { type: 'array', items: { type: 'string' }, description: 'same number and order as the input' },
      steps: { type: 'array', items: { type: 'string' }, description: 'same number and order as the input' },
      equipment: { type: 'array', items: { type: 'string' }, description: 'same number and order as the input' },
    },
    required: ['title', 'ingredients', 'steps', 'equipment'],
  },
}

async function translate(input: { title?: unknown; ingredients?: unknown; steps?: unknown; equipment?: unknown }, lang: string) {
  const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x).slice(0, 600)).slice(0, 80) : [])
  const src = { title: String(input.title ?? '').slice(0, 200), ingredients: list(input.ingredients), steps: list(input.steps), equipment: list(input.equipment) }
  const target = lang === 'pl' ? 'Polish' : 'British English'
  const r = await askClaude<{ title: string; ingredients: string[]; steps: string[]; equipment: string[] }>({
    system: `You translate recipes for a cooking app into natural, friendly ${target}, the way a home cook would write it. Translate every line; keep the same number of lines in the same order. Ingredient lines are ingredient names with any preparation notes (no amounts): translate them as names, e.g. "garlic cloves, crushed". Keep numbers, temperatures and times exactly. Use ingredient names people in ${lang === 'pl' ? 'Poland' : 'the UK'} would find in shops.`,
    content: [{ type: 'text', text: JSON.stringify(src) }],
    tool: TRANSLATE_TOOL,
    maxTokens: 4000,
  })
  const same = (a: unknown, b: string[]) => Array.isArray(a) && a.length === b.length
  if (!r.title || !same(r.ingredients, src.ingredients) || !same(r.steps, src.steps) || !same(r.equipment, src.equipment)) throw new Error('bad_translation')
  return r
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const user = await checkUser(req, 'import')
    if (!user.ok) return user.res
    const { url, image, images, text, translate: toTranslate, lang = 'en' } = await req.json()
    if (toTranslate) return json({ translation: await translate(toTranslate, lang) })
    const pics: string[] = (Array.isArray(images) ? images : image ? [image] : []).map(String).slice(0, 6)

    let content
    let photo: string | undefined
    let source: string | undefined
    if (url) {
      let target = String(url).trim()
      if (!/^https?:\/\//i.test(target)) target = 'https://' + target
      let html = await getHtml(target)
      if (isPinterest(target)) {
        const out = pinterestTarget(html)
        if (out) { target = out; html = await getHtml(out) }
      }
      source = target
      const structured = recipeFromJsonLd(html)
      photo = await imageAsDataUrl(structured?.image ?? metaContent(html, 'og:image'), target)
      content = [{ type: 'text' as const, text: structured
        ? `Structured recipe data from ${target}:\n${JSON.stringify(structured)}`
        : `Web page ${target}, title "${metaContent(html, 'og:title') ?? ''}":\n\n${pageText(html)}` }]
    } else if (pics.length) {
      content = [...pics.map(imageBlock), { type: 'text' as const, text: pics.length > 1
        ? `These ${pics.length} photos or screenshots, in order, are parts of ONE recipe (for example ingredients on one, method on the next). Read them all and combine them into a single recipe. Where they overlap, don't repeat anything.`
        : 'This is a photo or screenshot of a recipe (maybe a cookbook page). Read it.' }]
    } else if (text) {
      content = [{ type: 'text' as const, text: String(text).slice(0, 14000) }]
    } else {
      return json({ error: 'nothing_to_import' }, 400)
    }

    const r = await askClaude<Record<string, unknown> & { found: boolean }>({ system: system(lang), content, tool: TOOL })
    if (!r.found) return json({ error: 'no_recipe' }, 422)
    // Which ingredients each step uses, by name (positions are checked, anything out of range is dropped)
    const ings = Array.isArray(r.ingredients) ? (r.ingredients as string[]) : []
    const steps = Array.isArray(r.steps) ? (r.steps as string[]) : []
    const map = Array.isArray(r.step_ingredients) ? (r.step_ingredients as unknown[]) : []
    const stepIngredients = steps.map((_, i) => (Array.isArray(map[i]) ? (map[i] as unknown[]) : []).filter((n): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < ings.length))
    delete r.step_ingredients
    return json({ recipe: { ...r, stepIngredients, photo, source } })
  } catch (e) {
    const msg = String((e as Error).message ?? e)
    console.error(msg)
    if (msg === 'no_api_key') return json({ error: 'not_set_up' }, 500)
    if (msg.startsWith('page_') || msg.includes('timed out') || msg.includes('abort')) return json({ error: 'page_unreachable' }, 502)
    return json({ error: 'failed' }, 500)
  }
})
