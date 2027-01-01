import { createParser } from "nuqs/server";

import { DEFAULT_PAGE } from "@/constants";
import { parsePage } from "@/lib/filters";

export const pageParam = createParser<number>({ parse: parsePage, serialize: String })
  .withDefault(DEFAULT_PAGE)
  .withOptions({ clearOnDefault: true });
