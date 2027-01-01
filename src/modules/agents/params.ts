import { createLoader, parseAsString } from "nuqs/server";

import { pageParam } from "@/lib/page-param";

export const filtersSearchParams = {
    search: parseAsString.withDefault("").withOptions({ clearOnDefault: true }),
    page: pageParam,
}

export const loadSearchParams = createLoader(filtersSearchParams);