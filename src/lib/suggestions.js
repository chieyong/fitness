/**
 * Oefeningen voorstellen voor een spiergroep waar (nog) niets voor gedaan is.
 * Puur: uit de bibliotheek, met de spier als hoofdspier eerst.
 */
import { CATALOG } from '../data/catalog.js';

export function suggestionsFor(muscle, { catalog = CATALOG, limit = 5 } = {}) {
  return catalog
    .map((entry, order) => ({ entry, rank: entry.muscles.indexOf(muscle), order }))
    .filter((x) => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .slice(0, limit)
    .map((x) => ({ ...x.entry, primary: x.rank === 0 }));
}
