import { PenLine, ScrollText } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import type { ActivityGuide } from "@/core/contracts";
import { Button } from "@/components/ui/Button";
import { cn } from "@/core/utils/cn";
import { useGuides } from "./api";
import type { GuideStart } from "./logic";
import { VerificationBadge } from "./Verification";

/** Guides about a zone or a build, with a way to write a new one already linked to it. */
export function LinkedGuides({
  guides: matches,
  start,
  className,
}: {
  guides: (g: ActivityGuide) => boolean;
  start: GuideStart;
  className?: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const guides = useGuides();
  const linked = (guides.data ?? []).filter(matches);
  return (
    <section
      className={cn("flex flex-col gap-1.5", className)}
      aria-label={t("activities.linked.title")}
    >
      <h3 className="text-[12.5px] font-medium text-fg-secondary">
        {t("activities.linked.title")}
      </h3>
      {linked.length > 0 && (
        <ul className="flex flex-col">
          {linked.map((g) => (
            <li key={g.id}>
              <Link
                to={`/activities/${g.id}`}
                className="flex items-center gap-2 rounded-control px-2 py-1 text-[13px] text-fg hover:bg-surface-hover [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-fg-muted"
              >
                <ScrollText aria-hidden />
                <span className="min-w-0 flex-1 truncate">{g.title}</span>
                <VerificationBadge verifiedOn={g.verifiedOn} compact />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => void navigate("/activities/new", { state: { guideStart: start } })}
        >
          <PenLine />
          {t("activities.linked.write")}
        </Button>
      </div>
    </section>
  );
}
