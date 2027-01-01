import { DEFAULT_PAGE } from "@/constants";

// Reject partial numbers such as "2.5" or "3abc" instead of truncating them.
export function parsePage(value: string): number {
  if (!/^\d+$/.test(value)) return DEFAULT_PAGE;
  const page = Number(value);
  return Number.isSafeInteger(page) && page >= 1 ? page : DEFAULT_PAGE;
}

export interface MeetingsFilterState<TStatus extends string = string> {
  search: string;
  page: number;
  status: TStatus | null;
  agentId: string;
  from: string;
  to: string;
}

export const hasActiveMeetingsFilters = <TStatus extends string = string>(
  filters: Pick<
    MeetingsFilterState<TStatus>,
    "search" | "status" | "agentId" | "from" | "to"
  >
): boolean =>
  Boolean(
    filters.search ||
      filters.status ||
      filters.agentId ||
      filters.from ||
      filters.to
  );

export const REVERSED_DATE_RANGE_MESSAGE =
  "Start date must be before or equal to the end date.";

/**
 * True when both dates are set and `from` is later than `to`. The values are
 * compared as instants, so different UTC offsets are handled. Open-ended
 * ranges are never reversed.
 */
export const isReversedDateRange = (
  from: string | null | undefined,
  to: string | null | undefined
): boolean => {
  if (!from || !to) return false;
  return new Date(from).getTime() > new Date(to).getTime();
};

export const getResetMeetingsFilters = <
  TStatus extends string = string,
>(): Partial<MeetingsFilterState<TStatus>> => ({
  search: "",
  status: null,
  agentId: "",
  from: "",
  to: "",
  page: DEFAULT_PAGE,
});

export type MeetingsFilterUpdate<TStatus extends string = string> = {
  search?: string | null;
  page?: number | null;
  status?: TStatus | null;
  agentId?: string | null;
  from?: string | null;
  to?: string | null;
};

export const resolveMeetingsFilterUpdate = <TStatus extends string = string>(
  oldState: MeetingsFilterState<TStatus>,
  update:
    | MeetingsFilterUpdate<TStatus>
    | null
    | ((
        old: MeetingsFilterState<TStatus>
      ) => MeetingsFilterUpdate<TStatus> | null)
): MeetingsFilterUpdate<TStatus> | null => {
  const resolved = typeof update === "function" ? update(oldState) : update;
  if (!resolved) return resolved;

  const resetsPagination =
    ("search" in resolved && resolved.search !== oldState.search) ||
    ("status" in resolved && resolved.status !== oldState.status) ||
    ("agentId" in resolved && resolved.agentId !== oldState.agentId);

  if (resetsPagination && !("page" in resolved)) {
    return {
      ...resolved,
      page: DEFAULT_PAGE,
    };
  }

  return resolved;
};

export interface AgentsFilterState {
  search: string;
  page: number;
}

export const resolveAgentsFilterUpdate = (
  oldState: AgentsFilterState,
  update:
    | Partial<AgentsFilterState>
    | null
    | ((old: AgentsFilterState) => Partial<AgentsFilterState> | null)
): Partial<AgentsFilterState> | null => {
  const resolved = typeof update === "function" ? update(oldState) : update;
  if (!resolved) return resolved;

  const resetsPagination =
    "search" in resolved && resolved.search !== oldState.search;

  if (resetsPagination && !("page" in resolved)) {
    return {
      ...resolved,
      page: DEFAULT_PAGE,
    };
  }

  return resolved;
};
