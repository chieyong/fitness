import { useEffect, useState } from 'react';
import { CATALOG } from '../data/catalog.js';
import { equipmentLabel, EQUIPMENT_IDS } from '../data/equipment.js';
import { replacementsFor } from '../lib/alternatives.js';
import { catalogName, findExistingExercise } from '../lib/editor.js';
import { useI18n } from '../i18n/I18nProvider.jsx';
import './MuscleSheet.css';
import '../screens/AddExercise.css';

/**
 * Venster onderaan: een oefening uit de workout vervangen door een
 * vergelijkbare uit de bibliotheek. Kies eerst het materiaal dat je wilt.
 */
export default function ReplaceSheet({ exercise, exercises, skipped, onChoose, onClose }) {
  const { t, locale } = useI18n();
  const [equipment, setEquipment] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!exercise) return undefined;
    setEquipment(null);
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [exercise, onClose]);

  if (!exercise) return null;
  const options = replacementsFor(exercise, { catalog: CATALOG, equipment });

  const choose = async (entry) => {
    setBusy(true);
    try { await onChoose(entry, findExistingExercise(exercises, entry)); } finally { setBusy(false); }
  };

  return (
    <div className="sheet sheet--tall" role="dialog" aria-label={t('replace.title', { name: exercise.name })}>
      <div className="sheet__head">
        <span className="sheet__title sheet__title--plain">{t('replace.title', { name: exercise.name })}</span>
        <button type="button" className="sheet__close" onClick={onClose} aria-label={t('replace.close')}>
          <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div className="sheet__body">
        {skipped > 0 && <p className="sheet__intro">{t('replace.skipped', { count: skipped })}</p>}
        <div className="sheet__chips" role="group" aria-label={t('replace.equipment')}>
          {[null, ...EQUIPMENT_IDS].map((id) => (
            <button key={id ?? 'alles'} type="button" aria-pressed={equipment === id}
              className={`chip${equipment === id ? ' chip--on' : ''}`} onClick={() => setEquipment(id)}>
              {id ? equipmentLabel(id, locale) : t('replace.all')}
            </button>
          ))}
        </div>
        {options.length === 0 ? (
          <p className="sheet__intro">{t('replace.none')}</p>
        ) : (
          <ul className="sheet__list">
            {options.map((entry) => (
              <li key={entry.key}>
                <button type="button" className="sheet__item sheet__item--button" disabled={busy} onClick={() => choose(entry)}>
                  <span className="sheet__main">
                    <span className="sheet__name">{catalogName(entry, locale)}</span>
                    <span className="sheet__meta">{equipmentLabel(entry.equipment, locale)}</span>
                  </span>
                  <span className="sheet__tag sheet__tag--in">{t('replace.choose')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="sheet__how">{t('replace.keeps', { name: exercise.name })}</p>
      </div>
    </div>
  );
}
