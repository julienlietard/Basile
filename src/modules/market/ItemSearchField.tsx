import { useState } from "react";
import { Search, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { CatalogItem } from "@/core/contracts";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { useItemSearch } from "./api";
import { ItemIcon } from "./ItemIcon";
import { itemName, tierLabel } from "./items";

/**
 * Picks one catalogue item: a search box while nothing is chosen, then the chosen item with a
 * way to clear it. `id` labels the search input (use with a Field).
 */
export function ItemSearchField({
  id,
  value,
  onChange,
  placeholder,
}: {
  id?: string;
  value: CatalogItem | null;
  onChange: (item: CatalogItem | null) => void;
  placeholder?: string;
}) {
  const { t, i18n } = useTranslation();
  const [text, setText] = useState("");
  const query = text.trim();
  const results = useItemSearch(query, null, null, value === null && query.length >= 2);

  if (value) {
    return (
      <div className="flex h-9 items-center gap-2 rounded-control border border-line bg-bg px-2">
        <ItemIcon itemId={value.itemId} size={26} />
        {tierLabel(value) && (
          <span className="tabular font-display text-[13px] text-secondary">
            {tierLabel(value)}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate text-sm text-fg">
          {itemName(value, i18n.language)}
        </span>
        <Button
          size="icon"
          variant="ghost"
          className="size-7"
          aria-label={t("itemSearch.clear")}
          onClick={() => {
            onChange(null);
            setText("");
          }}
        >
          <X />
        </Button>
      </div>
    );
  }
  const options = (results.data ?? []).slice(0, 8);
  return (
    <div className="relative">
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted"
      />
      <Input
        id={id}
        className="pl-9"
        value={text}
        placeholder={placeholder ?? t("itemSearch.placeholder")}
        onChange={(e) => setText(e.target.value)}
        autoComplete="off"
      />
      {query.length >= 2 && options.length > 0 && (
        <ul
          aria-label={t("itemSearch.results")}
          className="absolute inset-x-0 top-10 z-20 max-h-72 overflow-y-auto rounded-control border border-line-subtle bg-surface-raised p-1 shadow-float"
        >
          {options.map((item) => (
            <li key={item.itemId}>
              <button
                type="button"
                onClick={() => onChange(item)}
                className="flex w-full items-center gap-2 rounded-chip px-2 py-1 text-left text-[13px] hover:bg-surface-hover"
              >
                <ItemIcon itemId={item.itemId} size={26} />
                {tierLabel(item) && (
                  <span className="tabular w-7 font-display text-secondary">{tierLabel(item)}</span>
                )}
                <span className="truncate text-fg">{itemName(item, i18n.language)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
