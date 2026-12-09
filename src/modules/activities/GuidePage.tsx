import { useState } from "react";
import { ArrowLeft, Check, Pencil, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import type { ActivityGuide } from "@/core/contracts";
import { Page } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toAppError } from "@/core/ipc/invoke";
import { toast } from "@/core/stores/toast";
import { useBuilds } from "@/modules/builds/api";
import { useWorld } from "@/modules/world/api";
import { ZoneDot } from "@/modules/world/ZoneDot";
import { useZoneFacts } from "@/modules/world/useZoneFacts";
import { useGuide, useSetGuideVerified } from "./api";
import { DeleteGuideButton, FavoriteGuideButton } from "./GuideActions";
import { localToday, parseBody, type BodyBlock } from "./logic";
import { VerificationLine } from "./Verification";

function BackLink() {
  const { t } = useTranslation();
  return (
    <Link
      to="/activities"
      className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-fg-secondary hover:text-fg [&_svg]:size-4"
    >
      <ArrowLeft aria-hidden />
      {t("activities.back")}
    </Link>
  );
}

function Block({ block }: { block: BodyBlock }) {
  switch (block.kind) {
    case "heading":
      return (
        <h2 className="mt-6 font-display text-[19px] leading-snug text-fg first:mt-0">
          {block.text}
        </h2>
      );
    case "bullets":
      return (
        <ul className="mt-2.5 flex list-disc flex-col gap-1 pl-5 marker:text-fg-muted">
          {block.items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      );
    case "steps":
      return (
        <ol className="mt-2.5 flex list-decimal flex-col gap-1 pl-5 marker:text-fg-muted marker:tabular-nums">
          {block.items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ol>
      );
    case "paragraph":
      return <p className="mt-2.5 whitespace-pre-line first:mt-0">{block.text}</p>;
  }
}

/** Things to check before going: ticked on screen only, all unticked next time. */
function Checklist({ steps }: { steps: string[] }) {
  const { t } = useTranslation();
  const [done, setDone] = useState<ReadonlySet<number>>(new Set());
  const toggle = (i: number) =>
    setDone((d) => {
      const next = new Set(d);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  return (
    <Panel className="pb-4">
      <PanelHeader
        title={t("activities.detail.checklist")}
        actions={
          done.size > 0 ? (
            <Button size="sm" variant="ghost" onClick={() => setDone(new Set())}>
              <RotateCcw />
              {t("activities.detail.uncheck")}
            </Button>
          ) : null
        }
      />
      <p className="-mt-1 px-5 pb-2 text-[12.5px] text-fg-muted" aria-live="polite">
        {t("activities.detail.checked", { done: done.size, total: steps.length })}
      </p>
      <ul className="flex flex-col px-3">
        {steps.map((step, i) => (
          <li key={i}>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-control px-2 py-1.5 text-[13.5px] hover:bg-surface-hover">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 accent-(--bn-primary-fill)"
                checked={done.has(i)}
                onChange={() => toggle(i)}
              />
              <span className={done.has(i) ? "text-fg-muted line-through" : "text-fg"}>{step}</span>
            </label>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function LinkedBuilds({ ids }: { ids: string[] }) {
  const { t } = useTranslation();
  const builds = useBuilds();
  // A build deleted since simply stops showing.
  const linked = (builds.data ?? []).filter((b) => ids.includes(b.id));
  if (linked.length === 0) return null;
  return (
    <Panel className="pb-3">
      <PanelHeader title={t("activities.detail.builds")} />
      <ul className="flex flex-col px-3">
        {linked.map((b) => (
          <li key={b.id}>
            <Link
              to={`/builds/${b.id}`}
              className="flex items-center gap-2 rounded-control px-2 py-1.5 text-[13.5px] text-fg hover:bg-surface-hover"
            >
              <span className="min-w-0 flex-1 truncate">{b.name}</span>
              <Badge>{t(`builds.contents.${b.content}`)}</Badge>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function LinkedZones({ ids }: { ids: string[] }) {
  const { t } = useTranslation();
  const world = useWorld();
  const facts = useZoneFacts();
  if (ids.length === 0) return null;
  const zones = new Map((world.data?.zones ?? []).map((z) => [z.zoneId, z]));
  return (
    <Panel className="pb-3">
      <PanelHeader title={t("activities.detail.zones")} />
      {zones.size === 0 && !world.isLoading && (
        <p className="-mt-1 px-5 pb-2 text-[12.5px] text-fg-muted">
          {t("activities.detail.zonesNoMap")}
        </p>
      )}
      <ul className="flex flex-col px-3">
        {ids.map((id) => {
          const zone = zones.get(id);
          return (
            <li key={id}>
              {zone ? (
                <Link
                  to="/world"
                  state={{ zoneId: id }}
                  className="flex items-center gap-2 rounded-control px-2 py-1.5 text-[13.5px] hover:bg-surface-hover"
                >
                  <ZoneDot pvp={zone.pvp} />
                  <span className="min-w-0 flex-1 truncate text-fg">{zone.name}</span>
                  <span className="shrink-0 text-[12px] text-fg-muted">{facts(zone)}</span>
                </Link>
              ) : (
                <p className="px-2 py-1.5 text-[13px] text-fg-muted">
                  {t("activities.detail.unknownZone", { id })}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function GuideView({ guide }: { guide: ActivityGuide }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const errorMessage = useErrorMessage();
  const setVerified = useSetGuideVerified();
  const blocks = parseBody(guide.body);
  const today = localToday();
  const checkedToday = guide.verifiedOn === today;

  return (
    <>
      <header className="flex flex-wrap items-start gap-x-6 gap-y-3 pb-5">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[30px] leading-[1.15] font-medium text-fg">
            {guide.title}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge tone="secondary">{t(`activities.kinds.${guide.activity}`)}</Badge>
            {guide.tags.map((tag) => (
              <Badge key={tag}>{tag}</Badge>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <FavoriteGuideButton guide={guide} />
          <Button onClick={() => void navigate(`/activities/${guide.id}/edit`)}>
            <Pencil aria-hidden />
            {t("common.edit")}
          </Button>
          <DeleteGuideButton guide={guide} onDeleted={() => void navigate("/activities")} />
        </div>
      </header>

      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-panel border border-line-subtle bg-surface/70 px-4 py-3">
        <div className="min-w-0 flex-1">
          <VerificationLine verifiedOn={guide.verifiedOn} />
        </div>
        <Button
          size="sm"
          variant={checkedToday ? "ghost" : "secondary"}
          disabled={checkedToday || setVerified.isPending}
          onClick={() =>
            setVerified.mutate(
              { id: guide.id, verifiedOn: today },
              {
                onSuccess: () => toast.success(t("activities.toast.verified")),
                onError: (e) => toast.error(errorMessage(e)),
              },
            )
          }
        >
          <Check />
          {checkedToday ? t("activities.verify.doneToday") : t("activities.verify.action")}
        </Button>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel className="px-6 py-5">
          {guide.summary && (
            <p className="mb-4 max-w-[68ch] text-[15px] leading-relaxed text-fg">{guide.summary}</p>
          )}
          {blocks.length > 0 ? (
            <div className="max-w-[68ch] text-[14px] leading-relaxed text-fg-secondary">
              {blocks.map((b, i) => (
                <Block key={i} block={b} />
              ))}
            </div>
          ) : (
            <p className="text-[13.5px] text-fg-muted">{t("activities.detail.noBody")}</p>
          )}
          {guide.source && (
            <p className="mt-6 border-t border-line-subtle pt-3 text-[12.5px] text-fg-muted">
              {t("activities.detail.source")}{" "}
              <span className="text-fg-secondary select-text">{guide.source}</span>
            </p>
          )}
        </Panel>
        <div className="flex flex-col gap-4">
          {guide.checklist.length > 0 && <Checklist key={guide.id} steps={guide.checklist} />}
          <LinkedBuilds ids={guide.buildIds} />
          <LinkedZones ids={guide.zoneIds} />
        </div>
      </div>
    </>
  );
}

export function GuidePage() {
  const { t } = useTranslation();
  const { guideId = "" } = useParams();
  const guide = useGuide(guideId);
  return (
    <Page>
      <BackLink />
      {guide.isLoading ? (
        <LoadingState />
      ) : guide.error ? (
        toAppError(guide.error).code === "not_found" ? (
          <EmptyState
            title={t("activities.detail.notFoundTitle")}
            body={t("activities.detail.notFoundBody")}
          />
        ) : (
          <ErrorState error={guide.error} onRetry={() => void guide.refetch()} />
        )
      ) : guide.data ? (
        <GuideView guide={guide.data} />
      ) : null}
    </Page>
  );
}
