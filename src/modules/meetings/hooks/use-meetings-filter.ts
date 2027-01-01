import {
  resolveMeetingsFilterUpdate,
  MeetingsFilterState,
} from "@/lib/filters";

import { useQueryStates } from "nuqs";

import { filtersSearchParams } from "../params";
import type { MeetingStatus } from "../types";

export { resolveMeetingsFilterUpdate };
export type { MeetingsFilterState };

export const useMeetingsFilters = () => {
  const [filters, setQueryStates] = useQueryStates(filtersSearchParams);

  const setFilters: typeof setQueryStates = (values, options) => {
    return setQueryStates((old) => {
      return resolveMeetingsFilterUpdate<MeetingStatus>(old, values);
    }, options);
  };

  return [filters, setFilters] as const;
};
