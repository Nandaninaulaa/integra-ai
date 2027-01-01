import { resolveAgentsFilterUpdate, AgentsFilterState } from "@/lib/filters";

import { useQueryStates } from "nuqs";

import { filtersSearchParams } from "../params";

export { resolveAgentsFilterUpdate };
export type { AgentsFilterState };

export const useAgentsFilter = () => {
  const [filters, setQueryStates] = useQueryStates(filtersSearchParams);

  const setFilters: typeof setQueryStates = (values, options) => {
    return setQueryStates((old) => {
      return resolveAgentsFilterUpdate(old as unknown as AgentsFilterState, values as unknown as Partial<AgentsFilterState>);
    }, options);
  };

  return [filters, setFilters] as const;
};

