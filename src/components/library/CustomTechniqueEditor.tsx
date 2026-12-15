import { useState, useEffect } from 'react';
import { CustomTechnique } from '../../types/library';

interface CustomTechniqueEditorProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (technique: Omit<CustomTechnique, 'id' | 'isCustom' | 'createdAt'>) => void;
  editTechnique?: CustomTechnique;
  existingIds?: string[];
}

export function CustomTechniqueEditor({
  isOpen,
  onClose,
  onSave,
  editTechnique,
  existingIds = [],
}: CustomTechniqueEditorProps) {
  const [formData, setFormData] = useState({
    id: '',
    name: '',
    tactic: '',
    description: '',
    url: '',
    organization: '',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  // Reset form when modal opens/closes or editTechnique changes
  useEffect(() => {
    if (editTechnique) {
      setFormData({
        id: editTechnique.id,
        name: editTechnique.name,
        tactic: editTechnique.tactic,
        description: editTechnique.description,
        url: editTechnique.url || '',
        organization: editTechnique.organization || '',
      });
    } else {
      setFormData({
        id: '',
        name: '',
        tactic: '',
        description: '',
        url: '',
        organization: '',
      });
    }
    setErrors({});
  }, [isOpen, editTechnique]);

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    // ID validation
    if (!formData.id.trim()) {
      newErrors.id = 'Technique ID is required';
    } else if (existingIds.includes(formData.id) && formData.id !== editTechnique?.id) {
      newErrors.id = 'This ID already exists. Please use a unique ID.';
    } else if (!formData.id.match(/^[A-Z0-9-]+$/)) {
      newErrors.id = 'ID must contain only uppercase letters, numbers, and hyphens';
    }

    // Name validation
    if (!formData.name.trim()) {
      newErrors.name = 'Technique name is required';
    }

    // Tactic validation
    if (!formData.tactic.trim()) {
      newErrors.tactic = 'Tactic is required';
    }

    // Description validation
    if (!formData.description.trim()) {
      newErrors.description = 'Description is required';
    }

    // URL validation (if provided)
    if (formData.url && !isValidUrl(formData.url)) {
      newErrors.url = 'URL must start with https://';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const isValidUrl = (url: string): boolean => {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:';
    } catch {
      return false;
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (validateForm()) {
      onSave({
        name: formData.name.trim(),
        tactic: formData.tactic.trim(),
        description: formData.description.trim(),
        url: formData.url.trim() || undefined,
        organization: formData.organization.trim() || undefined,
      });
      onClose();
    }
  };

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="modal-backdrop" onClick={handleBackdropClick}>
      <div className="modal" role="dialog" aria-label={editTechnique ? 'Edit custom technique' : 'Create custom technique'}>
        <div className="modal-head">
          <h2>{editTechnique ? 'Edit custom technique' : 'Create custom technique'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M3 3l8 8M11 3l-8 8" /></svg>
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="modal-stack">
              <div className="field">
                <label htmlFor="technique-id">Technique ID <span className="required">*</span></label>
                <input
                  type="text"
                  id="technique-id"
                  className={`input ${errors.id ? 'input-error' : ''}`}
                  value={formData.id}
                  onChange={(e) => setFormData({ ...formData, id: e.target.value.toUpperCase() })}
                  placeholder="CUSTOM-001 or similar"
                  disabled={!!editTechnique}
                />
                {errors.id && <div className="field-error">{errors.id}</div>}
                <div className="field-hint">Suggested format: CUSTOM-001, CUSTOM-ORG-001, etc.</div>
              </div>

              <div className="field">
                <label htmlFor="technique-name">Technique name <span className="required">*</span></label>
                <input
                  type="text"
                  id="technique-name"
                  className={`input ${errors.name ? 'input-error' : ''}`}
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g., CEO Fraud Variant"
                />
                {errors.name && <div className="field-error">{errors.name}</div>}
              </div>

              <div className="field">
                <label htmlFor="technique-tactic">Tactic <span className="required">*</span></label>
                <input
                  type="text"
                  id="technique-tactic"
                  className={`input ${errors.tactic ? 'input-error' : ''}`}
                  value={formData.tactic}
                  onChange={(e) => setFormData({ ...formData, tactic: e.target.value })}
                  placeholder="e.g., Initial Access, Social Engineering"
                />
                {errors.tactic && <div className="field-error">{errors.tactic}</div>}
                <div className="field-hint">MITRE ATT&CK tactic category (e.g., Initial Access, Defense Evasion)</div>
              </div>

              <div className="field">
                <label htmlFor="technique-description">Description <span className="required">*</span></label>
                <textarea
                  id="technique-description"
                  className={`textarea ${errors.description ? 'input-error' : ''}`}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Describe how this technique is used in phishing attacks..."
                  rows={4}
                />
                {errors.description && <div className="field-error">{errors.description}</div>}
              </div>

              <div className="field">
                <label htmlFor="technique-url">Reference URL (optional)</label>
                <input
                  type="url"
                  id="technique-url"
                  className={`input ${errors.url ? 'input-error' : ''}`}
                  value={formData.url}
                  onChange={(e) => setFormData({ ...formData, url: e.target.value })}
                  placeholder="https://..."
                />
                {errors.url && <div className="field-error">{errors.url}</div>}
                <div className="field-hint">Link to documentation or reference material</div>
              </div>

              <div className="field">
                <label htmlFor="technique-organization">Organization (optional)</label>
                <input
                  type="text"
                  id="technique-organization"
                  className="input"
                  value={formData.organization}
                  onChange={(e) => setFormData({ ...formData, organization: e.target.value })}
                  placeholder="e.g., Acme Corp - Training Scenario"
                />
                <div className="field-hint">Organization-specific context or training scenario</div>
              </div>
            </div>
          </div>
          <div className="modal-foot">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-dark">Save technique</button>
          </div>
        </form>
      </div>
    </div>
  );
}
