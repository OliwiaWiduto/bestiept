import type { Lang, Recipe } from '../types'

const PL_HINT = /[ąćęłńóśźż]|\b(i|w|na|do|z|oraz|minut|łyżk|szklank|dodaj|wymieszaj|pokrój|gotuj)\b/i
const EN_HINT = /\b(the|and|with|add|mix|stir|until|minutes|bake|serve|into|chopped|sliced|fry|boil|heat|pour|top|season)\b/i
/** Guess the language from the words, or null when it's not clear. `sure`: clear enough to overrule a stored language. */
export function guessLang(r: Pick<Recipe, 'title' | 'steps' | 'ingredients'>): { lang: Lang; sure: boolean } | null {
  const text = [r.title, ...r.steps, ...r.ingredients.map((i) => i.name)].join(' ')
  const pl = (text.match(new RegExp(PL_HINT.source, 'gi')) ?? []).length
  const en = (text.match(new RegExp(EN_HINT.source, 'gi')) ?? []).length
  if (pl >= 3 && pl > en) return { lang: 'pl', sure: en === 0 || pl >= en * 3 }
  if (en >= 3 && en > pl) return { lang: 'en', sure: pl === 0 || en >= pl * 3 }
  return null
}

