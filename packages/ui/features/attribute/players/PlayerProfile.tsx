"use client";

import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { PlayerWithGroups } from "@scoutreporter/core/players";
import { groupPlayerAttributes } from "@scoutreporter/core/parser/attribute-grouper";
import { isGoalkeeperPosition, type RoleScore } from "@scoutreporter/core/fm27/benchmarks";
import { fm27PlayerScores } from "@scoutreporter/core/fm27/player-scores";
import { GradeStamp } from "@scoutreporter/ui/components/GradeStamp";
import { EstimatedMark } from "@scoutreporter/ui/components/EstimatedMark";
import { PositionMap } from "@scoutreporter/ui/components/PositionMap";
import { PlayerAttributesClient } from "./PlayerAttributesClient";
import { Fm27RolePanel } from "@scoutreporter/ui/features/fm27/Fm27RolePanel";
import { DevelopmentPlanPanel } from "@scoutreporter/ui/features/fm27/DevelopmentPlanPanel";
import { useTranslations } from "next-intl";
import { useFormatNumber, useProfileName } from "@scoutreporter/ui/i18n/hooks";
import { useActiveWeightProfile } from "@scoutreporter/ui/components/WeightConfig";
import { computeWeightedAverage, computeWeightedAverageOf, scaleScore } from "@scoutreporter/core/scoring";
import { parsePositionSlots } from "@scoutreporter/core/position-slots";
import { eligiblePositionSlots } from "@scoutreporter/core/position-eligibility";
import { SLOT_ORDER } from "@scoutreporter/core/best-xi/formations";
import { usePlayerRestrictions } from "@scoutreporter/ui/components/CareerProvider";
import type { PlayerCohort } from "@scoutreporter/ui/components/player-source";

/**
 * What the grades at the top follow. "fm27": the player's best FM27 role. "profile": the active weight
 * profile, as the players table and Compare score them, so the panel shows the same numbers.
 */
export type PlayerScoring = "fm27" | "profile";

type Grade = { name: string; value: string; score: number };

/**
 * Everything about one player: grades, facts, attributes (current or at full potential), FM27
 * roles and the development plan. Shown on the player page and, stacked in one column, in the
 * player side panel.
 */
export function PlayerProfile({
  player,
  layout = "page",
  headingId,
  scoring = "fm27",
  cohort,
}: {
  player: PlayerWithGroups;
  /** Defaults to the best FM27 role; the role scores further down always show every FM27 role. */
  scoring?: PlayerScoring;
  /** Dataset supplying the player. Without this, only a confirmed unambiguous source may edit. */
  cohort?: PlayerCohort;
  /** "panel": one column for the side panel, with a smaller heading. */
  layout?: "page" | "panel";
  /** id for the player's name, so a surrounding dialog or panel can be labelled by it. */
  headingId?: string;
}) {
  const panel = layout === "panel";
  const t = useTranslations("players.profile");
  const tFm = useTranslations("fm");
  const [view, setView] = useState<"current" | "potential">("current");
  const scores = useMemo(() => fm27PlayerScores(player), [player]);
  const formatNumber = useFormatNumber();
  const profileName = useProfileName();
  const profile = useActiveWeightProfile();
  const { weights, emphasis } = profile;
  const grades = useMemo((): { now: Grade; potential: Grade | null } | null => {
    // A profile with no weights scores everyone 0: show the best FM27 role instead.
    if (scoring === "profile" && Object.values(weights).some((w) => (w ?? 0) > 0)) {
      const name = profileName(profile);
      const grade = (avg: number): Grade => ({
        name,
        value: formatNumber(scaleScore(avg), { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        score: avg,
      });
      return {
        now: grade(computeWeightedAverage(player, weights, emphasis)),
        potential: player.potential ? grade(computeWeightedAverageOf(player.potential.attributes, weights, emphasis)) : null,
      };
    }
    if (!scores) return null;
    const grade = (r: RoleScore): Grade => ({
      name: r.role,
      value: formatNumber(r.score, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
      score: r.score,
    });
    return { now: grade(scores.best), potential: scores.bestPotential ? grade(scores.bestPotential) : null };
  }, [scoring, weights, emphasis, profile, profileName, formatNumber, player, scores]);
  const potentialGrouped = useMemo(
    () => (player.potential ? groupPlayerAttributes({ ...player.raw, ...player.potential.attributes }) : null),
    [player],
  );

  const { raw, grouped, potential } = player;
  const isGoalkeeper = isGoalkeeperPosition(raw.position);
  const showPotential = view === "potential" && potentialGrouped !== null;
  const Heading = panel ? "h2" : "h1";

  return (
    <div className="space-y-4">
      <header className={`panel flex flex-col gap-5 px-5 py-4 ${panel ? "" : "sm:flex-row sm:items-start"}`}>
        <div className="min-w-0 flex-1">
          <Heading
            id={headingId}
            className={`${panel ? "text-[1.4rem]" : "text-[1.75rem]"} font-bold leading-tight tracking-[-0.01em]`}
          >
            {raw.player}
          </Heading>
          <p className="mt-0.5 text-[15px] text-muted">
            {t("subtitle", { position: raw.position, age: raw.age, eu: raw.euNational ? "yes" : "no" })}
          </p>

          {grades && (
            <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2" aria-label={t("grades")}>
              <GradeLine label={t("now")} grade={grades.now} mark={<EstimatedMark player={raw} />} />
              {grades.potential && <GradeLine label={tFm("terms.potential")} grade={grades.potential} />}
            </div>
          )}

          <div className={panel ? "mt-4 flex items-start gap-5" : ""}>
            <dl
              className={`grid min-w-0 flex-1 grid-cols-2 gap-x-6 gap-y-3 text-sm ${panel ? "" : "mt-4 max-w-2xl sm:grid-cols-3"}`}
            >
              {raw.currentAbility !== null && (
                <Fact label={tFm("attributes.currentAbility")} value={String(raw.currentAbility)} strong />
              )}
              {raw.potentialAbility !== null && (
                <Fact label={tFm("attributes.potentialAbility")} value={String(raw.potentialAbility)} strong />
              )}
              {raw.professionalism !== null && (
                <Fact label={tFm("attributes.professionalism")} value={String(raw.professionalism)} />
              )}
              <Fact label={tFm("terms.value")} value={raw.transferValueRange ?? t("noValuation")} />
              <Fact label={tFm("terms.wage")} value={raw.wage ?? t("noWage")} />
              <Fact label={t("contractExpires")} value={raw.expires} />
              <Fact label={tFm("terms.rightFoot")} value={raw.rightFoot} />
              <Fact label={tFm("terms.leftFoot")} value={raw.leftFoot} />
              <Fact label={t("id")} value={raw.uniqueId} muted />
            </dl>
            {panel && <PositionMap position={raw.position} />}
          </div>
        </div>
        {!panel && <PositionMap position={raw.position} />}
      </header>

      <ExcludedPositions player={player} cohort={cohort} />

      {potentialGrouped && (
        <div className="flex flex-wrap items-center gap-3">
          <div role="tablist" aria-label={t("attributeView")} className="inline-flex rounded-md border border-line bg-surface p-0.5">
            {(["current", "potential"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={`btn h-8 px-3 text-[13px] ${view === v ? "bg-accent text-on-accent" : "text-muted hover:text-ink"}`}
              >
                {v === "current" ? t("current") : t("fullPotential")}
              </button>
            ))}
          </div>
          {showPotential && potential && (
            <p className="text-[13px] text-muted">
              {t("estimated", { pa: potential.pa, ca: potential.ca })}
              {potential.capped && ` ${t("capped")}`}
            </p>
          )}
        </div>
      )}

      <section className={panel ? "space-y-4" : "grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]"}>
        <PlayerAttributesClient
          grouped={showPotential ? potentialGrouped! : grouped}
          baseline={showPotential ? grouped : undefined}
          isGoalkeeper={isGoalkeeper}
        />
        <aside className="flex flex-col gap-4">
          <Fm27RolePanel player={player} />
        </aside>
      </section>

      <DevelopmentPlanPanel player={player} />
    </div>
  );
}

/** Only eligibility changes here; the profile's FM position and benchmark grades are untouched. */
function ExcludedPositions({ player, cohort }: { player: PlayerWithGroups; cohort?: PlayerCohort }) {
  const t = useTranslations("players.restrictions");
  const { careerName, reason, excluded, setExcluded, clear, eligibilityUnknown } = usePlayerRestrictions(player, cohort);
  const familiar = new Set(parsePositionSlots(player.raw.position));
  const active = SLOT_ORDER.filter((slot) => excluded.has(slot));
  const eligibleSlots = new Set(eligiblePositionSlots(player.raw.position, excluded));
  const eligible = SLOT_ORDER.filter((slot) => eligibleSlots.has(slot));
  const [feedback, setFeedback] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const pending = useRef(false);
  const introId = useId();
  const familiarId = useId();
  const excludedId = useId();
  const reasonId = useId();
  const saving = feedback === "saving";

  async function save(action: () => Promise<void>) {
    if (pending.current || reason) return;
    pending.current = true;
    setFeedback("saving");
    try {
      await action();
      setFeedback("saved");
    } catch {
      setFeedback("error");
    } finally {
      pending.current = false;
    }
  }

  return (
    <fieldset className="panel min-w-0 px-5 pb-4 pt-3" aria-describedby={`${introId}${reason ? ` ${reasonId}` : ""}`}>
      <legend className="section-title px-1">{t("title")}</legend>
      <p id={introId} className="text-sm text-muted">{t("intro")}</p>
      {careerName && <p className="mt-2 text-sm font-semibold">{t("career", { name: careerName })}</p>}
      {reason && <p id={reasonId} className="mt-2 text-sm text-muted">{t(reason)}</p>}
      <span id={familiarId} hidden>{t("familiar")}</span>
      <span id={excludedId} hidden>{t("excluded")}</span>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {SLOT_ORDER.map((slot) => {
          const checked = excluded.has(slot);
          const known = familiar.has(slot);
          return (
            <label key={slot} className={`flex min-w-0 flex-wrap items-center gap-2 rounded border px-2 py-1.5 text-sm ${checked ? "border-red bg-red/8" : "border-line bg-surface"} ${reason ? "opacity-70" : "cursor-pointer"}`}>
              <input
                type="checkbox"
                checked={checked}
                disabled={!!reason}
                aria-disabled={saving || undefined}
                aria-label={slot}
                aria-describedby={[known ? familiarId : "", checked ? excludedId : ""].filter(Boolean).join(" ") || undefined}
                className="h-4 w-4 shrink-0 accent-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                onChange={(e) => void save(() => setExcluded(slot, e.target.checked))}
              />
              <span className="font-semibold">{slot}</span>
              {known && <span className="text-[11px] text-muted">{t("familiar")}</span>}
              {checked && <span className="text-[11px] font-semibold text-red">{t("excluded")}</span>}
            </label>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-2 text-sm">
        <div>
          {eligibilityUnknown ? <p className="text-muted">{t("eligibilityUnknown")}</p> : <>
            <p className={active.length ? "font-semibold" : "text-muted"}>
              {active.length ? t("active", { positions: active.join(", ") }) : t("none")}
            </p>
            <p className="text-muted">{eligible.length ? t("eligible", { positions: eligible.join(", ") }) : t("noEligible")}</p>
          </>}
        </div>
        <button
          type="button"
          className="btn h-8 rounded border border-line px-2.5 text-[13px] hover:bg-surface aria-disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          disabled={!!reason}
          aria-disabled={saving || active.length === 0}
          onClick={() => { if (active.length) void save(clear); }}
        >
          {t("clear")}
        </button>
      </div>
      <p role="status" className="text-sm text-muted" aria-atomic="true">
        {feedback === "saving" ? t("saving") : feedback === "saved" && !eligibilityUnknown ? t("saved") : ""}
      </p>
      {feedback === "error" && <p role="alert" className="text-sm font-semibold text-red">{t("error")}</p>}
    </fieldset>
  );
}

function GradeLine({ label, grade, mark }: { label: string; grade: Grade; mark?: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      <GradeStamp score={grade.score} size="lg" label={label} />
      <div className="leading-tight">
        <p className="text-[12px] text-muted">{label}</p>
        <p className="text-sm font-semibold">
          {grade.name}{" "}
          <span className="font-normal text-muted">
            {mark}
            {grade.value}
          </span>
        </p>
      </div>
    </div>
  );
}

function Fact({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd className={`truncate ${strong ? "text-lg font-bold leading-snug" : "font-medium"} ${muted ? "text-muted" : ""}`}>
        {value}
      </dd>
    </div>
  );
}
