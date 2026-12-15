import { useState, useEffect, useMemo } from 'react'
import type { Technique } from '../../types/annotations'
import type { CustomTechnique } from '../../types/library'
import { isCustomTechnique } from '../../types/library'
import { useCustomTechniques } from '../../hooks/useCustomTechniques'
import { CustomTechniqueEditor } from './CustomTechniqueEditor'

interface TechniqueLibraryProps {
  onClose: () => void
}

export function TechniqueLibrary({ onClose }: TechniqueLibraryProps) {
  const { getAllTechniques, addCustomTechnique, updateCustomTechnique, deleteCustomTechnique } = useCustomTechniques()
  const [searchQuery, setSearchQuery] = useState('')
  const [filterTactic, setFilterTactic] = useState('all')
  const [editingTechnique, setEditingTechnique] = useState<CustomTechnique | null>(null)
  const [showEditor, setShowEditor] = useState(false)
  const [builtInTechniques, setBuiltInTechniques] = useState<Technique[]>([])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  useEffect(() => {
    import('../../data/techniques.json').then(module => {
      setBuiltInTechniques(module.default as Technique[])
    })
  }, [])

  const allTechniques = useMemo(
    () => getAllTechniques(builtInTechniques),
    [getAllTechniques, builtInTechniques]
  )

  const allTactics = useMemo(() => {
    const tactics = new Set<string>()
    allTechniques.forEach(technique => tactics.add(technique.tactic))
    return Array.from(tactics).sort()
  }, [allTechniques])

  const filteredTechniques = useMemo(() => {
    let filtered = allTechniques
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim()
      filtered = filtered.filter(technique =>
        technique.name.toLowerCase().includes(query) ||
        technique.id.toLowerCase().includes(query) ||
        technique.description.toLowerCase().includes(query)
      )
    }
    if (filterTactic !== 'all') {
      filtered = filtered.filter(technique => technique.tactic === filterTactic)
    }
    return filtered
  }, [allTechniques, searchQuery, filterTactic])

  const customTechniques = filteredTechniques.filter(isCustomTechnique)
  const builtInFiltered = filteredTechniques.filter(technique => !isCustomTechnique(technique))

  const handleDelete = (technique: CustomTechnique) => {
    if (window.confirm(`Delete custom technique "${technique.name}"? This action cannot be undone.`)) {
      deleteCustomTechnique(technique.id)
    }
  }

  const handleSave = (techniqueData: Omit<CustomTechnique, 'id' | 'isCustom' | 'createdAt'>) => {
    if (editingTechnique) {
      updateCustomTechnique(editingTechnique.id, techniqueData)
    } else {
      addCustomTechnique(techniqueData)
    }
    setShowEditor(false)
    setEditingTechnique(null)
  }

  const renderCard = (technique: Technique | CustomTechnique) => {
    const custom = isCustomTechnique(technique)
    return (
      <div className="tech-card" key={technique.id}>
        <div className="tech-card-head">
          <div>
            <div className="tech-id">
              {technique.id}
              {custom && <span className="custom-flag">custom</span>}
            </div>
            <div className="tech-tactic">{technique.tactic}</div>
            <div className="tech-name">{technique.name}</div>
            <div className="tech-desc">{technique.description}</div>
          </div>
          <div className="row-actions">
            {custom ? (
              <>
                <button type="button" className="btn btn-sm" onClick={() => { setEditingTechnique(technique); setShowEditor(true) }}>Edit</button>
                <button type="button" className="btn btn-sm btn-danger" onClick={() => handleDelete(technique)}>Delete</button>
              </>
            ) : (
              technique.url && (
                <button type="button" className="btn btn-sm" onClick={() => window.open(technique.url, '_blank')}>View</button>
              )
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal modal-xl" role="dialog" aria-label="Technique library">
        <div className="modal-head">
          <h2>Technique library</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M3 3l8 8M11 3l-8 8" /></svg>
          </button>
        </div>
        <div className="tech-filters">
          <label className="search">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="6" cy="6" r="4.2" /><path d="M9.2 9.2 12.5 12.5" strokeLinecap="round" /></svg>
            <input
              type="text"
              placeholder="Search techniques..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
          </label>
          <select className="select" value={filterTactic} onChange={e => setFilterTactic(e.target.value)} aria-label="Filter by tactic">
            <option value="all">All tactics</option>
            {allTactics.map(tactic => <option key={tactic} value={tactic}>{tactic}</option>)}
          </select>
          <button type="button" className="btn btn-dark" onClick={() => { setEditingTechnique(null); setShowEditor(true) }}>
            New technique
          </button>
        </div>
        <div className="modal-body">
          {customTechniques.length > 0 && (
            <div className="tech-group">
              <h3 className="tech-section-title">Custom techniques <span className="label-mono">{customTechniques.length}</span></h3>
              {customTechniques.map(renderCard)}
            </div>
          )}
          <div className="tech-group">
            <h3 className="tech-section-title">Built-in techniques <span className="label-mono">{builtInFiltered.length}</span></h3>
            {builtInFiltered.length > 0 ? (
              builtInFiltered.map(renderCard)
            ) : (
              <div className="empty-state">No built-in techniques match your search.</div>
            )}
          </div>
          {filteredTechniques.length === 0 && (
            <div className="empty-state">
              <div className="empty-state-title">No techniques found</div>
              <div className="empty-state-sub">Try adjusting your search or tactic filter.</div>
            </div>
          )}
        </div>
      </div>
      {showEditor && (
        <CustomTechniqueEditor
          isOpen={showEditor}
          onClose={() => { setShowEditor(false); setEditingTechnique(null) }}
          onSave={handleSave}
          editTechnique={editingTechnique || undefined}
          existingIds={Object.keys(customTechniques)}
        />
      )}
    </div>
  )
}
