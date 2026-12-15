/**
 * Built-in phish library loader
 *
 * Phishes live as one JSON file each in src/data/library/. Vite bundles every
 * file matched by the glob, so contributing a phish is adding a file.
 */

import type { LibraryPhish } from '../types/library'
import type { DifficultyLevel } from '../types/scoring'
import { calculateDifficulty } from './scoring'

const libraryModules = import.meta.glob('../data/library/*.json', {
  eager: true,
  import: 'default',
})

function hasLibraryPhishShape(value: unknown): value is LibraryPhish {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Partial<LibraryPhish>
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.htmlSource === 'string' &&
    typeof candidate.inputMode === 'string' &&
    typeof candidate.metadata === 'object' && candidate.metadata !== null &&
    typeof candidate.metadata.title === 'string' &&
    typeof candidate.annotations === 'object' && candidate.annotations !== null &&
    typeof candidate.scoring === 'object' && candidate.scoring !== null &&
    Array.isArray(candidate.tags) &&
    typeof candidate.license === 'string'
  )
}

const phishes: LibraryPhish[] = Object.values(libraryModules)
  .filter(hasLibraryPhishShape)
  .sort((a, b) => a.id.localeCompare(b.id))

export const LIBRARY_PHISHES: LibraryPhish[] = phishes

/** Difficulty bucket derived from the phish's NIST Phish Scale scoring */
export function getLibraryDifficulty(phish: LibraryPhish): DifficultyLevel {
  return calculateDifficulty(phish.scoring)
}

/** Technique ids referenced by a phish's annotations */
export function getLibraryTechniqueIds(phish: LibraryPhish): string[] {
  const ids = new Set<string>()
  for (const annotation of Object.values(phish.annotations)) {
    if (annotation.techniqueId) ids.add(annotation.techniqueId)
  }
  return [...ids]
}

/** Persuasion principle ids referenced by a phish's annotations */
export function getLibraryPersuasionIds(phish: LibraryPhish): string[] {
  const ids = new Set<string>()
  for (const annotation of Object.values(phish.annotations)) {
    if (annotation.persuasionPrincipleId) ids.add(annotation.persuasionPrincipleId)
  }
  return [...ids]
}

/** Plain-text excerpt of the email body for cards and previews */
export function getLibraryExcerpt(phish: LibraryPhish, maxLength = 160): string {
  const text = phish.htmlSource.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trimEnd()}…` : text
}
