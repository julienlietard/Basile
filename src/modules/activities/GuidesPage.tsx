import { useMemo, useState } from "react";
import { Plus, ScrollText, Search, Star } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import type { Activity, ActivityGuide } from "@/core/contracts";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { cn } from "@/core/utils/cn";
import { formatAge } from "@/modules/market/freshness";
import { useGuides } from "./api";
import { FavoriteGuideButton } from "./GuideActions";
import {
  ACTIVITY_FAMILIES,
  FAMILIES,
  countByActivity,
  filterGuides,
  needsCheck,
  type GuideFilters,
} from "./logic";
import { VerificationBadge } from "./Verification";

type Shelf = "all" | "favorites" | "toCheck" | Activity;

function shelfFilters(shelf: Shelf, text: string): GuideFilters {
  return {
    text,
    activity: shelf === "all" || shelf === "favorites" || shelf === "toCheck" ? null : shelf,
    favoritesOnly: shelf === "favorites",
    toCheckOnly: shelf === "toCheck",
  };
}

function ShelfButton({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex h-7.5 w-full items-center gap-2 rounded-control px-2.5 text-left text-[13px] transition-colors",
        active
          ? "bg-surface-raised font-medium text-fg shadow-panel"
          : count === 0
            ? "text-fg-muted hover:bg-surface-hover"
            : "text-fg-secondary hover:bg-surface-hover hover:text-fg",
      )}
    >
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className="tabular text-[12px] text-fg-muted">{count}</span>
    </button>
  );
}

/** Activities grouped by kind, with how many guides each has. */
function Shelves({
  guides,
  shelf,
  onShelf,
}: {
  guides: ActivityGuide[];
  shelf: Shelf;
  onShelf: (s: Shelf) => void;
}) {
  const { t } = useTranslation();
  const counts = countByActivity(guides);
  return (
    <nav aria-label={t("activities.shelves")} className="flex flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <ShelfButton
          active={shelf === "all"}
          label={t("activities.all")}
          count={guides.length}
          onClick={() => onShelf("all")}
        />
        <ShelfButton
          active={shelf === "favorites"}
          label={t("activities.favorites")}
          count={guides.filter((g) => g.favorite).length}
          onClick={() => onShelf("favorites")}
        />
        <ShelfButton
          active={shelf === "toCheck"}
          label={t("activities.toCheck")}
          count={guides.filter((g) => needsCheck(g)).length}
          onClick={() => onShelf("toCheck")}
        />
      </div>
      {FAMILIES.map((family) => (
        <div key={family} className="flex flex-col gap-0.5">
          <p className="px-2.5 pb-1 text-[12px] text-fg-muted">
            {t(`activities.families.${family}`)}
          </p>
          {ACTIVITY_FAMILIES[family].map((a) => (
            <ShelfButton
              key={a}
              active={shelf === a}
              label={t(`activities.kinds.${a}`)}
              count={counts[a] ?? 0}
              onClick={() => onShelf(a)}
            />
          ))}
        </div>
      ))}
    </nav>
  );
}

function GuideRow({ guide }: { guide: ActivityGuide }) {
  const { t, i18n } = useTranslation();
  return (
    <li className="flex items-start gap-3 border-t border-line-subtle px-3 py-3 first:border-t-0">
      <FavoriteGuideButton guide={guide} />
      <div className="min-w-0 flex-1 pt-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <Link
            to={`/activities/${guide.id}`}
            className="text-sm font-medium text-fg underline-offset-2 hover:underline"
          >
            {guide.title}
          </Link>
          <Badge tone="secondary">{t(`activities.kinds.${guide.activity}`)}</Badge>
          {guide.tags.map((tag) => (
            <Badge key={tag}>{tag}</Badge>
          ))}
        </div>
        {guide.summary && (
          <p className="mt-1 line-clamp-2 max-w-[80ch] text-[13px] text-fg-secondary">
            {guide.summary}
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 pt-1">
        <VerificationBadge verifiedOn={guide.verifiedOn} />
        <p className="text-[12px] text-fg-muted">
          {t("activities.updated", { date: formatAge(guide.updatedAt, i18n.language) ?? "" })}
        </p>
      </div>
    </li>
  );
}

/** The player's own guides, by activity. */
export function GuidesPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const guides = useGuides();
  const [shelf, setShelf] = useState<Shelf>("all");
  const [text, setText] = useState("");
  const all = useMemo(() => guides.data ?? [], [guides.data]);
  const visible = useMemo(() => filterGuides(all, shelfFilters(shelf, text)), [all, shelf, text]);

  const activity = shelf === "all" || shelf === "favorites" || shelf === "toCheck" ? null : shelf;
  const createButton = (
    <Button
      variant="primary"
      onClick={() =>
        void navigate("/activities/new", activity ? { state: { guideStart: { activity } } } : {})
      }
    >
      <Plus />
      {t("activities.create")}
    </Button>
  );

  return (
    <Page>
      <PageHeader
        title={t("activities.title")}
        subtitle={t("activities.subtitle")}
        actions={createButton}
      />
      {guides.isLoading ? (
        <LoadingState />
      ) : guides.error ? (
        <ErrorState error={guides.error} onRetry={() => void guides.refetch()} />
      ) : all.length === 0 ? (
        <EmptyState
          icon={<ScrollText />}
          title={t("activities.emptyTitle")}
          body={t("activities.emptyBody")}
          action={createButton}
        />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
          <Shelves guides={all} shelf={shelf} onShelf={setShelf} />
          <div className="min-w-0">
            <div className="relative mb-3">
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted"
              />
              <Input
                type="search"
                aria-label={t("activities.searchLabel")}
                placeholder={t("activities.searchPlaceholder")}
                className="pl-9"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </div>
            <p className="mb-2 text-[12px] text-fg-muted" aria-live="polite">
              {t("activities.count", { count: visible.length })}
            </p>
            {visible.length === 0 ? (
              <EmptyState
                icon={shelf === "favorites" ? <Star /> : undefined}
                title={t("activities.noMatchTitle")}
                body={t("activities.noMatchBody")}
              />
            ) : (
              <Panel>
                <ul aria-label={t("activities.listLabel")}>
                  {visible.map((g) => (
                    <GuideRow key={g.id} guide={g} />
                  ))}
                </ul>
              </Panel>
            )}
          </div>
        </div>
      )}
    </Page>
  );
}
