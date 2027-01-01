import {
  createLoader,
  parseAsString,
  parseAsStringEnum,
} from "nuqs/server";

import { pageParam } from "@/lib/page-param";

import { MeetingStatus } from "./types";

export const filtersSearchParams = {
  search: parseAsString.withDefault("").withOptions({ clearOnDefault: true }),
  page: pageParam,
  status: parseAsStringEnum(Object.values(MeetingStatus)),
  agentId: parseAsString.withDefault("").withOptions({ clearOnDefault: true }),
  from: parseAsString.withDefault("").withOptions({ clearOnDefault: true }),
  to: parseAsString.withDefault("").withOptions({ clearOnDefault: true }),
};

export const loadSearchParams = createLoader(filtersSearchParams);
