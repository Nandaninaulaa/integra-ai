import { createElement, type ReactNode } from "react";
import { CheckSquareIcon, LightbulbIcon } from "lucide-react";

import { summaryHeadingKind } from "../../utils/summary-heading";

export function SummaryHeading({ children }: { children?: ReactNode }) {
  const kind = summaryHeadingKind(children);
  if (!kind) {
    return createElement("h3", { className: "text-lg font-medium mb-6" }, children);
  }

  const Icon = kind === "actions" ? CheckSquareIcon : LightbulbIcon;
  return createElement(
    "h3",
    { className: "mb-4 mt-6 flex items-center gap-2 rounded-lg border bg-muted p-3 text-lg font-semibold" },
    createElement(Icon, { className: "size-5 shrink-0", "aria-hidden": true }),
    children
  );
}
