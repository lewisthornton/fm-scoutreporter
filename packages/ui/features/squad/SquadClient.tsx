"use client";

import { useEffect, useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePlayersData } from "@scoutreporter/ui/components/PlayersDataProvider";
import { useSquadData } from "@scoutreporter/ui/components/SquadDataProvider";
import { useCareerEligibility } from "@scoutreporter/ui/components/CareerProvider";
import { RestrictedPlayers } from "@scoutreporter/ui/components/RestrictedPlayers";
import { PlayerLink } from "@scoutreporter/ui/components/PlayerPanel";
import { ImportPanel, NoImport, STORAGE_FULL_MESSAGE } from "@scoutreporter/ui/components/ImportPanel";
import { PageHeader } from "@scoutreporter/ui/components/PageHeader";
import { Button } from "@scoutreporter/ui/components/Button";
import { Notice } from "@scoutreporter/ui/components/Notice";
import { useWeightProfiles } from "@scoutreporter/ui/components/WeightConfig";
import { parsePositionSlots } from "@scoutreporter/core/position-slots";
import { recruitmentCompatible, scoreSquadSlots } from "@scoutreporter/core/position-eligibility";
import { DEFAULT_FORMATION, SLOT_LABEL } from "@scoutreporter/core/best-xi/formations";
import { parseSlotSettings, resolveRole, settingsFor, type SlotSetting } from "@scoutreporter/core/best-xi/roles";
import { VIEW_SQUAD, VIEW_SQUAD_HIDDEN } from "@scoutreporter/core/view-files";
import { analyseSquad, findUpgrades, type Unavailable } from "@scoutreporter/core/squad/analysis";
import { isInjured, isOnLoan, isPickedToStart } from "@scoutreporter/core/squad/squad-fields";
import { FormationEditor } from "@scoutreporter/ui/features/best-xi/FormationEditor";
import { ScoreBasisToggle } from "@scoutreporter/ui/features/best-xi/ScoreBasisToggle";
import { SquadOverview } from "./SquadOverview";
import { DepthChart } from "./DepthChart";
import { SquadRest } from "./SquadRest";
import { SquadUpgrades } from "./SquadUpgrades";

const STORAGE_KEY = "squadAnalysisSettings";

type Basis = "current" | "potential";
type Settings = {
  slots: SlotSetting[];
  basis: Basis;
  /** Count players out on loan at other clubs (Squad view exports). */
  includeLoans: boolean;
  /** Leave injured players out of the elevens. */
  excludeInjured: boolean;
};

const DEFAULTS: Settings = {
  slots: settingsFor(DEFAULT_FORMATION.spots),
  basis: "current",
  includeLoans: false,
  excludeInjured: false,
};

function loadSettings(): Settings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const s = JSON.parse(raw) as Partial<Settings>;
    return {
      slots: parseSlotSettings(s.slots) ?? DEFAULTS.slots,
      basis: s.basis === "potential" ? "potential" : "current",
      includeLoans: s.includeLoans === true,
      excludeInjured: s.excludeInjured === true,
    };
  } catch {
    return DEFAULTS;
  }
}

export default function SquadClient() {
  const squad = useSquadData();
  const scouting = usePlayersData();
  const { excludedFor: squadExcludedFor, candidateExcludedFor: squadCandidateExcludedFor, careerId: squadCareer, hasRestrictions: squadHasRestrictions, loading: careerLoading, pauseReason } = useCareerEligibility("squad");
  const { candidateExcludedFor: scoutExcludedFor, careerId: scoutingCareer, loading: scoutingLoading, pauseReason: scoutPauseReason } = useCareerEligibility("scouting");
  const compatibleRecruitment = recruitmentCompatible(squadCareer, scoutingCareer);
  const profiles = useWeightProfiles();
  const { players, caModels, fields, columns } = squad.state;
  const t = useTranslations("squad");
  const tTerms = useTranslations("fm.terms");
  const tRestrictions = useTranslations("players.restrictions");

  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [hydrated, setHydrated] = useState(false);

  /* eslint-disable react-hooks/set-state-in-effect -- post-SSR localStorage hydration */
  useEffect(() => {
    setSettings(loadSettings());
    setHydrated(true);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // storage full or blocked: settings last for this visit only
    }
  }, [settings, hydrated]);

  const update = (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch }));
  const basis: Basis = settings.basis === "potential" && caModels ? "potential" : "current";
  const roles = useMemo(() => settings.slots.map((s) => resolveRole(s, profiles)), [settings.slots, profiles]);
  const byId = useMemo(() => new Map(players.map((p) => [p.raw.uniqueId, p])), [players]);

  const loanCount = useMemo(() => [...fields.values()].filter(isOnLoan).length, [fields]);
  const injuredCount = useMemo(() => [...fields.values()].filter(isInjured).length, [fields]);

  const analysis = useMemo(() => {
    if (players.length === 0 || careerLoading) return null;
    const unavailable = new Map<string, Unavailable>();
    for (const [id, f] of fields) {
      if (!settings.includeLoans && isOnLoan(f)) unavailable.set(id, "loan");
      else if (settings.excludeInjured && isInjured(f)) unavailable.set(id, "injured");
    }
    return analyseSquad({
      slots: scoreSquadSlots(players, settings.slots, roles, basis, squadCandidateExcludedFor),
      teamSheetSlots: columns?.picked && squadHasRestrictions
        ? scoreSquadSlots(players, settings.slots, roles, basis)
        : undefined,
      players: players.map((p) => {
        const f = fields.get(p.raw.uniqueId);
        return {
          id: p.raw.uniqueId,
          age: p.raw.age,
          stars:
            f?.abilityStars != null && f.potentialStars != null
              ? { ability: f.abilityStars, potential: f.potentialStars }
              : null,
          playingTime: f?.playingTime ?? null,
          pickedToStart: columns?.picked ? isPickedToStart(f) : undefined,
          pickedAt: isPickedToStart(f) ? (parsePositionSlots(f!.picked!)[0] ?? null) : null,
        };
      }),
      goalkeeperSlots: settings.slots.flatMap((s, i) => (s.slot === "GK" ? [i] : [])),
      slotPositions: settings.slots.map((s) => s.slot),
      potentialBasis: basis === "potential",
      unavailable,
    });
  }, [players, fields, columns, settings.slots, settings.includeLoans, settings.excludeInjured, roles, basis, squadCandidateExcludedFor, squadHasRestrictions, careerLoading]);

  // Scouting targets: the player import, minus anyone already in the squad.
  const scoutPool = useMemo(
    () => compatibleRecruitment ? scouting.state.players.filter((p) => !byId.has(p.raw.uniqueId)) : [],
    [scouting.state.players, byId, compatibleRecruitment],
  );
  const scoutById = useMemo(() => new Map(scoutPool.map((p) => [p.raw.uniqueId, p])), [scoutPool]);
  const upgrades = useMemo(() => {
    if (!analysis || scoutingLoading || scoutPool.length === 0) return null;
    return findUpgrades(analysis, scoreSquadSlots(scoutPool, settings.slots, roles, basis, scoutExcludedFor));
  }, [analysis, scoutPool, settings.slots, roles, basis, scoutExcludedFor, scoutingLoading]);

  const name = (id: string) => byId.get(id)?.raw.player ?? t("unknownPlayer");
  const age = (id: string) => byId.get(id)?.raw.age ?? 0;

  const scoutingCount = scouting.state.players.length;

  return (
    <div className="text-ink">
      <main className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-6 md:py-8">
        <PageHeader title={t("title")}>{t("intro")}</PageHeader>

        <ImportPanel
          title={players.length > 0 ? t("import.titleCount", { count: players.length }) : t("import.title")}
          description={
            <>
              {t.rich("import.description", {
                squad: (chunks) => (
                  <a href={VIEW_SQUAD.href} className="link">
                    {chunks}
                  </a>
                ),
                hidden: (chunks) => (
                  <a href={VIEW_SQUAD_HIDDEN.href} className="link">
                    {chunks}
                  </a>
                ),
              })}
              {columns && !Object.values(columns).some(Boolean) && ` ${t("import.noColumns")}`}
            </>
          }
          testFixture="squad-hidden"
          onLoad={async (text) => {
            const res = await squad.importCsv(text);
            if (!res.ok) return res.error;
            return res.persisted ? null : STORAGE_FULL_MESSAGE;
          }}
          onClear={squad.clear}
        />

        {players.length === 0 && (
          <NoImport desktop={t("noImport.desktop")}>
            <p>{t("noImport.web")}</p>
            {scoutingCount > 0 && scouting.state.csvText && (
              <p className="mt-2">
                {t("noImport.usePlayerImportPrompt")}{" "}
                <button
                  type="button"
                  className="link"
                  onClick={() => void squad.importCsv(scouting.state.csvText!)}
                >
                  {t("noImport.usePlayerImport", { count: scoutingCount })}
                </button>
              </p>
            )}
          </NoImport>
        )}

        {players.length > 0 && pauseReason && <Notice title={tRestrictions("careerManagement")}>{tRestrictions(pauseReason === "storage" ? "recommendationsPaused" : pauseReason)}</Notice>}
        {players.length > 0 && pauseReason && (
          <section className="panel" aria-labelledby="squad-observed">
            <h2 id="squad-observed" className="section-title px-4 py-3">{t("import.titleCount", { count: players.length })}</h2>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead><tr>
                  <th className="px-3 py-2 text-left">{tTerms("player")}</th>
                  <th className="px-3 py-2 text-left">{tTerms("position")}</th>
                  {columns?.picked && <th className="px-3 py-2 text-left">{t("overview.teamSheet")}</th>}
                </tr></thead>
                <tbody>{players.map((p, i) => {
                  // This is raw browsing only: never join team-sheet metadata on an ambiguous UID.
                  const valid = squad.state.validUids.has(p.raw.uniqueId);
                  return <tr key={i}>
                    <td className="px-3 py-2">{valid ? <PlayerLink id={p.raw.uniqueId} cohort="squad" className="link">{p.raw.player}</PlayerLink> : p.raw.player}</td>
                    <td className="px-3 py-2">{p.raw.position}</td>
                    {columns?.picked && <td className="px-3 py-2">{valid ? fields.get(p.raw.uniqueId)?.picked ?? "–" : tRestrictions("eligibilityUnknown")}</td>}
                  </tr>;
                })}</tbody>
              </table>
            </div>
          </section>
        )}
        {analysis && (
          <div className="grid items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
            <section aria-labelledby="squad-setup" className="panel">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <h2 id="squad-setup" className="section-title">
                  {t("setup.title")}
                </h2>
                <Button
                  color="alt"
                  variant="ghost"
                  size="sm"
                  icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden />}
                  onClick={() => setSettings(DEFAULTS)}
                >
                  {t("setup.reset")}
                </Button>
              </div>
              <div className="px-4 py-3.5">
                <ScoreBasisToggle
                  value={basis}
                  onChange={(b) => update({ basis: b })}
                  potentialAvailable={Boolean(caModels)}
                  hiddenViewName="Squad Hidden Attributes"
                />
                {(columns?.playingTime || columns?.injury) && (
                  <fieldset className="mt-3.5 flex flex-col gap-2">
                    <legend className="mb-1 text-[13px] text-muted">{t("setup.availability")}</legend>
                    {columns.playingTime && (
                      <Checkbox
                        checked={settings.includeLoans}
                        onChange={(includeLoans) => update({ includeLoans })}
                        label={t("setup.includeLoans")}
                        hint={t("setup.loanHint", { count: loanCount })}
                      />
                    )}
                    {columns.injury && (
                      <Checkbox
                        checked={settings.excludeInjured}
                        onChange={(excludeInjured) => update({ excludeInjured })}
                        label={t("setup.excludeInjured")}
                        hint={t("setup.injuredHint", { count: injuredCount })}
                      />
                    )}
                  </fieldset>
                )}
              </div>
              <div className="border-t border-line px-4 py-3.5">
                <FormationEditor
                  slots={settings.slots}
                  onChange={(slots) => update({ slots })}
                  profiles={profiles}
                />
              </div>
            </section>

            <div className="flex min-w-0 flex-col gap-4">
              {squadHasRestrictions && <RestrictedPlayers players={players} excludedFor={squadExcludedFor} cohort="squad" />}
              {analysis.firstXi.filled < settings.slots.length && (
                <Notice title={t("cannotFill.title")}>
                  {t("cannotFill.body", {
                    positions: [
                      ...new Set(analysis.slots.flatMap((r, i) => (r.starter ? [] : [SLOT_LABEL[settings.slots[i].slot]]))),
                    ].join(", "),
                  })}
                </Notice>
              )}

              <SquadOverview
                analysis={analysis}
                slots={settings.slots}
                name={name}
                age={age}
                fields={fields}
                potentialBasis={basis === "potential"}
                squadSize={players.length}
                averageAge={players.reduce((s, p) => s + p.raw.age, 0) / players.length}
                unavailableCount={analysis.rest.filter((m) => m.status === "loan" || m.status === "injured").length}
              />

              <DepthChart
                analysis={analysis}
                slots={settings.slots}
                roles={roles}
                name={name}
                age={age}
                fields={fields}
                potentialBasis={basis === "potential"}
              />

              <SquadRest
                analysis={analysis}
                slots={settings.slots}
                byId={byId}
                fields={fields}
                columns={columns}
                showPotential={Boolean(caModels) && basis === "current"}
                excludedFor={squadExcludedFor}
              />

              {scoutPauseReason && scoutingCount > 0 ? (
                <Notice title={t("upgrades.title")}>{tRestrictions(scoutPauseReason === "storage" ? "recommendationsPaused" : scoutPauseReason)}</Notice>
              ) : !compatibleRecruitment && scoutingCount > 0 ? (
                <Notice title={t("upgrades.title")}>{tRestrictions("incompatibleRecruitment")}</Notice>
              ) : !scoutingLoading && (
                <SquadUpgrades
                  upgrades={upgrades}
                  slots={settings.slots}
                  name={name}
                  scoutById={scoutById}
                  scoutingCount={scoutingCount}
                />
              )}

              <p className="max-w-3xl text-[13px] leading-relaxed text-muted">
                {t("footnote")}
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function Checkbox({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint: string;
}) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-[oklch(var(--primary))]"
      />
      <span>
        {label}
        <span className="block text-[12px] text-muted">{hint}</span>
      </span>
    </label>
  );
}
