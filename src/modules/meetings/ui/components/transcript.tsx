
import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, RefreshCw, SearchIcon } from "lucide-react";
import Highlighter from "react-highlight-words";
import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "@/trpc/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarImage } from "@/components/ui/avatar";
import { generateAvatarUri } from "@/lib/avatar";
import { formatTranscriptTimestamp } from "./format-transcript-timestamp";

interface Props {
  meetingId: string;
  currentTimeMs?: number | null;
  onTimestampClick?: (timestampMs: number) => void;
}

export const Transcript = ({
  meetingId,
  currentTimeMs = null,
  onTimestampClick,
}: Props) => {
  const trpc = useTRPC();

  const { data, isPending, isError, refetch, isRefetching } =
    useQuery(
      trpc.meetings.getTranscript.queryOptions({ id: meetingId })
    );

  const [searchQuery, setSearchQuery] = useState("");
  const [autoScrollEnabled, setAutoScrollEnabled] = useState(true);
  const activeSegmentRef = useRef<HTMLDivElement>(null);
  const normalizedSearchQuery = searchQuery.trim().toLowerCase();

  const filteredData = useMemo(
    () =>
      (data ?? [])
        .map((item, index) => ({ item, index }))
        .filter(({ item }) =>
          item.text.toLowerCase().includes(normalizedSearchQuery)
        ),
    [data, normalizedSearchQuery]
  );

  const activeSegmentIndex = useMemo(() => {
    if (typeof currentTimeMs !== "number" || !Number.isFinite(currentTimeMs)) {
      return -1;
    }

    return (
      data?.findIndex(
        (item) =>
          currentTimeMs >= item.start_ts && currentTimeMs < item.stop_ts
      ) ?? -1
    );
  }, [currentTimeMs, data]);

  const activeSegment = activeSegmentIndex >= 0
    ? data?.[activeSegmentIndex]
    : undefined;
  const activeSegmentMatchesSearch =
    !normalizedSearchQuery ||
    Boolean(
      activeSegment?.text.toLowerCase().includes(normalizedSearchQuery)
    );

  useEffect(() => {
    if (
      !autoScrollEnabled ||
      activeSegmentIndex < 0 ||
      !activeSegmentMatchesSearch
    ) {
      return;
    }

    // Only scroll when the active segment changes, not on every video timeupdate.
    activeSegmentRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  }, [activeSegmentIndex, activeSegmentMatchesSearch, autoScrollEnabled]);

  return (
    <div className="bg-white rounded-lg border px-4 py-5 flex flex-col gap-y-4 w-full">
      <p className="text-sm font-medium">Transcript</p>

      {!isPending && !isError && data?.length !== 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative">
            <Input
              placeholder="Search Transcript"
              aria-label="Search transcript"
              className="pl-7 h-9 w-[240px]"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <SearchIcon className="size-4 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={autoScrollEnabled}
            aria-label="Toggle auto-scroll with playback"
            onClick={() => setAutoScrollEnabled((enabled) => !enabled)}
          >
            Auto-scroll with playback: {autoScrollEnabled ? "On" : "Off"}
          </Button>
        </div>
      )}

      <ScrollArea className="h-[min(70vh,600px)] w-full">
        <div className="flex flex-col gap-y-4">
          {isPending && (
            <div
              role="status"
              aria-label="Loading transcript"
              className="space-y-4"
            >
              <Loader2
                className="size-5 animate-spin text-muted-foreground"
                aria-hidden="true"
              />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          )}

          {isError && (
            <div
              role="alert"
              className="flex flex-col items-start gap-3 rounded-md border p-4"
            >
              <p className="text-sm text-muted-foreground">
                We couldn’t load this transcript. Please try again.
              </p>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => refetch()}
                disabled={isRefetching}
              >
                <RefreshCw
                  className="mr-2 size-4"
                  aria-hidden="true"
                />
                {isRefetching ? "Retrying…" : "Retry"}
              </Button>
            </div>
          )}

          {!isPending && !isError && data?.length === 0 && (
            <p className="text-sm text-muted-foreground" role="status">
              No transcript is available for this meeting.
            </p>
          )}

          {!isPending &&
            !isError &&
            data?.length !== 0 &&
            filteredData.length === 0 && (
              <p className="text-sm text-muted-foreground" role="status">
                No transcript segments match your search.
              </p>
            )}

          {filteredData.map(({ item, index }) => {
            const timestamp = formatTranscriptTimestamp(item.start_ts);
            const isActiveSegment = index === activeSegmentIndex;

            return (
              <div
                key={`${item.start_ts}-${index}`}
                ref={isActiveSegment ? activeSegmentRef : null}
                aria-current={isActiveSegment ? "true" : undefined}
                className={`flex flex-col gap-y-2 hover:bg-muted p-4 rounded-md border transition-colors ${
                  isActiveSegment
                    ? "border-blue-500 bg-blue-50 ring-1 ring-blue-200"
                    : ""
                }`}
              >
                <div className="flex gap-x-2 items-center">
                  <Avatar className="size-6">
                    <AvatarImage
                      src={
                        item.user.image ??
                        generateAvatarUri({
                          seed: item.user.name,
                          variant: "initials",
                        })
                      }
                      alt={item.user.name}
                    />
                  </Avatar>

                  <p className="text-sm font-medium">
                    {item.user.name}
                  </p>

                  {timestamp && (
                    <button
                      type="button"
                      onClick={() => onTimestampClick?.(item.start_ts)}
                      disabled={!onTimestampClick}
                      aria-label={`Jump to recording at ${timestamp}`}
                      title="Jump to this moment in the recording"
                      className="text-xs text-blue-600 font-medium underline underline-offset-2 hover:text-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 rounded disabled:cursor-default disabled:no-underline"
                    >
                      {timestamp}
                    </button>
                  )}
                </div>

                <Highlighter
                  className="text-sm text-neutral-700"
                  highlightClassName="bg-yellow-200"
                  searchWords={normalizedSearchQuery ? [normalizedSearchQuery] : []}
                  autoEscape={true}
                  textToHighlight={item.text}
                />
              </div>
            );
          })}
        </div>
      </ScrollArea>
    </div>
  );
};
