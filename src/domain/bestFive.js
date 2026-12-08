import { computeRole, ROLE_CONFIG } from "./agents.js";

// "Meilleurs 5" d'une équipe, toutes périodes confondues : un Smoker, un Duelliste, un
// Initiateur, une Sentinelle et un Flex, choisis selon le Rating AVEC cette équipe.
export const BEST_FIVE_CONFIG = {
  minMatches: 10,          // matchs minimum avec l'équipe pour être éligible
  candidatesPerRole: 6,    // on teste les 6 meilleurs de chaque rôle (largement suffisant)
};

export const BEST_FIVE_SLOTS = ["controller", "duelist", "initiator", "sentinel", "flex"];

// members : lignes de buildTeamPage (stats limitées au passage dans l'équipe)
// plays   : collectAgentPlays, toutes équipes ; on garde celles jouées avec CETTE équipe pour
//           que le rôle soit celui qu'avait le joueur ici (un ex-duelliste reste duelliste ici)
export function computeBestFive(teamKey, members, plays, config = BEST_FIVE_CONFIG) {
  const eligible = members
    .filter((m) => Number(m.stats?.match) >= config.minMatches && m.stats?.rating !== "" && m.stats?.rating !== undefined)
    .map((m) => {
      // rôle déjà connu (ex. équipe-type d'un tournoi), sinon calculé sur les maps avec l'équipe
      const role = m.role !== undefined ? { role: m.role, shares: m.roleShares || {} }
        : computeRole(plays.filter((p) => p.playerId === m.id && p.orgKey === teamKey));
      return { ...m, rating: Number(m.stats.rating), role: role.role, roleShares: role.shares };
    })
    .sort((a, b) => b.rating - a.rating);

  // Candidats d'un poste : les spécialistes du rôle. S'il n'y en a AUCUN d'éligible, les Flex
  // qui jouent ce rôle au moins 25 % du temps peuvent le prendre (ex. un Flex à 50 % Initiateur
  // comble un poste Initiateur vide ; le poste Flex revient alors au meilleur joueur restant).
  const byRole = (role) => {
    const specialists = eligible.filter((m) => m.role === role);
    const pool = specialists.length
      ? specialists
      : eligible.filter((m) => m.role === "flex" && (m.roleShares?.[role] || 0) >= ROLE_CONFIG.flexShare);
    // les IGL du rôle restent toujours candidats, même au-delà des meilleurs Ratings
    const top = pool.slice(0, config.candidatesPerRole);
    return [...top, ...pool.filter((m) => m.igl && !top.includes(m))];
  };
  // s'il existe au moins un IGL éligible, l'équipe-type doit en contenir un
  const iglAvailable = eligible.some((m) => m.igl);
  const pools = ["controller", "duelist", "initiator", "sentinel"].map((r) => [null, ...byRole(r)]);

  // essai de toutes les combinaisons (petit volume) : on maximise d'abord le nombre de postes
  // remplis, puis la somme des Ratings. Le Flex va à un vrai Flex s'il en reste un, sinon au
  // meilleur joueur restant (y compris un joueur sans rôle connu).
  let best = null;
  const pick = (index, chosen) => {
    if (index === pools.length) {
      const used = new Set(chosen.filter(Boolean).map((m) => m.id));
      const remaining = eligible.filter((m) => !used.has(m.id));
      // poste Flex : un vrai Flex, sinon le meilleur restant ; et si l'équipe n'a pas encore
      // d'IGL, on essaie aussi le meilleur IGL restant (Flex de préférence)
      const options = new Set([
        remaining.find((m) => m.role === "flex") || remaining[0] || null,
        remaining.find((m) => m.igl && m.role === "flex") || remaining.find((m) => m.igl) || null,
      ]);
      options.forEach((flex) => consider([...chosen, flex]));
      return;
    }
    const used = new Set(chosen.filter(Boolean).map((m) => m.id));
    pools[index].forEach((candidate) => {
      if (candidate && used.has(candidate.id)) return;
      pick(index + 1, [...chosen, candidate]);
    });
  };
  const consider = (lineup) => {
    {
      const filled = lineup.filter(Boolean).length;
      // 1) postes remplis, 2) présence d'un IGL, 3) Ratings, 4) adéquation au poste
      const hasIgl = iglAvailable && lineup.some((m) => m?.igl) ? 1 : 0;
      const total = lineup.reduce((s, m) => s + (m ? m.rating : 0), 0);
      // à égalité, on préfère chaque joueur à SON poste (un duelliste au poste Duelliste)
      const matched = lineup.filter((m, i) => m && m.role === BEST_FIVE_SLOTS[i]).length;
      // adéquation joueur/poste : part du rôle du poste dans ses agents (le poste Flex n'en a pas)
      const fit = lineup.reduce((sum, m, i) => sum + (m && i < 4 ? (m.roleShares?.[BEST_FIVE_SLOTS[i]] || 0) : 0), 0);
      const same = (x, y) => Math.abs(x - y) <= 1e-9;
      // à Ratings égaux (ex. deux Flex qu'on peut permuter), chacun va au poste qu'il joue le plus
      const sameTier = (b) => filled === b.filled && hasIgl === b.hasIgl;
      const better = !best || filled > best.filled
        || (filled === best.filled && hasIgl > best.hasIgl)
        || (sameTier(best) && total > best.total + 1e-9)
        || (sameTier(best) && same(total, best.total) && fit > best.fit + 1e-9)
        || (sameTier(best) && same(total, best.total) && same(fit, best.fit) && matched > best.matched);
      if (better) best = { lineup, filled, hasIgl, total, matched, fit };
    }
  };
  pick(0, []);

  return {
    slots: BEST_FIVE_SLOTS.map((slot, i) => ({ slot, member: best?.lineup[i] || null })),
    eligibleCount: eligible.length,
    igl: best?.lineup.find((m) => m?.igl) || null,
    iglAvailable,
    withoutRole: eligible.filter((m) => !m.role).length,
  };
}
