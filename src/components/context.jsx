// Contextes partagés : droits d'édition, navigation, page en cours (onglet, période).
import { createContext, useContext, useMemo } from "react";
import { defaultTab } from "../routing.js";
import PeriodBar from "./PeriodBar.jsx";
import { ALL_PERIOD, periodMatchIds, periodOptions, restrictTournaments } from "../domain/period.js";

// Mode lecture seule : la base n'accepte les modifications que d'un compte connecté
// (securite-rls.sql). Sans connexion, tous les boutons de modification sont masqués.
export const CanEditContext = createContext(true);
export const useCanEdit = () => useContext(CanEditContext);
// Navigation depuis n'importe quel composant (liens vers un match, une équipe…)
export const NavigateContext = createContext(() => {});
export const useNavigate = () => useContext(NavigateContext);
// Page affichée + modification de son onglet ou de sa période (remplace l'entrée d'historique)
export const ViewContext = createContext({ view: {}, patchView: () => {} });
const useViewState = () => useContext(ViewContext);
// Onglet d'une page, gardé dans l'adresse
export function usePageTab(name) {
  const { view, patchView } = useViewState();
  const tab = view.name === name && view.tab ? view.tab : defaultTab(name);
  return [tab, (next) => patchView({ tab: next === defaultTab(name) ? undefined : next })];
}
// Réglage d'affichage d'une page (ex. phase choisie dans l'onglet Phases), gardé dans l'historique
// comme l'onglet : on le retrouve en revenant sur la page
export function useViewParam(key) {
  const { view, patchView } = useViewState();
  return [view[key], (next) => patchView({ [key]: next })];
}
// État d'une page (filtres, tri d'un tableau…), rangé dans l'entrée d'historique sans figurer dans
// l'adresse : retrouvé en revenant sur la page (retour de l'appli ou du navigateur), remis par défaut
// quand on ouvre la page par un nouveau lien. Le setter accepte une valeur ou une fonction.
export function usePageState(key, initial) {
  const { view, patchView } = useViewState();
  const stateKey = `ui:${key}`;
  const value = view[stateKey] === undefined ? initial : view[stateKey];
  const set = (next) => patchView({ [stateKey]: typeof next === "function" ? next(value) : next });
  return [value, set];
}
// Page précédente dans l'appli (goBack null si on est arrivé directement par un lien)
export const BackContext = createContext({ label: "", goBack: null });
// ---------- historique des matchs (profil joueur et page équipe) ----------
// Période d'analyse d'une page (chaque page garde la sienne). ids = null : tout l'historique.
// scope : { teamKey?, playerId?, allowLast?, allowRoster?, rosterSince? }
export function usePeriod(tournaments, scope = {}) {
  const { view, patchView } = useViewState();
  const period = view.period || ALL_PERIOD;
  const setPeriod = (next) => patchView({ period: next === ALL_PERIOD ? undefined : next });
  const { teamKey = null, playerId = null, allowLast = false, allowRoster = false, rosterSince = "" } = scope;
  const options = useMemo(() => periodOptions(tournaments, { teamKey, playerId, allowLast, allowRoster }), [tournaments, teamKey, playerId, allowLast, allowRoster]);
  // une période qui n'existe plus (tournoi supprimé…) revient à tout l'historique
  const value = options.some((o) => o.value === period) ? period : ALL_PERIOD;
  const ids = useMemo(() => periodMatchIds(tournaments, value, { teamKey, playerId, rosterSince }), [tournaments, value, teamKey, playerId, rosterSince]);
  const scoped = useMemo(() => restrictTournaments(tournaments, ids), [tournaments, ids]);
  const bar = (note) => <PeriodBar value={value} onChange={setPeriod} options={options} count={ids ? ids.size : 0} note={note} />;
  return { period: value, ids, scoped, bar };
}
