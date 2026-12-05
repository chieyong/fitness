import { useEffect, useRef } from 'react';
import { suggestionsFor } from '../lib/suggestions.js';
import { catalogName, findExistingExercise } from '../lib/editor.js';
import { equipmentLabel } from '../data/equipment.js';
import { muscleLabel } from '../lib/muscleLabels.js';
import { useI18n } from '../i18n/I18nProvider.jsx';
import './MuscleSheet.css';

/**
 * Compact venster onderaan bij een spiergroep op het lichaam. Het lichaam
 * blijft erboven zichtbaar, dus er is geen donkere laag: een andere spier
 * aantikken wisselt de inhoud, dezelfde nog eens (of ✕, of Escape) sluit.
 *
 * - getraind: `value` en `children` (de oefeningen met hun verloop)
 * - niets gedaan: voorstellen uit de bibliotheek, met in welke workout ze al staan
 */
export default function MuscleSheet({ muscle, value, days, exercises, workoutsOf, onClose, children }) {
  const closeRef = useRef(null);
  const { t, locale } = useI18n();

  useEffect(() => {
    if (!muscle) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [muscle, onClose]);

  if (!muscle) return null;
  const name = muscleLabel(muscle, locale);

  return (
    <div className="sheet" role="dialog" aria-label={name}>
      <div className="sheet__head">
        <span className="sheet__title">{name}</span>
        {value && <span className="sheet__value">{value}</span>}
        <button ref={closeRef} type="button" className="sheet__close" onClick={onClose} aria-label={t('suggest.close')}>
          <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div className="sheet__body">
        {children ?? (
          <>
            <p className="sheet__intro">
              {days ? t('suggest.noneSince', { days }) : t('suggest.noneEver')} {t('suggest.try')}
            </p>
            <ul className="sheet__list">
              {suggestionsFor(muscle).map((s) => {
                const own = findExistingExercise(exercises, s);
                const labels = own ? workoutsOf(own.id) : [];
                return (
                  <li key={s.key} className="sheet__item">
                    <span className="sheet__main">
                      <span className="sheet__name">{catalogName(s, locale)}</span>
                      <span className="sheet__meta">
                        {equipmentLabel(s.equipment, locale)}
                        {!s.primary && ` · ${t('suggest.secondary')}`}
                      </span>
                    </span>
                    <span className={`sheet__tag${labels.length ? ' sheet__tag--in' : ''}`}>
                      {labels.length ? t('suggest.inWorkout', { list: labels.join(', ') }) : t('suggest.notInWorkout')}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="sheet__how">{t('suggest.how')}</p>
          </>
        )}
      </div>
    </div>
  );
}
