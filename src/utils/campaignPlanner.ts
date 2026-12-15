/**
 * Campaign planner
 *
 * Builds a varied, scheduled campaign from the built-in phish library.
 * Selection balances difficulty, techniques, persuasion principles, and tags
 * so consecutive emails don't repeat the same lesson.
 */

import type { CampaignPhish } from '../types/campaign'
import type { DifficultyLevel } from '../types/scoring'
import type { LibraryPhish } from '../types/library'

export interface PlannerOptions {
  /** Number of phishes to include */
  count: number
  /** First send date, YYYY-MM-DD */
  startDate: string
  /** Calendar days between sends (weekends are skipped) */
  spacingDays: number
  /** Seed for tie-breaking; change to shuffle the pick order */
  seed?: number
}

const DIFFICULTY_ORDER: DifficultyLevel[] = ['easy', 'moderate', 'hard']

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function parseIsoDate(value: string): Date {
  return new Date(`${value}T12:00:00`)
}

export function formatIsoDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Roll a date forward to Monday when it falls on a weekend */
function rollToWeekday(date: Date): void {
  const day = date.getDay()
  if (day === 6) date.setDate(date.getDate() + 2)
  else if (day === 0) date.setDate(date.getDate() + 1)
}

/** Today's local date as YYYY-MM-DD */
export function getTodayIsoDate(): string {
  return formatIsoDate(new Date())
}

/** Upcoming Monday as YYYY-MM-DD (strictly after today when today is Monday) */
export function getNextMondayIsoDate(): string {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  const untilMonday = (8 - date.getDay()) % 7 || 7
  date.setDate(date.getDate() + untilMonday)
  return formatIsoDate(date)
}

/**
 * Choose difficulty labels for each slot, proportionally to what the library
 * offers, interleaved so no bucket appears in a long run.
 */
function buildDifficultySlots(available: Record<DifficultyLevel, number>, count: number): DifficultyLevel[] {
  const total = DIFFICULTY_ORDER.reduce((sum, level) => sum + available[level], 0)
  if (total === 0 || count <= 0) return []

  const quotas: Record<DifficultyLevel, number> = { easy: 0, moderate: 0, hard: 0 }
  const remainders: { level: DifficultyLevel; remainder: number }[] = []

  for (const level of DIFFICULTY_ORDER) {
    const exact = (count * available[level]) / total
    quotas[level] = Math.min(available[level], Math.floor(exact))
    remainders.push({ level, remainder: exact - Math.floor(exact) })
  }

  let assigned = quotas.easy + quotas.moderate + quotas.hard
  remainders.sort((a, b) => b.remainder - a.remainder)
  let index = 0
  while (assigned < count) {
    const candidate = remainders[index % remainders.length].level
    if (quotas[candidate] < available[candidate]) {
      quotas[candidate] += 1
      assigned += 1
    }
    index += 1
    if (index > remainders.length * count + 3) break
  }

  const slots: DifficultyLevel[] = []
  const left = { ...quotas }
  for (let slot = 0; slot < count; slot++) {
    let best: DifficultyLevel | null = null
    for (const level of DIFFICULTY_ORDER) {
      if (left[level] <= 0) continue
      if (best === null || left[level] > left[best]) best = level
    }
    if (best === null) break
    slots.push(best)
    left[best] -= 1
  }
  return slots
}

function techniqueIds(phish: LibraryPhish): Set<string> {
  const ids = new Set<string>()
  for (const annotation of Object.values(phish.annotations)) {
    if (annotation.techniqueId) ids.add(annotation.techniqueId)
  }
  return ids
}

function persuasionIds(phish: LibraryPhish): Set<string> {
  const ids = new Set<string>()
  for (const annotation of Object.values(phish.annotations)) {
    if (annotation.persuasionPrincipleId) ids.add(annotation.persuasionPrincipleId)
  }
  return ids
}

function overlapCost(candidate: LibraryPhish, selected: LibraryPhish[]): number {
  const candidateTechniques = techniqueIds(candidate)
  const candidatePersuasion = persuasionIds(candidate)
  const candidateTags = new Set(candidate.tags)
  let cost = 0
  for (const chosen of selected) {
    for (const technique of techniqueIds(chosen)) {
      if (candidateTechniques.has(technique)) cost += 3
    }
    for (const principle of persuasionIds(chosen)) {
      if (candidatePersuasion.has(principle)) cost += 1
    }
    for (const tag of chosen.tags) {
      if (candidateTags.has(tag)) cost += 1.5
    }
  }
  return cost
}

/**
 * Pick and schedule a varied set of phishes from the library.
 *
 * Difficulty is balanced against library availability, then each slot picks
 * the remaining phish of that difficulty with the least overlap in techniques,
 * persuasion principles, and tags against already-picked phishes.
 */
export function planCampaign(
  library: LibraryPhish[],
  options: PlannerOptions,
  getDifficulty: (phish: LibraryPhish) => DifficultyLevel
): CampaignPhish[] {
  const count = Math.max(0, Math.min(options.count, library.length))
  if (count === 0) return []

  const random = mulberry32(options.seed ?? 1)
  const unselected = new Set(library)
  const available: Record<DifficultyLevel, number> = { easy: 0, moderate: 0, hard: 0 }
  for (const phish of library) available[getDifficulty(phish)] += 1

  const slots = buildDifficultySlots(available, count)
  const selected: LibraryPhish[] = []

  for (const wanted of slots) {
    let pool = [...unselected].filter(phish => getDifficulty(phish) === wanted)
    if (pool.length === 0) pool = [...unselected]
    if (pool.length === 0) break

    let best = pool[0]
    let bestScore = Infinity
    for (const candidate of pool) {
      const cost = overlapCost(candidate, selected) + random() * 0.25
      if (cost < bestScore) {
        bestScore = cost
        best = candidate
      }
    }
    unselected.delete(best)
    selected.push(best)
  }

  // Schedule selected phishes on weekdays, spaced apart
  const start = parseIsoDate(options.startDate || getNextMondayIsoDate())
  if (Number.isNaN(start.getTime())) return []
  const spacing = Math.max(1, Math.round(options.spacingDays))
  let cursor = new Date(start)
  return selected.map(phish => {
    const date = new Date(cursor)
    rollToWeekday(date)
    // Advance from the actual send date so weekend rollover never collapses
    // two sends closer than the requested spacing.
    cursor = new Date(date)
    cursor.setDate(cursor.getDate() + spacing)
    const annotations: CampaignPhish['annotations'] = {}
    for (const [lureId, annotation] of Object.entries(phish.annotations)) {
      annotations[lureId] = { ...annotation }
    }
    const campaignPhish: CampaignPhish = {
      id: phish.id,
      metadata: { ...phish.metadata },
      htmlSource: phish.htmlSource,
      annotations,
      scoring: { ...phish.scoring },
      inputMode: phish.inputMode,
      scheduledDate: formatIsoDate(date),
    }
    return campaignPhish
  })
}
