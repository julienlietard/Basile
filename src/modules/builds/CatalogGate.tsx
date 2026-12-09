import { PackageOpen } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toast } from "@/core/stores/toast";
import { useCatalogStatus, useImportCatalog } from "@/modules/market/api";

/**
 * Explains why the catalogue is needed and downloads it. Renders nothing once it has what the
 * screen needs: equipment slots (builds) or recipes (crafting).
 */
export function CatalogGate({
  className,
  need = "equipment",
}: {
  className?: string;
  need?: "equipment" | "recipes";
}) {
  const { t } = useTranslation();
  const status = useCatalogStatus();
  const importCatalog = useImportCatalog();
  const errorMessage = useErrorMessage();
  const ready = need === "recipes" ? status.data?.recipeCount : status.data?.equipmentCount;
  if (!status.data || (ready ?? 0) > 0) return null;
  const outdated = status.data.itemCount > 0;
  return (
    <EmptyState
      className={className}
      icon={<PackageOpen />}
      title={t(outdated ? "builds.catalog.outdatedTitle" : "builds.catalog.missingTitle")}
      body={t(outdated ? "builds.catalog.outdatedBody" : "builds.catalog.missingBody")}
      action={
        <Button
          variant="primary"
          disabled={importCatalog.isPending}
          onClick={() =>
            importCatalog.mutate(undefined, {
              onSuccess: (s) => toast.success(t("market.catalog.imported", { count: s.itemCount })),
              onError: (e) => toast.error(errorMessage(e)),
            })
          }
        >
          {importCatalog.isPending
            ? t("builds.catalog.downloading")
            : t(outdated ? "builds.catalog.update" : "builds.catalog.download")}
        </Button>
      }
    />
  );
}
