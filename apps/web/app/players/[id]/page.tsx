"use client";

import { Suspense, useMemo } from "react";
import { Link } from "@scoutreporter/ui/i18n/navigation";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePlayersData } from "@scoutreporter/ui/components/PlayersDataProvider";
import { useSquadData } from "@scoutreporter/ui/components/SquadDataProvider";
import { playerHref, resolvePlayerSource } from "@scoutreporter/ui/components/player-source";
import { PlayerProfile } from "@scoutreporter/ui/features/attribute/players/PlayerProfile";

export default function AttributePlayerPage() {
  return <Suspense fallback={null}><PlayerPageContent /></Suspense>;
}

function PlayerPageContent() {
  const { state: scouting } = usePlayersData();
  const { state: squad } = useSquadData();
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const source = useSearchParams().get("source");
  const requestedCohort = source === "scouting" || source === "squad" ? source : undefined;
  const t = useTranslations("players.notFound");
  const tRestrictions = useTranslations("players.restrictions");
  const tFm = useTranslations("fm");
  const result = useMemo(
    () => resolvePlayerSource(id, scouting.players, squad.players, requestedCohort),
    [scouting.players, squad.players, id, requestedCohort],
  );

  if (result.kind === "ambiguous" && id !== undefined) {
    return (
      <div className="mx-auto max-w-3xl space-y-3 px-5 py-10 text-ink">
        <h1 className="text-[1.6rem] font-bold">{tRestrictions("sourceAmbiguous")}</h1>
        <div className="flex flex-wrap gap-2">
          <Link href={playerHref(id, "scouting")} className="btn border border-line px-3 py-2">{tFm("terms.players")}</Link>
          <Link href={playerHref(id, "squad")} className="btn border border-line px-3 py-2">{tFm("terms.squad")}</Link>
        </div>
      </div>
    );
  }

  if (result.kind !== "found") {
    return (
      <div className="mx-auto max-w-3xl space-y-2 px-5 py-10 text-ink">
        <h1 className="text-[1.6rem] font-bold">{t("title")}</h1>
        <p className="text-sm text-muted">
          {t.rich("body", {
            link: (chunks) => (
              <Link href={requestedCohort === "squad" ? "/squad" : "/players"} className="link">
                {chunks}
              </Link>
            ),
          })}
        </p>
      </div>
    );
  }

  const { player, cohort } = result;
  return (
    <div className="mx-auto max-w-7xl space-y-4 px-5 py-5 text-ink md:py-6">
      <Link href={cohort === "squad" ? "/squad" : "/players"} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> {tFm(cohort === "squad" ? "terms.squad" : "terms.players")}
      </Link>
      <PlayerProfile key={`${cohort}:${(cohort === "squad" ? squad : scouting).datasetId}:${player.raw.uniqueId}`} player={player} cohort={cohort} scoring={cohort === "squad" ? "fm27" : "profile"} />
    </div>
  );
}
