"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useCareerManagement } from "./CareerProvider";
import { usePlayersData } from "./PlayersDataProvider";
import { useSquadData } from "./SquadDataProvider";
import { useDesktop } from "../desktop/DesktopProvider";

export function CareerBar() {
  const { snapshot, status, create, rename, select, associate } = useCareerManagement();
  const { state: players } = usePlayersData();
  const { state: squad } = useSquadData();
  const desktop = useDesktop();
  const t = useTranslations("players.restrictions");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<"saved" | "error" | null>(null);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const current = snapshot.careers.find(c => c.id === snapshot.selectedId);
  const disabled = status !== "ready" || snapshot.invalidRecords || busy || !!desktop?.loading;
  const sharedScan = players.datasetId && players.datasetId === squad.datasetId && players.source;
  const entries: { id: string; kind: "scan" | "scouting" | "squad" }[] = [];
  if (players.datasetId) entries.push({ id: players.datasetId, kind: players.source && (sharedScan || !squad.datasetId) ? "scan" : "scouting" });
  if (squad.datasetId && !sharedScan) entries.push({ id: squad.datasetId, kind: squad.source && !players.datasetId ? "scan" : "squad" });
  const pending = entries.filter(entry => !snapshot.associations.has(entry.id) && !dismissed.has(entry.id));
  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setFeedback(null);
    try { await fn(); setFeedback("saved"); }
    catch { setFeedback("error"); }
    finally { setBusy(false); }
  };
  const button = "btn rounded-md border border-line bg-paper px-2.5 py-1 text-sm disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent";
  return (
    <section aria-label={t("careerManagement")} className="border-b border-line bg-surface text-ink">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-5 py-2 text-sm">
        <label className="flex items-center gap-2 font-semibold">
          {t("careerLabel")}
          <select aria-label={t("careerLabel")} className="field max-w-48 px-2 py-1 font-normal" disabled={disabled}
            value={current?.id ?? ""} onChange={event => { const id = event.target.value; if (id) void act(() => select(id)); }}>
            <option value="" disabled>{t("selectCareer")}</option>
            {snapshot.careers.map(c => <option key={c.id} value={c.id}>{c.name}{snapshot.careers.filter(other => other.name === c.name).length > 1 ? ` (${c.id.slice(0, 8)})` : ""}</option>)}
          </select>
        </label>
        <input className="field max-w-40 px-2 py-1" aria-label={t("careerName")} placeholder={t("careerName")} value={name}
          disabled={disabled} onChange={event => setName(event.target.value)} />
        <button type="button" className={button} disabled={disabled || !name.trim()}
          onClick={() => void act(async () => { await create(name); setName(""); })}>{t("createCareer")}</button>
        <button type="button" className={button} disabled={disabled || !name.trim() || !current}
          onClick={() => current && void act(async () => { await rename(current.id, name); setName(""); })}>{t("renameCareer")}</button>
        {status === "loading" && <span role="status">{t("loadingCareers")}</span>}
        {status === "error" && <span role="alert">{t("storage")}</span>}
        {snapshot.invalidRecords && <span role="alert">{t("invalidRecords")}</span>}
        {feedback && (feedback === "error" || (status === "ready" && !snapshot.invalidRecords)) && <span role={feedback === "error" ? "alert" : "status"}>{t(feedback === "error" ? "careerError" : "careerSaved")}</span>}
        {entries.length > 0 && <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-1">
          {entries.map(({ id, kind }) => {
            const associated = snapshot.careers.find(c => c.id === snapshot.associations.get(id));
            return <div key={id} className="flex flex-wrap items-center gap-2">
              <span>{t(`${kind}Career`)}: <strong>{associated?.name ?? t(snapshot.invalidRecords || status !== "ready" ? "associationUnknown" : "unassociatedLabel")}</strong></span>
              {!associated && <button type="button" className={button} disabled={disabled || !current}
                onClick={() => current && void act(() => associate(id, current.id))}>{t(`associate${kind === "scan" ? "Scan" : kind === "scouting" ? "Scouting" : "Squad"}`)}</button>}
            </div>;
          })}
          {pending.length > 0 && !snapshot.invalidRecords && status === "ready" && <>
            <span className="text-muted">{t("associatePrompt")}</span>
            <button type="button" className={button} onClick={() => setDismissed(previous => new Set([...previous, ...pending.map(entry => entry.id)]))}>{t("continueWithout")}</button>
          </>}
        </div>}
        {(players.identityError || squad.identityError || (players.players.length > 0 && !players.datasetId && !players.identityPending) || (squad.players.length > 0 && !squad.datasetId && !squad.identityPending)) && <p role="alert" className="w-full text-muted">{t("datasetUnavailable")}</p>}
        {desktop?.loadError && <p role="alert" className="w-full text-muted">{desktop.loadError}</p>}
      </div>
    </section>
  );
}
