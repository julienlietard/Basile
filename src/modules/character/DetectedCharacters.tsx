import { useState } from "react";
import { Plus, ScanSearch } from "lucide-react";
import { useTranslation } from "react-i18next";
import { REGIONS, type Region } from "@/core/contracts";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Field";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toast } from "@/core/stores/toast";
import { cn } from "@/core/utils/cn";
import { useCreateProfile } from "@/modules/profile/api";
import { useSettings } from "@/modules/settings/api";
import { useDetectedCharacters } from "./api";

/**
 * Characters found in the game's settings on this PC that have no profile yet: one click
 * creates the profile, then the official data is synchronised automatically.
 */
export function DetectedCharacters({ className }: { className?: string }) {
  const { t } = useTranslation();
  const detected = useDetectedCharacters();
  const settings = useSettings();
  const create = useCreateProfile();
  const errorMessage = useErrorMessage();
  const [chosen, setChosen] = useState<Region | null>(null);
  const region = chosen ?? settings.data?.defaultRegion ?? "europe";

  const missing = (detected.data ?? []).filter((c) => c.profileId === null);
  if (missing.length === 0) return null;

  return (
    <section
      aria-label={t("character.detectedTitle")}
      className={cn("rounded-panel border border-primary/25 bg-primary-soft px-5 py-4", className)}
    >
      <div className="flex flex-wrap items-center gap-3">
        <ScanSearch className="size-4 text-primary" aria-hidden />
        <h2 className="text-sm font-medium text-fg">{t("character.detectedTitle")}</h2>
        <label className="ml-auto flex items-center gap-2 text-[13px] text-fg-secondary">
          {t("character.server")}
          <span className="w-36">
            <Select
              className="h-8"
              value={region}
              onChange={(e) => setChosen(e.target.value as Region)}
            >
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {t(`regions.${r}`)}
                </option>
              ))}
            </Select>
          </span>
        </label>
      </div>
      <p className="mt-1 max-w-[68ch] text-[13px] text-fg-secondary">
        {t("character.detectedBody")}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {missing.map((c) => (
          <Button
            key={c.name}
            variant="primary"
            disabled={create.isPending}
            onClick={() =>
              create.mutate(
                {
                  characterName: c.name,
                  region,
                  externalCharacterId: null,
                  guildName: null,
                  notes: null,
                },
                {
                  onSuccess: () => {
                    toast.success(t("character.created", { name: c.name }));
                    void detected.refetch();
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                },
              )
            }
          >
            <Plus />
            {t("character.createFor", { name: c.name })}
          </Button>
        ))}
      </div>
    </section>
  );
}
