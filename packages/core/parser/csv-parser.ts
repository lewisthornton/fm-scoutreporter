import { PlayerAttributes } from "@scoutreporter/core/types/player-attributes";
import type { AttributeKey } from "@scoutreporter/core/types/weights";
import { csvLines, detectDelimiter, splitCsvLine } from "./csv-utils";
import { englishExport } from "./export-locale";

type NumKey = {
  [K in keyof PlayerAttributes]-?: PlayerAttributes[K] extends number ? K : never;
}[keyof PlayerAttributes];

/** Header (normalised) → numeric attribute field. */
const NUMERIC_COLUMNS: Record<string, NumKey> = {
  crossing: "crossing",
  handling: "handling",
  concentration: "concentration",
  aggression: "aggression",
  leadership: "leadership",
  positioning: "positioning",
  teamwork: "teamWork",
  acceleration: "acceleration",
  penaltytaking: "penaltyTaking",
  age: "age",
  technique: "technique",
  tackling: "tackling",
  heading: "heading",
  marking: "marking",
  longthrows: "longThrows",
  pace: "pace",
  corners: "corners",
  stamina: "stamina",
  strength: "strength",
  reflexes: "reflexes",
  naturalfitness: "naturalFitness",
  balance: "balance",
  jumpingreach: "jumpingReach",
  agility: "agility",
  workrate: "workRate",
  decisions: "decisions",
  determination: "determination",
  rushingouttendency: "rushingOutTendency",
  rushingout: "rushingOutTendency",
  anticipation: "anticipation",
  composure: "composure",
  bravery: "bravery",
  throwing: "throwing",
  punching: "punching",
  punchingtendency: "punching",
  oneonones: "oneOnOnes",
  kicking: "kicking",
  eccentricity: "eccentricity",
  dribbling: "dribbling",
  freekicktaking: "freeKickTaking",
  finishing: "finishing",
  firsttouch: "firstTouch",
  flair: "flair",
  longshots: "longShots",
  offtheball: "offTheBall",
  passing: "passing",
  vision: "vision",
  commandofarea: "commandOfArea",
  communication: "communication",
  aerialreach: "aerialReach",
};

const OPTIONAL_NUMERIC_COLUMNS: Record<string, "professionalism" | "currentAbility" | "potentialAbility"> = {
  professionalism: "professionalism",
  ca: "currentAbility",
  currentability: "currentAbility",
  pa: "potentialAbility",
  potentialability: "potentialAbility",
};

/**
 * Column order of the Standard view (SCOUT REPORTER Standard), used when a header can't be matched.
 * Index → normalised header.
 */
const V1_ORDER = [
  "player", "crossing", "handling", "concentration", "aggression", "leadership", "positioning", "teamwork",
  "acceleration", "penaltytaking", "expires", "wage", "rightfoot", "leftfoot", "age", "eunational", "position",
  "uniqueid", "technique", "tackling", "heading", "marking", "longthrows", "pace", "corners", "stamina",
  "strength", "reflexes", "naturalfitness", "balance", "jumpingreach", "agility", "workrate", "decisions",
  "determination", "rushingouttendency", "anticipation", "composure", "bravery", "throwing", "punching",
  "oneonones", "kicking", "eccentricity", "dribbling", "freekicktaking", "finishing", "firsttouch", "flair",
  "longshots", "offtheball", "passing", "vision", "commandofarea", "transfervalue", "communication",
  "aerialreach",
];

const ALIASES: Record<string, string> = {
  salary: "wage",
  name: "player",
  uid: "uniqueid",
};

function normalizeHeader(h: string): string {
  const n = h.toLowerCase().replace(/[^a-z0-9]/g, "");
  return ALIASES[n] ?? n;
}

/** Persistent identity must come from a recognised header, never the legacy index fallback. */
export function csvHasExplicitIdentity(csv: string): boolean {
  const sourceHeader = csvLines(csv)[0];
  const header = sourceHeader && csvLines(englishExport(sourceHeader))[0];
  return !!header && splitCsvLine(header, detectDelimiter(header)).map(normalizeHeader)
    .filter(h => h === "uniqueid").length === 1;
}

const NUMBER = String.raw`\d+(?:[.,]\d+)?`;
const EXACT = new RegExp(`^${NUMBER}$`);
const FIRST_NUMBER = new RegExp(NUMBER);
/** "12-15", "12 - 15", "12–15": FM shows partly scouted attributes as a range. */
const RANGE = new RegExp(String.raw`^(${NUMBER})\s*[-\u2013]\s*(${NUMBER})$`);

const toNumber = (s: string) => Number(s.replace(",", "."));

/**
 * One attribute (or age) cell. Exact values are whole numbers on FM's scale. A range counts as its
 * midpoint, rounded like the rest of scoring (13.5 → 14). A cell with no number ("-", "?", blank)
 * stays 0: scoring has no "missing" path. Both are flagged as estimated.
 */
function attributeCell(v: string): { value: number; estimated: boolean } {
  if (EXACT.test(v)) return { value: Math.round(toNumber(v)), estimated: false };
  const range = RANGE.exec(v);
  if (range) return { value: Math.round((toNumber(range[1]) + toNumber(range[2])) / 2), estimated: true };
  // Anything else: the first number in it, if any, and not trusted as exact.
  const first = FIRST_NUMBER.exec(v);
  return { value: first ? Math.round(toNumber(first[0])) : 0, estimated: true };
}

/** CA/PA/Professionalism: null when missing, hidden ("-", "?") or a range FM shows for unknown values. */
function optionalNumeric(v: string | undefined): number | null {
  if (v === undefined) return null;
  const t = v.trim();
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function parsePlayersCsv(csv: string): PlayerAttributes[] {
  // An export from FM in another language reads as the English one.
  const lines = csvLines(englishExport(csv));

  if (lines.length <= 1) return [];

  // FM26 exports are `;`-delimited, FM27 exports are `,`-delimited (and call "Wage" "Salary").
  // Columns are matched by header so both the Standard and Hidden Attributes (+ Professionalism, CA, PA) views work.
  const delimiter = detectDelimiter(lines[0]);
  const headers = splitCsvLine(lines[0], delimiter).map(normalizeHeader);
  const index = new Map<string, number>();
  headers.forEach((h, i) => {
    if (!index.has(h)) index.set(h, i);
  });
  // Fall back to the Standard view fixed order for anything the header didn't name.
  V1_ORDER.forEach((h, i) => {
    if (!index.has(h) && headers.length === V1_ORDER.length) index.set(h, i);
  });

  return lines.slice(1).map((line) => {
    const cols = splitCsvLine(line, delimiter);
    const get = (key: string): string => {
      const i = index.get(key);
      return i === undefined ? "" : (cols[i] ?? "").trim();
    };
    const strOrNull = (key: string): string | null => {
      const v = get(key);
      if (!v || v === "N/A" || v === "€0") return null;
      return v;
    };

    const row = {
      player: get("player"),
      expires: get("expires"),
      wage: strOrNull("wage"),
      rightFoot: get("rightfoot"),
      leftFoot: get("leftfoot"),
      euNational: get("eunational") === "True",
      position: get("position"),
      uniqueId: get("uniqueid"),
      transferValueRange: strOrNull("transfervalue"),
      professionalism: null,
      currentAbility: null,
      potentialAbility: null,
    } as unknown as PlayerAttributes;

    // Two headers can alias one field (e.g. "Rushing Out" / "Rushing Out (Tendency)"): the first present wins.
    const estimated: AttributeKey[] = [];
    for (const [header, field] of Object.entries(NUMERIC_COLUMNS)) {
      if (row[field] !== undefined || !index.has(header)) continue;
      const cell = attributeCell(get(header));
      row[field] = cell.value;
      if (cell.estimated && field !== "age") estimated.push(field);
    }
    if (estimated.length > 0) row.estimatedAttributes = estimated;
    // Columns the view doesn't have at all stay 0 and are not flagged: that is the file, not the player.
    for (const field of Object.values(NUMERIC_COLUMNS)) {
      if (row[field] === undefined) row[field] = 0;
    }
    for (const [header, field] of Object.entries(OPTIONAL_NUMERIC_COLUMNS)) {
      if (!index.has(header) || row[field] !== null) continue;
      row[field] = optionalNumeric(cols[index.get(header)!]);
    }

    return row;
  });
}
