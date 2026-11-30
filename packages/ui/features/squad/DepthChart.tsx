import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { Role, SlotSetting } from "@scoutreporter/core/best-xi/roles";
import { useRoleName } from "@scoutreporter/ui/features/best-xi/FormationEditor";
import { useFixed } from "@scoutreporter/ui/features/best-xi/PitchLineup";
import type { Pick, SquadAnalysis } from "@scoutreporter/core/squad/analysis";
import { isInjured, type SquadFields } from "@scoutreporter/core/squad/squad-fields";
import { DROP_OFF_GAP } from "@scoutreporter/core/squad/analysis";
import { Delta, PlayerChip, SpotBadge, Tag, lastName } from "./SquadBits";
import { PlayerLink } from "@scoutreporter/ui/components/PlayerPanel";

/** Every position: starter, cover from the second eleven, the drop between them, and who else can play there. */
export function DepthChart({
  analysis,
  slots,
  roles,
  name,
  age,
  fields,
  potentialBasis,
}: {
  analysis: SquadAnalysis;
  slots: SlotSetting[];
  roles: Role[];
  name: (id: string) => string;
  age: (id: string) => number;
  fields: Map<string, SquadFields>;
  potentialBasis: boolean;
}) {
  const t = useTranslations("squad");
  const fixed = useFixed();
  const roleName = useRoleName();
  const cell = (p: Pick | null, label: string): ReactNode => {
    if (!p) return <span className="text-[13px] font-semibold text-red">{t("nobody")}</span>;
    const f = fields.get(p.id);
    return (
      <span className="flex flex-col gap-0.5">
        <PlayerChip id={p.id} name={name(p.id)} score={p.score} age={age(p.id)} label={label}>
          {isInjured(f) && (
            <Tag tone="red" title={f?.injury ?? undefined}>
              {t("injured")}
            </Tag>
          )}
        </PlayerChip>
        {f?.playingTime && <span className="pl-[2.6rem] text-[12px] text-muted">{f.playingTime}</span>}
      </span>
    );
  };

  return (
    <section aria-labelledby="squad-depth" className="panel">
      <div className="border-b border-line px-4 py-3">
        <h2 id="squad-depth" className="section-title">
          {t("depth.title")}
        </h2>
        <p className="mt-0.5 text-sm text-muted">{t("depth.intro", { potential: potentialBasis ? "yes" : "no" })}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th className="px-3 py-2 text-left">{t("depth.columns.pos")}</th>
              <th className="px-3 py-2 text-left">{t("depth.columns.starter")}</th>
              <th className="px-3 py-2 text-left">{t("depth.columns.cover")}</th>
              <th className="px-3 py-2 text-right" title={t("depth.columns.dropTitle")}>
                {t("depth.columns.drop")}
              </th>
              <th className="px-3 py-2 text-left" title={t("depth.columns.alsoPlaysTitle")}>
                {t("depth.columns.alsoPlays")}
              </th>
            </tr>
          </thead>
          <tbody>
            {analysis.slots.map((r, i) => (
              <tr key={i}>
                <td className="whitespace-nowrap px-3 py-2 align-top">
                  <SpotBadge spot={slots[i].spot} />
                  <span className="mt-1 block text-[12px] text-muted">{roleName(roles[i])}</span>
                </td>
                <td className="px-3 py-2 align-top">{cell(r.starter, t("depth.starterAt", { spot: slots[i].spot }))}</td>
                <td className="px-3 py-2 align-top">{cell(r.backup, t("depth.coverAt", { spot: slots[i].spot }))}</td>
                <td className="px-3 py-2 text-right align-top text-sm">
                  {r.starter && r.backup ? (
                    <Delta value={r.backup.score - r.starter.score} warnAt={DROP_OFF_GAP} />
                  ) : (
                    <span className="text-muted">–</span>
                  )}
                </td>
                <td className="px-3 py-2 align-top">
                  {r.others.length === 0 ? (
                    <span className="text-[13px] text-muted">{t("nobody")}</span>
                  ) : (
                    <ul className="flex flex-wrap gap-1">
                      {r.others.slice(0, 4).map((o) => (
                        <li
                          key={o.id}
                          title={t("depth.otherTitle", {
                            name: name(o.id),
                            score: fixed(o.score),
                            xi: o.xi === 1 ? "first" : o.xi === 2 ? "second" : "none",
                          })}
                          className={`inline-flex items-center gap-1 rounded-[3px] px-1.5 py-0.5 text-[12px] ring-1 ring-line ${
                            o.xi ? "text-muted" : "bg-surface"
                          }`}
                        >
                          <PlayerLink id={o.id} cohort="squad" className="font-semibold hover:text-accent hover:underline">{lastName(name(o.id))}</PlayerLink>
                          <span className="tabular-nums">{fixed(o.score)}</span>
                          {o.xi === 1 && <span className="text-[10px] font-bold">{t("depth.firstBadge")}</span>}
                          {o.xi === 2 && <span className="text-[10px] font-bold">{t("depth.secondBadge")}</span>}
                        </li>
                      ))}
                      {r.others.length > 4 && (
                        <li className="px-1 py-0.5 text-[12px] text-muted">{t("depth.more", { count: r.others.length - 4 })}</li>
                      )}
                    </ul>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
