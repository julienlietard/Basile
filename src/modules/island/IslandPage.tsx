import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  Box,
  Hammer,
  House,
  Leaf,
  MoreHorizontal,
  PawPrint,
  Pencil,
  Plus,
  Sprout,
  Trash2,
  Wheat,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  BUILDINGS,
  type Building,
  type CatalogItem,
  type IslandInput,
  type IslandKind,
  type IslandView,
  type PlotInput,
  type PlotView,
} from "@/core/contracts";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog, Dialog } from "@/components/ui/Dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from "@/components/ui/Menu";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toast } from "@/core/stores/toast";
import { formatCalendarDate, formatNumber } from "@/core/utils/format";
import { usePricesMany } from "@/modules/crafting/api";
import { useDefaultMarketRegion } from "@/modules/market/api";
import { ItemIcon } from "@/modules/market/ItemIcon";
import { ItemSearchField } from "@/modules/market/ItemSearchField";
import { itemName } from "@/modules/market/items";
import { today } from "@/modules/networth/validation";
import { useActiveProfile } from "@/modules/profile/api";
import {
  useAddHarvest,
  useCreateIsland,
  useDeleteHarvest,
  useDeleteIsland,
  useIslands,
  useUpdateIsland,
} from "./api";
import { daysBefore, daysBetween, harvestTotals, instantSaleValue } from "./logic";

const BUILDING_ICONS: Record<Building, ReactNode> = {
  farm: <Wheat aria-hidden />,
  herb_garden: <Leaf aria-hidden />,
  pasture: <PawPrint aria-hidden />,
  kennel: <PawPrint aria-hidden />,
  house: <House aria-hidden />,
  workshop: <Hammer aria-hidden />,
  other: <Box aria-hidden />,
};

/** Value of the island's last 30 days of harvests, at the moment's best buy orders. */
const SUMMARY_DAYS = 30;

const toPlotInput = (p: PlotView): PlotInput => ({
  id: p.id,
  building: p.building,
  cropItemId: p.cropItemId,
  plantedOn: p.plantedOn,
  notes: p.notes,
});

const islandInput = (island: IslandView, plots: PlotInput[]): IslandInput => ({
  name: island.name,
  kind: island.kind,
  level: island.level,
  notes: island.notes,
  plots,
});

function IslandDialog({
  island,
  profileId,
  onClose,
}: {
  island: IslandView | null;
  profileId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const create = useCreateIsland();
  const update = useUpdateIsland();
  const [name, setName] = useState(island?.name ?? "");
  const [kind, setKind] = useState<IslandKind>(island?.kind ?? "personal");
  const [level, setLevel] = useState(island?.level ? String(island.level) : "");
  const [notes, setNotes] = useState(island?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const pending = create.isPending || update.isPending;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(t("validation.required"));
      return;
    }
    const input: IslandInput = {
      name,
      kind,
      level: level ? Number(level) : null,
      notes: notes.trim() || null,
      plots: island?.plots.map(toPlotInput) ?? [],
    };
    const done = {
      onSuccess: () => {
        toast.success(t(island ? "island.toast.updated" : "island.toast.created"));
        onClose();
      },
      onError: (err: unknown) => toast.error(errorMessage(err)),
    };
    if (island) update.mutate({ id: island.id, input }, done);
    else create.mutate({ profileId, input }, done);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(island ? "island.editTitle" : "island.createTitle")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" type="submit" form="island-form" disabled={pending}>
            {t(island ? "common.save" : "common.create")}
          </Button>
        </>
      }
    >
      <form id="island-form" onSubmit={submit} className="flex flex-col gap-4">
        <Field label={t("island.name")} error={error ?? undefined}>
          {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("island.kind")}>
            {(p) => (
              <Select {...p} value={kind} onChange={(e) => setKind(e.target.value as IslandKind)}>
                <option value="personal">{t("island.kinds.personal")}</option>
                <option value="guild">{t("island.kinds.guild")}</option>
              </Select>
            )}
          </Field>
          <Field label={t("island.level")} optional>
            {(p) => (
              <Select {...p} value={level} onChange={(e) => setLevel(e.target.value)}>
                <option value="">{t("common.notProvided")}</option>
                {[1, 2, 3, 4, 5, 6].map((l) => (
                  <option key={l} value={l}>
                    {t("island.levelN", { level: l })}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label={t("island.notes")} optional>
          {(p) => <Textarea {...p} value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
      </form>
    </Dialog>
  );
}

function PlotDialog({
  island,
  plot,
  onClose,
}: {
  island: IslandView;
  /** `null` to add a plot. */
  plot: PlotView | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const update = useUpdateIsland();
  const [building, setBuilding] = useState<Building>(plot?.building ?? "farm");
  const [crop, setCrop] = useState<CatalogItem | null>(plot?.crop ?? null);
  // The id itself: kept as is when the catalogue does not know it and the user changes nothing.
  const [cropId, setCropId] = useState<string | null>(plot?.cropItemId ?? null);
  const pickCrop = (item: CatalogItem | null) => {
    setCrop(item);
    setCropId(item?.itemId ?? null);
  };
  const [plantedOn, setPlantedOn] = useState(plot?.plantedOn ?? (plot ? "" : today()));
  const [notes, setNotes] = useState(plot?.notes ?? "");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const edited: PlotInput = {
      id: plot?.id ?? null,
      building,
      cropItemId: cropId,
      plantedOn: plantedOn || null,
      notes: notes.trim() || null,
    };
    const plots = plot
      ? island.plots.map((p) => (p.id === plot.id ? edited : toPlotInput(p)))
      : [...island.plots.map(toPlotInput), edited];
    update.mutate(
      { id: island.id, input: islandInput(island, plots) },
      {
        onSuccess: () => {
          toast.success(t("island.toast.plotSaved"));
          onClose();
        },
        onError: (err) => toast.error(errorMessage(err)),
      },
    );
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(plot ? "island.plot.editTitle" : "island.plot.addTitle")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" type="submit" form="plot-form" disabled={update.isPending}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      <form id="plot-form" onSubmit={submit} className="flex flex-col gap-4">
        <Field label={t("island.plot.building")}>
          {(p) => (
            <Select
              {...p}
              value={building}
              onChange={(e) => setBuilding(e.target.value as Building)}
            >
              {BUILDINGS.map((b) => (
                <option key={b} value={b}>
                  {t(`island.buildings.${b}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("island.plot.crop")} hint={t("island.plot.cropHint")} optional>
          {(p) => <ItemSearchField id={p.id} value={crop} onChange={pickCrop} />}
        </Field>
        <Field label={t("island.plot.plantedOn")} optional>
          {(p) => (
            <Input
              {...p}
              type="date"
              value={plantedOn}
              max={today()}
              onChange={(e) => setPlantedOn(e.target.value)}
            />
          )}
        </Field>
        <Field label={t("island.notes")} optional>
          {(p) => <Input {...p} value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
      </form>
    </Dialog>
  );
}

function PlotCard({
  plot,
  index,
  onEdit,
  onRemove,
}: {
  plot: PlotView;
  index: number;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { t, i18n } = useTranslation();
  const label = t("island.plot.label", {
    building: t(`island.buildings.${plot.building}`),
    n: index + 1,
  });
  return (
    <li
      aria-label={label}
      className="flex flex-col gap-2 rounded-control border border-line-subtle bg-surface-raised/60 p-3"
    >
      <div className="flex items-center gap-2 text-[12.5px] text-fg-secondary [&_svg]:size-4">
        {BUILDING_ICONS[plot.building]}
        <span className="flex-1">{label}</span>
        <Button
          size="icon"
          variant="ghost"
          className="size-7"
          aria-label={t("island.plot.edit", { plot: label })}
          onClick={onEdit}
        >
          <Pencil />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className="size-7"
          aria-label={t("island.plot.remove", { plot: label })}
          onClick={onRemove}
        >
          <Trash2 />
        </Button>
      </div>
      {plot.crop ? (
        <div className="flex items-center gap-2.5">
          <ItemIcon itemId={plot.crop.itemId} size={40} />
          <div className="min-w-0">
            <p className="truncate text-sm text-fg">{itemName(plot.crop, i18n.language)}</p>
            {plot.plantedOn && (
              <p className="text-[12px] text-fg-muted">
                {t("island.plot.since", {
                  date: formatCalendarDate(plot.plantedOn, i18n.language) ?? "",
                  count: daysBetween(plot.plantedOn, today()),
                })}
              </p>
            )}
          </div>
        </div>
      ) : (
        <p className="text-[13px] text-fg-muted">
          {plot.cropItemId ? plot.cropItemId : t("island.plot.empty")}
        </p>
      )}
    </li>
  );
}

function HarvestForm({ island }: { island: IslandView }) {
  const { t, i18n } = useTranslation();
  const errorMessage = useErrorMessage();
  const add = useAddHarvest();
  const [date, setDate] = useState(today());
  const [plotId, setPlotId] = useState("");
  const [item, setItem] = useState<CatalogItem | null>(null);
  const [quantity, setQuantity] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const qty = Number(quantity.replace(/\s/gu, ""));
    if (!item || !Number.isInteger(qty) || qty <= 0) {
      setError(t("island.harvest.invalid"));
      return;
    }
    setError(null);
    add.mutate(
      {
        islandId: island.id,
        input: { harvestedOn: date, plotId: plotId || null, itemId: item.itemId, quantity: qty },
      },
      {
        onSuccess: () => {
          toast.success(t("island.toast.harvestAdded"));
          setItem(null);
          setQuantity("");
        },
        onError: (err) => toast.error(errorMessage(err)),
      },
    );
  };

  return (
    <form
      onSubmit={submit}
      className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[140px_minmax(0,1fr)_minmax(0,1.4fr)_110px_auto]"
    >
      <Field label={t("island.harvest.date")}>
        {(p) => (
          <Input
            {...p}
            type="date"
            value={date}
            max={today()}
            onChange={(e) => setDate(e.target.value)}
          />
        )}
      </Field>
      <Field label={t("island.harvest.plot")} optional>
        {(p) => (
          <Select {...p} value={plotId} onChange={(e) => setPlotId(e.target.value)}>
            <option value="">{t("island.harvest.noPlot")}</option>
            {island.plots.map((plot, i) => (
              <option key={plot.id} value={plot.id}>
                {t("island.plot.label", {
                  building: t(`island.buildings.${plot.building}`),
                  n: i + 1,
                })}
                {plot.crop ? ` (${itemName(plot.crop, i18n.language)})` : ""}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t("island.harvest.item")} error={error ?? undefined}>
        {(p) => <ItemSearchField id={p.id} value={item} onChange={setItem} />}
      </Field>
      <Field label={t("island.harvest.quantity")}>
        {(p) => (
          <Input
            {...p}
            inputMode="numeric"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        )}
      </Field>
      <Button type="submit" variant="primary" disabled={add.isPending}>
        <Plus />
        {t("island.harvest.add")}
      </Button>
    </form>
  );
}

function HarvestSummary({ island }: { island: IslandView }) {
  const { t, i18n } = useTranslation();
  const region = useDefaultMarketRegion();
  const since = daysBefore(today(), SUMMARY_DAYS);
  const totals = useMemo(() => harvestTotals(island.harvests, since), [island.harvests, since]);
  const ids = useMemo(() => totals.map((x) => x.itemId).slice(0, 40), [totals]);
  const prices = usePricesMany(ids, region);
  const num = (n: number) => formatNumber(n, i18n.language) ?? "";
  if (totals.length === 0) return null;
  const rows = totals.map((total) => {
    const unit = instantSaleValue(
      prices.data?.find((p) => p.itemId === total.itemId)?.prices ?? [],
    );
    return { ...total, unit, value: unit === null ? null : unit * total.quantity };
  });
  const known = rows.filter((r) => r.value !== null);
  const sum = known.reduce((s, r) => s + (r.value ?? 0), 0);
  return (
    <div>
      <h3 className="text-[13px] font-semibold text-fg-secondary">
        {t("island.summary.title", { days: SUMMARY_DAYS })}
      </h3>
      <table className="mt-2 w-full border-collapse text-[13px]">
        <thead>
          <tr className="text-left text-[12px] text-fg-muted">
            <th scope="col" className="pb-1.5 font-medium">
              {t("island.harvest.item")}
            </th>
            <th scope="col" className="pb-1.5 text-right font-medium">
              {t("island.harvest.quantity")}
            </th>
            <th scope="col" className="pb-1.5 text-right font-medium">
              {t("island.summary.unit")}
            </th>
            <th scope="col" className="pb-1.5 text-right font-medium">
              {t("island.summary.value")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.itemId} className="border-t border-line-subtle">
              <th scope="row" className="py-1.5 text-left font-normal">
                <span className="flex items-center gap-2">
                  <ItemIcon itemId={r.itemId} size={28} />
                  <span className="text-fg">
                    {r.item ? itemName(r.item, i18n.language) : r.itemId}
                  </span>
                </span>
              </th>
              <td className="tabular py-1.5 text-right text-fg">{num(r.quantity)}</td>
              <td className="tabular py-1.5 text-right">
                {r.unit === null ? (
                  <span className="text-fg-muted">{t("common.noData")}</span>
                ) : (
                  num(r.unit)
                )}
              </td>
              <td className="tabular py-1.5 text-right text-fg">
                {r.value === null ? (
                  <span className="text-fg-muted">{t("common.noData")}</span>
                ) : (
                  num(r.value)
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[13px] text-fg">
        {t("island.summary.total", { value: num(sum) })}
        {known.length < rows.length && (
          <span className="ml-1.5 text-fg-muted">
            {t("island.summary.missing", { count: rows.length - known.length })}
          </span>
        )}
      </p>
      <p className="mt-1 text-[12px] text-fg-muted">{t("island.summary.hint")}</p>
    </div>
  );
}

function IslandSection({ island, profileId }: { island: IslandView; profileId: string }) {
  const { t, i18n } = useTranslation();
  const errorMessage = useErrorMessage();
  const update = useUpdateIsland();
  const remove = useDeleteIsland();
  const removeHarvest = useDeleteHarvest();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [plotDialog, setPlotDialog] = useState<{ plot: PlotView | null } | null>(null);
  const plotLabel = (id: string | null) => {
    const i = island.plots.findIndex((p) => p.id === id);
    const plot = island.plots[i];
    return plot
      ? t("island.plot.label", { building: t(`island.buildings.${plot.building}`), n: i + 1 })
      : "—";
  };

  return (
    <Panel className="pb-5">
      <PanelHeader
        icon={<Sprout />}
        title={island.name}
        actions={
          <>
            <Badge tone="secondary">{t(`island.kinds.${island.kind}`)}</Badge>
            {island.level && <Badge>{t("island.levelN", { level: island.level })}</Badge>}
            <MenuRoot>
              <MenuTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={t("island.actions", { name: island.name })}
                >
                  <MoreHorizontal />
                </Button>
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem icon={<Pencil />} onSelect={() => setEditing(true)}>
                  {t("common.edit")}
                </MenuItem>
                <MenuItem icon={<Trash2 />} tone="danger" onSelect={() => setDeleting(true)}>
                  {t("common.delete")}
                </MenuItem>
              </MenuContent>
            </MenuRoot>
          </>
        }
      />
      <div className="flex flex-col gap-6 px-5">
        {island.notes && (
          <p className="max-w-[68ch] text-[13px] text-fg-secondary">{island.notes}</p>
        )}
        <section aria-label={t("island.plots")}>
          <div className="mb-2 flex items-center gap-2">
            <h3 className="flex-1 text-[13px] font-semibold text-fg-secondary">
              {t("island.plotsCount", { count: island.plots.length })}
            </h3>
            <Button size="sm" onClick={() => setPlotDialog({ plot: null })}>
              <Plus />
              {t("island.plot.add")}
            </Button>
          </div>
          {island.plots.length === 0 ? (
            <p className="text-[13px] text-fg-muted">{t("island.noPlots")}</p>
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {island.plots.map((plot, i) => (
                <PlotCard
                  key={plot.id}
                  plot={plot}
                  index={i}
                  onEdit={() => setPlotDialog({ plot })}
                  onRemove={() =>
                    update.mutate(
                      {
                        id: island.id,
                        input: islandInput(
                          island,
                          island.plots.filter((p) => p.id !== plot.id).map(toPlotInput),
                        ),
                      },
                      { onError: (e) => toast.error(errorMessage(e)) },
                    )
                  }
                />
              ))}
            </ul>
          )}
        </section>

        <section aria-label={t("island.harvests")} className="flex flex-col gap-4">
          <h3 className="text-[13px] font-semibold text-fg-secondary">{t("island.harvests")}</h3>
          <HarvestForm island={island} />
          <HarvestSummary island={island} />
          {island.harvests.length > 0 && (
            <table className="w-full border-collapse text-[13px]">
              <caption className="pb-1.5 text-left text-[12px] text-fg-muted">
                {t("island.harvest.recent")}
              </caption>
              <tbody>
                {island.harvests.slice(0, 20).map((h) => (
                  <tr key={h.id} className="border-t border-line-subtle">
                    <td className="py-1.5 pr-3 text-fg-secondary">
                      {formatCalendarDate(h.harvestedOn, i18n.language)}
                    </td>
                    <td className="py-1.5 pr-3 text-fg-muted">{plotLabel(h.plotId)}</td>
                    <th scope="row" className="py-1.5 pr-3 text-left font-normal text-fg">
                      {h.item ? itemName(h.item, i18n.language) : h.itemId}
                    </th>
                    <td className="tabular py-1.5 pr-3 text-right text-fg">
                      ×{formatNumber(h.quantity, i18n.language)}
                    </td>
                    <td className="w-8 py-1 text-right">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        aria-label={t("island.harvest.remove")}
                        onClick={() =>
                          removeHarvest.mutate(h.id, {
                            onError: (e) => toast.error(errorMessage(e)),
                          })
                        }
                      >
                        <Trash2 />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      {editing && (
        <IslandDialog island={island} profileId={profileId} onClose={() => setEditing(false)} />
      )}
      {plotDialog && (
        <PlotDialog island={island} plot={plotDialog.plot} onClose={() => setPlotDialog(null)} />
      )}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t("island.deleteTitle", { name: island.name })}
        body={t("island.deleteBody")}
        confirmLabel={t("common.delete")}
        pending={remove.isPending}
        onConfirm={() =>
          remove.mutate(island.id, {
            onSuccess: () => {
              toast.success(t("island.toast.deleted"));
              setDeleting(false);
            },
            onError: (e) => toast.error(errorMessage(e)),
          })
        }
      />
    </Panel>
  );
}

/** The player's islands: plots, what grows there, and the harvest log. */
export function IslandPage() {
  const { t } = useTranslation();
  const { profile, isLoading } = useActiveProfile();
  const islands = useIslands(profile?.id ?? null);
  const [creating, setCreating] = useState(false);

  return (
    <Page>
      <PageHeader
        title={t("island.title")}
        subtitle={t("island.subtitle")}
        actions={
          profile && (
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus />
              {t("island.create")}
            </Button>
          )
        }
      />
      {isLoading || islands.isLoading ? (
        <LoadingState />
      ) : !profile ? (
        <EmptyState
          icon={<Sprout />}
          title={t("island.noProfile")}
          body={t("island.noProfileBody")}
        />
      ) : islands.error ? (
        <ErrorState error={islands.error} onRetry={() => void islands.refetch()} />
      ) : (islands.data ?? []).length === 0 ? (
        <EmptyState
          icon={<Sprout />}
          title={t("island.emptyTitle")}
          body={t("island.emptyBody")}
          action={
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus />
              {t("island.create")}
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          {islands.data?.map((island) => (
            <IslandSection key={island.id} island={island} profileId={profile.id} />
          ))}
        </div>
      )}
      {creating && profile && (
        <IslandDialog island={null} profileId={profile.id} onClose={() => setCreating(false)} />
      )}
    </Page>
  );
}
