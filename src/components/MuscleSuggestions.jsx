import { useEffect, useRef } from 'react';
import { suggestionsFor } from '../lib/suggestions.js';
import { catalogName } from '../lib/editor.js';
import { equipmentLabel } from '../data/equipment.js';
import { muscleLabel } from '../lib/muscleLabels.js';
import { useI18n } from '../i18n/I18nProvider.jsx';
import './VideoModal.css';
import './MuscleSuggestions.css';

/**
 * Venster bij een spiergroep zonder activiteit: welke oefeningen haar trainen.
 * Sluiten met de knop, Escape of een tik naast het venster.
 */
export default function MuscleSuggestions({ muscle, days, onClose }) {
  const closeRef = useRef(null);
  const { t, locale } = useI18n();

  useEffect(() => {
    if (!muscle) return undefined;
    const previous = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus?.(); };
  }, [muscle, onClose]);

  if (!muscle) return null;
  const name = muscleLabel(muscle, locale);

  return (
    <div className="vmodal" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="vmodal__box suggest" role="dialog" aria-modal="true" aria-label={name}>
        <div className="vmodal__head">
          <span className="vmodal__title suggest__title">{name}</span>
          <button ref={closeRef} type="button" className="vmodal__close" onClick={onClose} aria-label={t('suggest.close')}>
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <p className="suggest__intro">
          {days ? t('suggest.noneSince', { days }) : t('suggest.noneEver')} {t('suggest.try')}
        </p>
        <ul className="suggest__list">
          {suggestionsFor(muscle).map((s) => (
            <li key={s.key} className="suggest__item">
              <span className="suggest__name">{catalogName(s, locale)}</span>
              <span className="suggest__meta">
                {equipmentLabel(s.equipment, locale)}
                {!s.primary && ` · ${t('suggest.secondary')}`}
              </span>
            </li>
          ))}
        </ul>
        <p className="suggest__how">{t('suggest.how')}</p>
      </div>
    </div>
  );
}
