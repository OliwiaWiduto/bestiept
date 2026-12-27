import { supabase } from './supabase'
import { aiAllowed } from './aiConsent'
import type { Macros, RecipeText } from '../types'

/** AI features run as Supabase Edge Functions (supabase/functions). They need ai.sql and an Anthropic API key. */

export type RecipeDraft = {
  title: string; category: 'breakfast' | 'lunch' | 'dinner' | 'snack'; servings: number; minutes?: number
  ingredients: string[]; equipment: string[]; steps: string[]; nutrition: Macros; photo?: string; source?: string
  /** Per step, the positions of the ingredients it uses (older versions of the import don't send it) */
  stepIngredients?: number[][]
}
export type ScannedItem = { name: string; grams: number; per100: Macros; search?: string }
export type AiError = 'not_set_up' | 'daily_limit' | 'no_recipe' | 'no_food' | 'page_unreachable' | 'offline' | 'failed' | 'signed_out' | 'no_consent'

async function call<T>(fn: string, body: object): Promise<{ data?: T; error?: AiError }> {
  if (!navigator.onLine) return { error: 'offline' }
  const { data, error } = await supabase.functions.invoke(fn, { body })
  if (!error) return { data: data as T }
  // Function not deployed yet -> 404 with no JSON body
  const ctx = (error as { context?: Response }).context
  // Not deployed: the browser blocks the 404 (no CORS headers), so there's no Response at all
  if (!(ctx instanceof Response) || ctx.status === 404) return { error: 'not_set_up' }
  try {
    const b = await ctx.json()
    if (typeof b?.error === 'string') return { error: b.error as AiError }
  } catch { /* not JSON */ }
  return { error: 'failed' }
}

/** Her own photos and words: the iPhone app asks her first (see aiConsent.ts). */
const asked = async <T>(fn: string, body: object): Promise<{ data?: T; error?: AiError }> => ((await aiAllowed()) ? call<T>(fn, body) : { error: 'no_consent' })

export const importRecipe = (input: { url?: string; image?: string; images?: string[]; text?: string }, lang: string) =>
  asked<{ recipe: RecipeDraft }>('import-recipe', { ...input, lang })

export const translateRecipe = (recipe: RecipeText, lang: string) =>
  call<{ translation: RecipeText }>('import-recipe', { translate: recipe, lang })

export const scanMeal = (image: string, lang: string) =>
  asked<{ meal: { name: string; items: ScannedItem[] } }>('scan-meal', { image, lang })

export const scanMealText = (text: string, lang: string) =>
  asked<{ meal: { name: string; items: ScannedItem[] } }>('scan-meal', { text, lang })

/** A recipe's ingredient list our food data doesn't know (just food names, nothing about her). */
export const estimateIngredients = (text: string, lang: string) =>
  call<{ meal: { name: string; items: ScannedItem[] } }>('scan-meal', { text, lang })
