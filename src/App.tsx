import { useState, useEffect, useMemo, useCallback } from 'react'
import { useHotkeys } from 'react-hotkeys-hook'
import { HTMLInput } from './components/HTMLInput'
import { Editor } from './components/Editor'
import type { InputMode } from './types/phish'
import { EmailPreview } from './components/EmailPreview'
import { LureInspector } from './components/LureInspector'
import { NistScorePanel } from './components/ScoringPanel'
import { ProjectSettingsModal } from './components/ProjectSettings'
import { EmailFontPicker } from './components/EmailFontPicker'
import { TechniqueLibrary } from './components/library/TechniqueLibrary'
import { SlidePreviewView } from './components/preview/SlidePreviewView'
import { useUndoRedo } from './hooks/useUndoRedo'
import { useCustomTechniques } from './hooks/useCustomTechniques'
import { useCampaigns } from './hooks/useCampaigns'
import KeyboardShortcutHelp from './components/shortcuts/KeyboardShortcutHelp'
import { CampaignManager } from './components/campaign/CampaignManager'
import { LibraryView } from './components/library/LibraryView'
import { CampaignPlannerModal } from './components/library/CampaignPlannerModal'
import type { LibraryPhish } from './types/library'
import { CampaignEditor } from './components/campaign/CampaignEditor'
import { CampaignCarouselModal } from './components/campaign/CampaignCarouselModal'
import PhishImportModal from './components/import/PhishImportModal'
import { CampaignImportModal } from './components/import/CampaignImportModal'
import type { Annotation } from './types/annotations'
import type { ScoringData } from './types/scoring'
import type { ProjectMetadata } from './types/project'
import type { Campaign, CampaignPhish } from './types/campaign'
import type { Phish } from './types/phish'
import type { AspectRatio, LayoutTemplate } from './types/visualizer'
import { DEFAULT_EMAIL_FONT } from './utils/fonts'
import { getOrderedAnnotationIds } from './utils/lures'
import {
  loadAnnotations,
  saveAnnotations,
  loadScoring,
  saveScoring,
  loadPhishMetadata,
  savePhishMetadata,
  exportProjectJSON,
  downloadProjectJSON,
} from './utils/storage'
import type { ProjectJSON } from './utils/storage'
import { initializeSchema } from './utils/schemaVersion'
import { getStoragePercentage, isStorageNearQuota } from './utils/storageQuota'
import { SAMPLE_CAMPAIGN } from './data/sampleCampaign'
import './index.css'

const STORAGE_KEY = 'phishmonger-html-source'
const MODE_KEY = 'phishmonger-input-mode'
const ARROW_STYLE_KEY = 'phishmonger-arrow-style'
const LAYOUT_TEMPLATE_KEY = 'phishmonger-layout-template'
const SHOW_TAGS_KEY = 'phishmonger-show-tags'
const SHOW_BADGE_KEY = 'phishmonger-show-badge'
const ASPECT_RATIO_KEY = 'phishmonger-aspect-ratio'

type WorkspaceView = 'editor' | 'slide' | 'campaigns' | 'library'

function readCreatedAt(value: unknown): number {
  if (value && typeof value === 'object' && 'createdAt' in value && typeof value.createdAt === 'string') {
    return new Date(value.createdAt).getTime()
  }
  return 0
}

function mergeCustomTechniques(
  existing: Record<string, unknown>,
  imported: Record<string, unknown>
): Record<string, unknown> {
  const merged = { ...existing }
  for (const [id, importedTechnique] of Object.entries(imported)) {
    if (!merged[id]) {
      merged[id] = importedTechnique
    } else if (readCreatedAt(importedTechnique) > readCreatedAt(merged[id])) {
      merged[id] = importedTechnique
    }
  }
  return merged
}

function App() {
  useEffect(() => {
    initializeSchema()
  }, [])

  const [storagePercent, setStoragePercent] = useState(0)
  useEffect(() => {
    const updateStorage = () => setStoragePercent(getStoragePercentage())
    updateStorage()
    window.addEventListener('storage', updateStorage)
    return () => window.removeEventListener('storage', updateStorage)
  }, [])

  const [inputMode, setInputMode] = useState<InputMode>(() => {
    const savedMode = localStorage.getItem(MODE_KEY) as InputMode | null
    return savedMode === 'richtext' ? 'richtext' : 'html'
  })
  const [htmlSource, setHtmlSource] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved || '<p>Start typing your phishing email here...</p>'
  })
  const {
    state: annotations,
    setState: setAnnotations,
    undo: undoAnnotations,
    redo: redoAnnotations,
    canUndo: canUndoAnnotations,
    canRedo: canRedoAnnotations,
  } = useUndoRedo<Record<string, Annotation>>(loadAnnotations())
  const [scoring, setScoring] = useState<ScoringData>(() => loadScoring())
  const [metadata, setMetadata] = useState<ProjectMetadata>(() => loadPhishMetadata())

  const { customTechniques } = useCustomTechniques()
  const { campaigns, addCampaign, updateCampaign, deleteCampaign, updatePhishInCampaign } = useCampaigns()

  const [view, setView] = useState<WorkspaceView>('editor')
  const [selectedLureId, setSelectedLureId] = useState<string | null>(null)
  const [editingCampaign, setEditingCampaign] = useState<Campaign | undefined>(undefined)
  const [carouselCampaign, setCarouselCampaign] = useState<Campaign | undefined>(undefined)
  const [editingCampaignPhish, setEditingCampaignPhish] = useState<{ campaignId: string; phishId: string } | undefined>(undefined)

  const [layoutTemplate, setLayoutTemplate] = useState<LayoutTemplate>(() => {
    const saved = localStorage.getItem(LAYOUT_TEMPLATE_KEY) as LayoutTemplate | null
    return saved || 'balanced'
  })
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(() => {
    const saved = localStorage.getItem(ASPECT_RATIO_KEY) as AspectRatio | null
    return saved || '16:9'
  })
  const [showTags, setShowTags] = useState(() => {
    const saved = localStorage.getItem(SHOW_TAGS_KEY)
    return saved === null ? true : saved === 'true'
  })
  const [showBadge, setShowBadge] = useState(() => {
    const saved = localStorage.getItem(SHOW_BADGE_KEY)
    return saved === null ? true : saved === 'true'
  })
  const [arrowStyle, setArrowStyle] = useState(() => localStorage.getItem(ARROW_STYLE_KEY) || 'classic')

  const [showSettings, setShowSettings] = useState(false)
  const [showShortcutHelp, setShowShortcutHelp] = useState(false)
  const [showTechniqueLibrary, setShowTechniqueLibrary] = useState(false)
  const [showPhishImportModal, setShowPhishImportModal] = useState(false)
  const [showCampaignImportModal, setShowCampaignImportModal] = useState(false)
  const [showPlannerModal, setShowPlannerModal] = useState(false)


  /* ---- persistence ---- */
  useEffect(() => { localStorage.setItem(STORAGE_KEY, htmlSource) }, [htmlSource])
  useEffect(() => { localStorage.setItem(MODE_KEY, inputMode) }, [inputMode])
  useEffect(() => { localStorage.setItem(ARROW_STYLE_KEY, arrowStyle) }, [arrowStyle])
  useEffect(() => { localStorage.setItem(LAYOUT_TEMPLATE_KEY, layoutTemplate) }, [layoutTemplate])
  useEffect(() => { localStorage.setItem(ASPECT_RATIO_KEY, aspectRatio) }, [aspectRatio])
  useEffect(() => { localStorage.setItem(SHOW_TAGS_KEY, String(showTags)) }, [showTags])
  useEffect(() => { localStorage.setItem(SHOW_BADGE_KEY, String(showBadge)) }, [showBadge])
  useEffect(() => { saveAnnotations(annotations) }, [annotations])
  useEffect(() => { saveScoring(scoring) }, [scoring])
  useEffect(() => { savePhishMetadata(metadata) }, [metadata])

  /* ---- current phish for campaign integration ---- */
  const currentPhish = useMemo<Phish>(() => {
    let phishId = localStorage.getItem('phishmonger-phish-id')
    if (!phishId) {
      phishId = crypto.randomUUID()
      localStorage.setItem('phishmonger-phish-id', phishId)
    }
    return { id: phishId, metadata, htmlSource, annotations, scoring, inputMode }
  }, [metadata, htmlSource, annotations, scoring, inputMode])

  /* ---- keyboard shortcuts ---- */
  useHotkeys('ctrl+z, cmd+z', (e) => {
    e.preventDefault()
    undoAnnotations()
  }, { enableOnFormTags: false }, [undoAnnotations])

  useHotkeys('ctrl+shift+z, ctrl+y, cmd+shift+z', (e) => {
    e.preventDefault()
    redoAnnotations()
  }, { enableOnFormTags: false }, [redoAnnotations])

  useHotkeys('f1', (e) => {
    e.preventDefault()
    setShowShortcutHelp(true)
  }, { enableOnFormTags: true }, [])

  /* ---- mutations ---- */
  const updateAnnotation = (lureId: string, updates: Partial<Annotation>) => {
    setAnnotations(prev => {
      const existing = prev[lureId]
      const base: Annotation = existing || {
        lureId,
        explanation: '',
        createdAt: new Date().toISOString(),
      }
      return {
        ...prev,
        [lureId]: {
          ...base,
          ...updates,
          lureId,
        },
      }
    })
  }

  const updateScoring = (updates: Partial<ScoringData>) => {
    setScoring(prev => ({ ...prev, ...updates }))
  }

  const handleUpdateMetadata = (updates: Partial<ProjectMetadata>) => {
    setMetadata(prev => ({ ...prev, ...updates }))
  }

  const handleSelectLure = useCallback((lureId: string | null) => {
    setSelectedLureId(lureId)
  }, [])

  const handleMarkLure = (updatedHtml: string, newLureId?: string) => {
    // Seed an empty annotation so the new lure is numbered and editable immediately.
    if (newLureId) {
      setAnnotations(prev => {
        if (prev[newLureId]) return prev
        return {
          ...prev,
          [newLureId]: { lureId: newLureId, explanation: '', createdAt: new Date().toISOString() },
        }
      })
    }
    setHtmlSource(updatedHtml)
  }

  const handleRemoveLure = (lureId: string) => {
    const parser = new DOMParser()
    const doc = parser.parseFromString(htmlSource, 'text/html')
    doc.querySelectorAll(`[data-lure-id="${lureId}"]`).forEach(el => {
      const parent = el.parentNode
      if (!parent) return
      while (el.firstChild) parent.insertBefore(el.firstChild, el)
      parent.removeChild(el)
    })
    setHtmlSource(doc.body.innerHTML)
    setAnnotations(prev => {
      const { [lureId]: _removed, ...rest } = prev
      return rest
    })
    if (selectedLureId === lureId) setSelectedLureId(null)
  }

  const handleExportJSON = () => {
    const jsonString = exportProjectJSON(metadata, htmlSource, annotations, scoring, inputMode, customTechniques)
    const filename = `${metadata.title.replace(/[^a-z0-9]/gi, '-').toLowerCase()}-${new Date().toISOString().split('T')[0]}`
    downloadProjectJSON(jsonString, filename)
  }

  const handleImportJSON = (project: ProjectJSON) => {
    setMetadata(project.metadata)
    setHtmlSource(project.htmlSource)
    setAnnotations(project.annotations)
    setScoring(project.scoring)
    setInputMode(project.inputMode)
    setSelectedLureId(null)
    if (project.customTechniques) {
      const merged = mergeCustomTechniques(customTechniques, project.customTechniques)
      try {
        localStorage.setItem('phishmonger-custom-techniques', JSON.stringify(merged))
        window.dispatchEvent(new Event('storage'))
      } catch (error) {
        console.error('Failed to merge custom techniques from imported project:', error)
      }
    }
  }

  const handlePhishImport = (project: ProjectJSON) => {
    handleImportJSON(project)
    setShowPhishImportModal(false)
  }

  const handleCampaignImport = async (campaignData: { name: string; description: string; campaignPhishes: CampaignPhish[] }) => {
    await addCampaign(campaignData)
  }

  const handleLoadSample = async () => {
    const existing = campaigns.find(c =>
      c.name === SAMPLE_CAMPAIGN.name || c.name.includes('Sample Campaign') || c.name.includes('Demo')
    )
    if (existing) {
      window.alert('Sample campaign already loaded. Edit the existing one or delete it first.')
      return
    }
    await addCampaign({
      name: SAMPLE_CAMPAIGN.name,
      description: SAMPLE_CAMPAIGN.description,
      campaignPhishes: SAMPLE_CAMPAIGN.campaignPhishes,
    })
    setShowSettings(false)
    setView('campaigns')
  }

  const handleUseLibraryPhish = (phish: LibraryPhish) => {
    setHtmlSource(phish.htmlSource)
    setAnnotations(phish.annotations)
    setScoring(phish.scoring)
    setMetadata({ ...phish.metadata, createdAt: phish.metadata.createdAt || new Date().toISOString() })
    setInputMode(phish.inputMode)
    setSelectedLureId(null)
    setEditingCampaignPhish(undefined)
    localStorage.setItem('phishmonger-phish-id', phish.id)
    setView('editor')
  }

  const handleNewPhish = () => {
    setHtmlSource('<p>Start typing your phishing email here...</p>')
    setAnnotations({})
    setScoring({ visualCues: 0, languageCues: 0, premiseAlignment: 3 })
    setMetadata({ title: 'Untitled Phish', author: '', createdAt: new Date().toISOString(), fontFamily: DEFAULT_EMAIL_FONT })
    setSelectedLureId(null)
    setEditingCampaignPhish(undefined)
    localStorage.setItem('phishmonger-phish-id', crypto.randomUUID())
    setView('editor')
  }

  const handleEditCampaign = (campaign: Campaign) => setEditingCampaign(campaign)
  const handleCloseCampaignEditor = () => setEditingCampaign(undefined)

  const handleSaveCampaign = async (campaignId: string, updates: Partial<Omit<Campaign, 'id' | 'createdAt'>>) => {
    await updateCampaign(campaignId, updates)
    setEditingCampaign(undefined)
  }

  const handleEditPhish = (campaignId: string, phish: CampaignPhish) => {
    setHtmlSource(phish.htmlSource)
    setAnnotations(phish.annotations)
    setMetadata({
      title: phish.metadata?.title || 'Untitled Phish',
      author: phish.metadata?.author || '',
      createdAt: phish.metadata?.createdAt || new Date().toISOString(),
      fontFamily: phish.metadata?.fontFamily,
    })
    if (phish.scoring) setScoring(phish.scoring)
    localStorage.setItem('phishmonger-phish-id', phish.id)
    setEditingCampaignPhish({ campaignId, phishId: phish.id })
    setEditingCampaign(undefined)
    setView('editor')
  }

  const handleSaveToCampaign = async () => {
    if (!editingCampaignPhish) return
    const { campaignId, phishId } = editingCampaignPhish
    await updatePhishInCampaign(campaignId, phishId, {
      htmlSource,
      annotations,
      metadata: {
        title: metadata.title,
        author: metadata.author,
        createdAt: metadata.createdAt,
        fontFamily: metadata.fontFamily,
      },
      scoring,
      inputMode,
    })
    setEditingCampaignPhish(undefined)
    window.alert('Saved to campaign!')
  }

  const annotationCount = getOrderedAnnotationIds(annotations).length

  return (
    <div className="app">
      {isStorageNearQuota() && (
        <div className="storage-warning">
          <strong>Storage warning:</strong> using {storagePercent.toFixed(0)}% of available storage.
          Delete old campaigns or export data to free up space.
        </div>
      )}
      <header className="appbar">
        <div className="brand"><span className="brand-mark" />PhishMonger</div>
        <div className="appbar-divider" />
        {view !== 'campaigns' ? (
          <div className="doc-title">
            <input
              value={metadata.title}
              onChange={e => handleUpdateMetadata({ title: e.target.value })}
              aria-label="Phish title"
              placeholder="Untitled Phish"
            />
          </div>
        ) : (
          <div />
        )}
        {editingCampaignPhish && (
          <span className="context-badge">Editing campaign phish</span>
        )}
        <nav className="segmented" aria-label="Workspace view">
          <button
            type="button"
            className={view === 'editor' ? 'active' : ''}
            aria-pressed={view === 'editor'}
            onClick={() => setView('editor')}
          >Editor</button>
          <button
            type="button"
            className={view === 'slide' ? 'active' : ''}
            aria-pressed={view === 'slide'}
            onClick={() => setView('slide')}
            disabled={annotationCount === 0}
            title={annotationCount === 0 ? 'Add an annotation first' : 'Open slide preview'}
          >Slide preview</button>
          <button
            type="button"
            className={view === 'campaigns' ? 'active' : ''}
            aria-pressed={view === 'campaigns'}
            onClick={() => setView('campaigns')}
          >Campaigns</button>
          <button
            type="button"
            className={view === 'library' ? 'active' : ''}
            aria-pressed={view === 'library'}
            onClick={() => setView('library')}
          >Library</button>
        </nav>
        <div className="appbar-right">
          {editingCampaignPhish && (
            <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveToCampaign}>
              Save to campaign
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            title="Undo annotation edits (⌘Z)"
            aria-label="Undo annotation edits"
            onClick={undoAnnotations}
            disabled={!canUndoAnnotations}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7a5 5 0 1 1 9.5 1.5" /><path d="M3 3v4h4" /></svg>
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Redo annotation edits (⇧⌘Z)"
            aria-label="Redo annotation edits"
            onClick={redoAnnotations}
            disabled={!canRedoAnnotations}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M13 7a5 5 0 1 0-9.5 1.5" /><path d="M13 3v4H9" /></svg>
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Phish settings"
            aria-label="Phish settings"
            onClick={() => setShowSettings(true)}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><circle cx="8" cy="8" r="2.2" /><path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6l1.4 1.4M11 11l1.4 1.4M12.4 3.6 11 5M5 11 3.6 12.4" /></svg>
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Keyboard shortcuts (F1)"
            aria-label="Keyboard shortcuts"
            onClick={() => setShowShortcutHelp(true)}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><circle cx="8" cy="8" r="6.5" /><path d="M6.2 6.2v-1.1a1.8 1.8 0 0 1 3.4-.7M6.5 8.3c0 1.2.8 1.9 1.7 1.9.8 0 1.3-.4 1.3-1 0-1.1-2.9-.5-2.9-2 0-.6.5-1.1 1.3-1.1.6 0 1.1.2 1.5.6" /></svg>
          </button>
        </div>
      </header>

      <section id="view-editor" className={`view ${view === 'editor' ? 'active' : ''}`}>
        <div className="workspace">
          <aside className="source-panel">
            <div className="panel-head">
              <div className="segmented" role="group" aria-label="Input mode">
                <button
                  type="button"
                  className={inputMode === 'html' ? 'active' : ''}
                  aria-pressed={inputMode === 'html'}
                  onClick={() => setInputMode('html')}
                >HTML</button>
                <button
                  type="button"
                  className={inputMode === 'richtext' ? 'active' : ''}
                  aria-pressed={inputMode === 'richtext'}
                  onClick={() => setInputMode('richtext')}
                >Rich text</button>
              </div>
              <span className="label-mono">Source</span>
            </div>
            {inputMode === 'html' ? (
              <HTMLInput value={htmlSource} onChange={setHtmlSource} />
            ) : (
              <Editor content={htmlSource} onUpdate={setHtmlSource} />
            )}
            <div className="source-foot">
              <span><span className="save-dot" />Saved locally</span>
              <span>{htmlSource.length} chars</span>
            </div>
          </aside>

          <main className="preview-pane">
            <EmailPreview
              htmlSource={htmlSource}
              annotations={annotations}
              selectedLureId={selectedLureId}
              onSelectLure={handleSelectLure}
              onUpdate={handleMarkLure}
              fontFamily={metadata.fontFamily}
            />
          </main>

          <aside className="inspector">
            <section className="insp-section">
              <div className="insp-head">
                <span className="label-mono">Email style</span>
              </div>
              <div className="field">
                <label htmlFor="email-font-select">Email font</label>
                <EmailFontPicker
                  value={metadata.fontFamily}
                  onChange={(fontId) => handleUpdateMetadata({ fontFamily: fontId })}
                />
                <div className="field-hint">Used in the preview, slides, and exports. Each phish keeps its own font.</div>
              </div>
            </section>
            <LureInspector
              htmlSource={htmlSource}
              annotations={annotations}
              selectedLureId={selectedLureId}
              onSelectLure={handleSelectLure}
              onUpdateAnnotation={updateAnnotation}
              onRemoveLure={handleRemoveLure}
            />
            <NistScorePanel
              scoring={scoring}
              onUpdate={updateScoring}
              showBadge={showBadge}
              onBadgeToggle={setShowBadge}
            />
          </aside>
        </div>
      </section>

      <section id="view-slide" className={`view ${view === 'slide' ? 'active' : ''}`}>
        {view === 'slide' && (
          <SlidePreviewView
            htmlSource={htmlSource}
            annotations={annotations}
            scoring={scoring}
            fontFamily={metadata.fontFamily}
            projectTitle={metadata.title}
            aspectRatio={aspectRatio}
            onAspectRatioChange={setAspectRatio}
            layoutTemplate={layoutTemplate}
            onLayoutTemplateChange={setLayoutTemplate}
            arrowStyle={arrowStyle}
            onArrowStyleChange={setArrowStyle}
            showTags={showTags}
            onShowTagsChange={setShowTags}
            showBadge={showBadge}
            onShowBadgeChange={setShowBadge}
          />
        )}
      </section>

      <section id="view-library" className={`view ${view === 'library' ? 'active' : ''}`}>
        {view === 'library' && (
          <LibraryView
            onUsePhish={handleUseLibraryPhish}
            onPlanCampaign={() => setShowPlannerModal(true)}
          />
        )}
      </section>

      <section id="view-campaigns" className={`view ${view === 'campaigns' ? 'active' : ''}`}>
        <CampaignManager
          onEditCampaign={handleEditCampaign}
          onNewPhish={handleNewPhish}
          onCarousel={(campaign) => setCarouselCampaign(campaign)}
          onImportClick={() => setShowCampaignImportModal(true)}
          campaigns={campaigns}
          addCampaign={addCampaign}
          deleteCampaign={deleteCampaign}
        />
      </section>

      <KeyboardShortcutHelp isOpen={showShortcutHelp} onClose={() => setShowShortcutHelp(false)} />
      <ProjectSettingsModal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        metadata={metadata}
        inputMode={inputMode}
        onMetadataUpdate={handleUpdateMetadata}
        onExportJSON={handleExportJSON}
        onImportClick={() => { setShowSettings(false); setShowPhishImportModal(true) }}
        onOpenTechniqueLibrary={() => { setShowSettings(false); setShowTechniqueLibrary(true) }}
        onLoadSample={handleLoadSample}
      />
      {showTechniqueLibrary && <TechniqueLibrary onClose={() => setShowTechniqueLibrary(false)} />}
      {editingCampaign && (
        <CampaignEditor
          campaign={editingCampaign}
          onClose={handleCloseCampaignEditor}
          onSave={handleSaveCampaign}
          currentProject={currentPhish}
          onEditPhish={handleEditPhish}
        />
      )}
      {carouselCampaign && (
        <CampaignCarouselModal
          isOpen
          onClose={() => setCarouselCampaign(undefined)}
          campaign={carouselCampaign}
        />
      )}
      {showPhishImportModal && (
        <PhishImportModal
          isOpen={showPhishImportModal}
          onClose={() => setShowPhishImportModal(false)}
          onImport={handlePhishImport}
        />
      )}
      {showPlannerModal && (
        <CampaignPlannerModal
          isOpen={showPlannerModal}
          onClose={() => setShowPlannerModal(false)}
          onImport={async (campaignData) => {
            await addCampaign(campaignData)
            setView('campaigns')
          }}
        />
      )}
      {showCampaignImportModal && (
        <CampaignImportModal
          isOpen={showCampaignImportModal}
          onClose={() => setShowCampaignImportModal(false)}
          onImport={handleCampaignImport}
          existingCampaigns={campaigns}
        />
      )}
    </div>
  )
}

export default App
