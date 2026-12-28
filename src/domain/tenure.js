// Durée passée dans un club, à partir des VRAIS passages de l'historique d'équipes du profil.
// Plusieurs passages dans le même club s'additionnent (DRX 2020-21 puis 2024-25 = ~2 ans, pas 5).
// Un passage encore en cours compte jusqu'à aujourd'hui.

const MONTHS = {
  jan: 1, janv: 1, janvier: 1, january: 1, feb: 2, fev: 2, fevr: 2, fevrier: 2, february: 2,
  mar: 3, mars: 3, march: 3, apr: 4, avr: 4, avril: 4, april: 4, may: 5, mai: 5,
  jun: 6, juin: 6, june: 6, jul: 7, juil: 7, juillet: 7, july: 7, aug: 8, aou: 8, aout: 8, august: 8,
  sep: 9, sept: 9, septembre: 9, september: 9, oct: 10, octobre: 10, october: 10,
  nov: 11, novembre: 11, november: 11, dec: 12, decembre: 12, december: 12,
};

const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

// "2024-03-10", "2024-03", "03/2024", "10/03/2024", "Jan. 2024", "mars 2024", "2024"
// edge = "start" (date d'arrivée) ou "end" (date de départ : fin du mois / de l'année)
export function parseLooseDate(value, edge = "start") {
  const raw = String(value || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (!raw) return null;
  let m = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(m[1], m[2], m[3]);
  m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return iso(m[3], m[2], m[1]);
  const lastDay = (y, mo) => new Date(Date.UTC(Number(y), Number(mo), 0)).getUTCDate();
  m = raw.match(/^(\d{4})-(\d{1,2})$/) || null;
  if (m) return iso(m[1], m[2], edge === "end" ? lastDay(m[1], m[2]) : 1);
  m = raw.match(/^(\d{1,2})\/(\d{4})$/);
  if (m) return iso(m[2], m[1], edge === "end" ? lastDay(m[2], m[1]) : 1);
  m = raw.match(/([a-z]+)\.?\s+(\d{4})/);
  if (m && MONTHS[m[1]]) return iso(m[2], MONTHS[m[1]], edge === "end" ? lastDay(m[2], MONTHS[m[1]]) : 1);
  m = raw.match(/(\d{4})/);
  if (m) return edge === "end" ? iso(m[1], 12, 31) : iso(m[1], 1, 1);
  return null;
}

const DAY = 24 * 60 * 60 * 1000;

// teamNames : noms (minuscules) sous lesquels le club a existé ; today : "AAAA-MM-JJ"
// Renvoie null si l'historique ne permet pas de dater un passage dans ce club.
export function tenureInTeam(player, teamNames, today) {
  const history = player?.teamHistory || [];
  const intervals = [];
  history.forEach((e, i) => {
    if (!teamNames.has(String(e.team || "").trim().toLowerCase())) return;
    const start = parseLooseDate(e.since, "start");
    // fin : date "jusqu'à", sinon arrivée dans l'équipe suivante, sinon aujourd'hui (en cours)
    const next = history[i + 1];
    const end = parseLooseDate(e.until, "end") || (next ? parseLooseDate(next.since, "start") : today);
    if (!start || !end || end < start) return;
    intervals.push([start, end]);
  });
  if (!intervals.length) return null;
  intervals.sort((a, b) => a[0].localeCompare(b[0]));
  // fusion des passages qui se chevauchent (saisies en double)
  const merged = [];
  intervals.forEach(([s, e]) => {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = e > last[1] ? e : last[1];
    else merged.push([s, e]);
  });
  const days = merged.reduce((sum, [s, e]) => sum + (Date.parse(e) - Date.parse(s)) / DAY, 0);
  return { years: days / 365.25, since: merged[0][0], until: merged[merged.length - 1][1], stints: merged.length };
}

// Le joueur avait-il une équipe à cette date ("AAAA-MM-JJ") d'après l'historique de son profil ?
// Un passage court de « depuis » à « jusqu'à » (sinon jusqu'à l'arrivée dans l'équipe suivante,
// sinon jusqu'à aujourd'hui). null = on ne sait pas (aucun historique, ou aucune date lisible).
export function hadTeamOn(player, date, today = new Date().toISOString().slice(0, 10)) {
  const history = player?.teamHistory || [];
  if (!date || !history.length) return null;
  let readable = false;
  const covered = history.some((e, i) => {
    if (!String(e.team || "").trim()) return false;
    const start = parseLooseDate(e.since, "start");
    const next = history[i + 1];
    const end = parseLooseDate(e.until, "end") || (next ? parseLooseDate(next.since, "start") : today);
    if (!start || !end || end < start) return false;
    readable = true;
    return start <= date && date <= end;
  });
  return covered ? true : readable ? false : null;
}
