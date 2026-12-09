import { useMemo, useState } from "react";
import { Columns2, Plus, Search, Shirt, Swords, Trophy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import {
  BUILD_CONTENTS,
  EQUIPMENT_SLOTS,
  GROUP_SIZES,
  type Build,
  type BuildContent,
  type GroupSize,
} from "@/core/contracts";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { formatAge } from "@/modules/market/freshness";
import { ItemIcon } from "@/modules/market/ItemIcon";
import { itemName, tierLabel } from "@/modules/market/items";
import { useBuilds } from "./api";
import { BuildMenu, FavoriteButton } from "./BuildActions";
import { CatalogGate } from "./CatalogGate";
import { filterBuilds, slotOf } from "./logic";
import { useWornBuild } from "./useWornBuild";

function BuildRow({ build }: { build: Build }) {
  const { t, i18n } = useTranslation();
  const weapon = slotOf(build, "main_hand");
  return (
    <li className="flex items-center gap-3 border-t border-line-subtle px-3 py-3 first:border-t-0">
      <FavoriteButton build={build} />
      {weapon ? (
        <ItemIcon itemId={weapon.itemId} quality={weapon.quality} size={44} />
      ) : (
        <span
          aria-hidden
          className="size-11 shrink-0 rounded-control border border-dashed border-line"
        />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <Link
            to={`/builds/${build.id}`}
            className="truncate text-sm font-medium text-fg underline-offset-2 hover:underline"
          >
            {build.name}
          </Link>
          <Badge tone="secondary">{t(`builds.contents.${build.content}`)}</Badge>
          {build.groupSize && <Badge>{t(`builds.groups.${build.groupSize}`)}</Badge>}
          {build.tags.map((tag) => (
            <Badge key={tag}>{tag}</Badge>
          ))}
        </div>
        <p className="mt-1 truncate text-[12.5px] text-fg-secondary">
          {weapon ? (
            <>
              {weapon.item && tierLabel(weapon.item) && (
                <span className="tabular mr-1.5 font-display text-secondary">
                  {tierLabel(weapon.item)}
                </span>
              )}
              {weapon.item ? itemName(weapon.item, i18n.language) : weapon.itemId}
            </>
          ) : (
            <span className="text-fg-muted">{t("builds.noWeapon")}</span>
          )}
        </p>
      </div>
      <div className="hidden text-right sm:block">
        <p className="tabular text-[12.5px] text-fg-secondary">
          {t("builds.slotsFilled", { filled: build.slots.length, total: EQUIPMENT_SLOTS.length })}
        </p>
        <p className="text-[12px] text-fg-muted">
          {t("builds.updated", { date: formatAge(build.updatedAt, i18n.language) ?? "" })}
        </p>
      </div>
      <BuildMenu build={build} />
    </li>
  );
}

export function BuildsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const builds = useBuilds();
  const [text, setText] = useState("");
  const [content, setContent] = useState<BuildContent | null>(null);
  const [groupSize, setGroupSize] = useState<GroupSize | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const all = useMemo(() => builds.data ?? [], [builds.data]);
  const visible = useMemo(
    () => filterBuilds(all, { text, content, groupSize, favoritesOnly }),
    [all, text, content, groupSize, favoritesOnly],
  );

  const worn = useWornBuild();
  const createButton = (
    <Button variant="primary" onClick={() => void navigate("/builds/new")}>
      <Plus />
      {t("builds.create")}
    </Button>
  );
  // From the gear worn in game, unless it is already a saved build (then: where it is).
  const fromGear = !worn.draft ? null : worn.savedAs ? (
    <Link
      to={`/builds/${worn.savedAs.id}`}
      className="inline-flex h-9 items-center gap-1.5 rounded-control px-2 text-[13px] text-fg-secondary hover:text-fg [&_svg]:size-4"
    >
      <Shirt aria-hidden />
      {t("buildsFromGear.saved", { name: worn.savedAs.name })}
    </Link>
  ) : (
    <Button onClick={() => void navigate("/builds/new?from=gear")}>
      <Shirt />
      {t("buildsFromGear.action")}
    </Button>
  );

  return (
    <Page>
      <PageHeader
        title={t("builds.title")}
        subtitle={t("builds.subtitle")}
        actions={
          <>
            {fromGear}
            <Button onClick={() => void navigate("/meta")}>
              <Trophy />
              {t("meta.open")}
            </Button>
            <Button disabled={all.length < 2} onClick={() => void navigate("/builds/compare")}>
              <Columns2 />
              {t("builds.compareAction")}
            </Button>
            {createButton}
          </>
        }
      />
      <CatalogGate className="pt-0" />
      {builds.isLoading ? (
        <LoadingState />
      ) : builds.error ? (
        <ErrorState error={builds.error} onRetry={() => void builds.refetch()} />
      ) : all.length === 0 ? (
        <EmptyState
          icon={<Swords />}
          title={t("builds.emptyTitle")}
          body={t("builds.emptyBody")}
          action={createButton}
        />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <div className="relative min-w-64 flex-1">
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted"
              />
              <Input
                type="search"
                aria-label={t("builds.searchLabel")}
                placeholder={t("builds.searchPlaceholder")}
                className="pl-9"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </div>
            <Field label={t("builds.content")} className="w-36">
              {(p) => (
                <Select
                  {...p}
                  value={content ?? ""}
                  onChange={(e) => setContent((e.target.value || null) as BuildContent | null)}
                >
                  <option value="">{t("builds.all")}</option>
                  {BUILD_CONTENTS.map((c) => (
                    <option key={c} value={c}>
                      {t(`builds.contents.${c}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t("builds.groupSize")} className="w-36">
              {(p) => (
                <Select
                  {...p}
                  value={groupSize ?? ""}
                  onChange={(e) => setGroupSize((e.target.value || null) as GroupSize | null)}
                >
                  <option value="">{t("builds.all")}</option>
                  {GROUP_SIZES.map((g) => (
                    <option key={g} value={g}>
                      {t(`builds.groups.${g}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <label className="flex h-9 items-center gap-2 text-[13px] text-fg-secondary">
              <input
                type="checkbox"
                className="size-4 accent-(--bn-primary-fill)"
                checked={favoritesOnly}
                onChange={(e) => setFavoritesOnly(e.target.checked)}
              />
              {t("builds.favoritesOnly")}
            </label>
          </div>
          <p className="mb-2 text-[12px] text-fg-muted" aria-live="polite">
            {t("builds.count", { count: visible.length })}
          </p>
          {visible.length === 0 ? (
            <EmptyState title={t("builds.noMatchTitle")} body={t("builds.noMatchBody")} />
          ) : (
            <Panel>
              <ul aria-label={t("builds.title")}>
                {visible.map((b) => (
                  <BuildRow key={b.id} build={b} />
                ))}
              </ul>
            </Panel>
          )}
        </>
      )}
    </Page>
  );
}
