"use client";

import { useTranslations } from "next-intl";
import type { PlayerWithGroups } from "@scoutreporter/core/players";
import type { PositionSlot } from "@scoutreporter/core/position-slots";
import { PlayerLink } from "./PlayerPanel";
import type { PlayerCohort } from "./player-source";

/** Keep active rules visible and reversible even when a player no longer appears in an XI. */
export function RestrictedPlayers({ players, excludedFor, cohort }: {
  players: readonly PlayerWithGroups[];
  excludedFor: (player: PlayerWithGroups) => ReadonlySet<PositionSlot>;
  cohort: PlayerCohort;
}) {
  const t = useTranslations("players.restrictions");
  const restricted = players.filter(p => excludedFor(p).size > 0);
  if (!restricted.length) return null;
  return <section className="panel px-4 py-3 text-sm" aria-label={t("title")}>
    <h2 className="section-title">{t("title")}</h2>
    <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
      {restricted.map(p => <li key={p.raw.uniqueId}>
        <PlayerLink id={p.raw.uniqueId} cohort={cohort} className="link font-semibold">{p.raw.player}</PlayerLink>
        <span className="ml-2 text-muted">{[...excludedFor(p)].join(", ")}</span>
      </li>)}
    </ul>
  </section>;
}
