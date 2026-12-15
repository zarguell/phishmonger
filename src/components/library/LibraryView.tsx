import { useMemo, useState } from 'react'
import type { LibraryPhish } from '../../types/library'
import type { DifficultyLevel } from '../../types/scoring'
import {
  LIBRARY_PHISHES,
  getLibraryDifficulty,
  getLibraryExcerpt,
  getLibraryTechniqueIds,
  getLibraryPersuasionIds,
} from '../../utils/library'
import { getDifficultyBadge } from '../../utils/scoring'
import techniquesData from '../../data/techniques.json'
import persuasionData from '../../data/persuasion.json'
import type { Technique, PersuasionPrinciple } from '../../types/annotations'

interface LibraryViewProps {
  onUsePhish: (phish: LibraryPhish) => void
  onPlanCampaign: () => void
}

const TECHNIQUES = techniquesData as Technique[]
const PERSUASION = persuasionData as PersuasionPrinciple[]

const TECHNIQUE_NAMES = new Map(TECHNIQUES.map(t => [t.id, t.name]))
const PERSUASION_NAMES = new Map(PERSUASION.map(p => [p.id, p.name]))

const DIFFICULTY_LABELS: Record<DifficultyLevel, string> = {
  easy: 'Least difficult',
  moderate: 'Moderately difficult',
  hard: 'Very difficult',
}

export function LibraryView({ onUsePhish, onPlanCampaign }: LibraryViewProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | DifficultyLevel>('all')
  const [tagFilter, setTagFilter] = useState('all')

  const allTags = useMemo(() => {
    const tags = new Set<string>()
    LIBRARY_PHISHES.forEach(phish => phish.tags.forEach(tag => tags.add(tag)))
    return [...tags].sort()
  }, [])

  const filtered = useMemo(() => {
    const query = searchQuery.toLowerCase().trim()
    return LIBRARY_PHISHES.filter(phish => {
      if (difficultyFilter !== 'all' && getLibraryDifficulty(phish) !== difficultyFilter) return false
      if (tagFilter !== 'all' && !phish.tags.includes(tagFilter)) return false
      if (!query) return true
      const techniqueNames = getLibraryTechniqueIds(phish)
        .map(id => `${id} ${TECHNIQUE_NAMES.get(id) ?? ''}`)
        .join(' ')
      return (
        phish.metadata.title.toLowerCase().includes(query) ||
        phish.tags.some(tag => tag.includes(query)) ||
        getLibraryExcerpt(phish, 1000).toLowerCase().includes(query) ||
        techniqueNames.toLowerCase().includes(query)
      )
    })
  }, [searchQuery, difficultyFilter, tagFilter])

  return (
    <div className="campaigns-wrap library-wrap">
      <div className="campaigns-head">
        <div>
          <h1>Phish library</h1>
          <p>
            Free training phishes, MIT licensed. Open one in the editor, or plan a varied campaign from the collection.
          </p>
        </div>
        <div className="campaigns-head-actions">
          <button type="button" className="btn btn-dark" onClick={onPlanCampaign}>
            Plan campaign
          </button>
        </div>
      </div>

      <div className="campaigns-bar">
        <label className="search">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="6" cy="6" r="4.2" /><path d="M9.2 9.2 12.5 12.5" strokeLinecap="round" /></svg>
          <input
            type="text"
            placeholder="Search by title, technique, tag, or text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </label>
        <select
          className="select library-filter"
          aria-label="Filter by difficulty"
          value={difficultyFilter}
          onChange={(e) => setDifficultyFilter(e.target.value as 'all' | DifficultyLevel)}
        >
          <option value="all">All difficulties</option>
          <option value="easy">Least difficult</option>
          <option value="moderate">Moderately difficult</option>
          <option value="hard">Very difficult</option>
        </select>
        <select
          className="select library-filter"
          aria-label="Filter by tag"
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value)}
        >
          <option value="all">All tags</option>
          {allTags.map(tag => (
            <option key={tag} value={tag}>{tag}</option>
          ))}
        </select>
        <span className="campaigns-count">
          {filtered.length} OF {LIBRARY_PHISHES.length} PHISH{LIBRARY_PHISHES.length === 1 ? '' : 'ES'}
        </span>
      </div>

      {filtered.length > 0 ? (
        <div className="library-grid">
          {filtered.map(phish => {
            const difficulty = getLibraryDifficulty(phish)
            const badge = getDifficultyBadge(difficulty)
            const techniqueIds = getLibraryTechniqueIds(phish)
            const persuasionIds = getLibraryPersuasionIds(phish)
            return (
              <article className="lib-card" key={phish.id}>
                <div className="lib-card-head">
                  <div className="lib-card-title">{phish.metadata.title}</div>
                  <span
                    className="lib-diff"
                    style={{ color: badge.color, borderColor: badge.color }}
                    title={`NIST Phish Scale: ${DIFFICULTY_LABELS[difficulty]}`}
                  >
                    {badge.letter}
                  </span>
                </div>
                <p className="lib-card-excerpt">{getLibraryExcerpt(phish)}</p>
                <div className="lib-card-tags">
                  {phish.tags.map(tag => (
                    <span className="camp-chip" key={tag}>{tag}</span>
                  ))}
                </div>
                <div className="lib-card-meta">
                  {techniqueIds.map(id => (
                    <span className="lib-meta-line" key={id}>
                      <span className="lib-meta-id">{id}</span> {TECHNIQUE_NAMES.get(id) ?? 'Unknown technique'}
                    </span>
                  ))}
                  {persuasionIds.map(id => (
                    <span className="lib-meta-line" key={id}>
                      <span className="lib-meta-id">{id}</span> {PERSUASION_NAMES.get(id) ?? 'Unknown principle'}
                    </span>
                  ))}
                </div>
                <div className="lib-card-foot">
                  <span className="lib-license">MIT</span>
                  <button type="button" className="btn btn-sm btn-dark" onClick={() => onUsePhish(phish)}>
                    Open in editor
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="empty-state">
          <div className="empty-state-title">No phishes match</div>
          <div className="empty-state-sub">Try a different search or clear the filters.</div>
        </div>
      )}
    </div>
  )
}
