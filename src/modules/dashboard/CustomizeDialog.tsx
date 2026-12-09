import { useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DashboardWidget, WidgetLayoutEntry } from "@/core/contracts";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toast } from "@/core/stores/toast";
import { moveItem, useSaveDashboardLayout } from "./api";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  widgets: DashboardWidget[];
}

function Editor({ widgets, onDone }: { widgets: DashboardWidget[]; onDone: () => void }) {
  const { t } = useTranslation();
  const [layout, setLayout] = useState<WidgetLayoutEntry[]>(() =>
    widgets.map(({ key, enabled }) => ({ key, enabled })),
  );
  const save = useSaveDashboardLayout();
  const errorMessage = useErrorMessage();

  return (
    <>
      <ul className="flex flex-col gap-1">
        {layout.map((entry, index) => {
          const name = t(`dashboard.widgets.${entry.key}`);
          const id = `widget-${entry.key}`;
          return (
            <li
              key={entry.key}
              className="flex items-center gap-3 rounded-control border border-line-subtle bg-bg px-3 py-2"
            >
              <input
                id={id}
                type="checkbox"
                checked={entry.enabled}
                aria-label={t("dashboard.show", { name })}
                onChange={(e) =>
                  setLayout((l) =>
                    l.map((w, i) => (i === index ? { ...w, enabled: e.target.checked } : w)),
                  )
                }
                className="size-4 accent-(--bn-primary-fill)"
              />
              <label
                htmlFor={id}
                className={
                  entry.enabled ? "flex-1 text-sm text-fg" : "flex-1 text-sm text-fg-muted"
                }
              >
                {name}
              </label>
              <Button
                variant="ghost"
                size="icon"
                disabled={index === 0}
                aria-label={t("dashboard.moveUp", { name })}
                onClick={() => setLayout((l) => moveItem(l, index, -1))}
              >
                <ArrowUp />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                disabled={index === layout.length - 1}
                aria-label={t("dashboard.moveDown", { name })}
                onClick={() => setLayout((l) => moveItem(l, index, 1))}
              >
                <ArrowDown />
              </Button>
            </li>
          );
        })}
      </ul>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button
          variant="primary"
          disabled={save.isPending}
          onClick={() =>
            save.mutate(layout, {
              onSuccess: () => {
                toast.success(t("dashboard.layoutSaved"));
                onDone();
              },
              onError: (e) => toast.error(errorMessage(e)),
            })
          }
        >
          {save.isPending ? t("common.saving") : t("common.save")}
        </Button>
      </div>
    </>
  );
}

export function CustomizeDialog({ open, onOpenChange, widgets }: Props) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("dashboard.customizeTitle")}
      description={t("dashboard.customizeDescription")}
    >
      {open && <Editor widgets={widgets} onDone={() => onOpenChange(false)} />}
    </Dialog>
  );
}
