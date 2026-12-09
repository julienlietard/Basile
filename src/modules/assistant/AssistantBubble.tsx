import { useRef, useState } from "react";
import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useAppearance } from "@/core/stores/appearance";
import { cn } from "@/core/utils/cn";
import { AssistantFace } from "./AssistantFace";

/**
 * Floating bubble reserved for the future assistant. No AI yet (postponed): opening it only
 * says what is coming. It can be hidden here and brought back from Settings.
 */
export function AssistantBubble() {
  const { t } = useTranslation();
  const visible = useAppearance((s) => s.assistantBubble);
  const hide = useAppearance((s) => s.setAssistantBubble);
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);

  if (!visible) return null;
  const mood = open ? "attentive" : hovered ? "happy" : "idle";

  return (
    <RadixDialog.Root open={open} onOpenChange={setOpen} modal={false}>
      <RadixDialog.Trigger asChild>
        <button
          ref={anchor}
          type="button"
          aria-label={t("assistant.bubbleLabel")}
          onPointerEnter={() => setHovered(true)}
          onPointerLeave={() => setHovered(false)}
          className={cn(
            "fixed right-6 bottom-6 z-30 flex size-14 animate-bubble-in items-center justify-center rounded-panel border border-line-subtle bg-surface-raised shadow-float",
            "transition-[transform,box-shadow] duration-(--bn-duration-slow) ease-spring hover:-translate-y-0.5 active:scale-95",
          )}
        >
          <AssistantFace anchor={anchor} mood={mood} />
        </button>
      </RadixDialog.Trigger>
      <RadixDialog.Portal>
        <RadixDialog.Content
          onInteractOutside={(e) => {
            if (anchor.current?.contains(e.target as Node)) e.preventDefault();
          }}
          className="fixed right-6 bottom-24 z-40 w-[320px] origin-bottom-right animate-menu-in rounded-panel border border-line-subtle bg-surface p-5 shadow-float"
        >
          <div className="flex items-start gap-2">
            <RadixDialog.Title className="flex-1 text-[15px] font-semibold text-fg">
              {t("assistant.title")}
            </RadixDialog.Title>
            <Badge tone="info">{t("assistant.soon")}</Badge>
            <RadixDialog.Close asChild>
              <Button
                variant="ghost"
                size="icon"
                className="-mt-1.5 -mr-2"
                aria-label={t("common.close")}
              >
                <X />
              </Button>
            </RadixDialog.Close>
          </div>
          <RadixDialog.Description className="mt-2 text-[13px] leading-relaxed text-fg-secondary">
            {t("assistant.body")}
          </RadixDialog.Description>
          <p className="mt-2 text-[12.5px] text-fg-muted">{t("assistant.privacy")}</p>
          <div className="mt-4 flex justify-end">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setOpen(false);
                hide(false);
              }}
            >
              {t("assistant.hide")}
            </Button>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
