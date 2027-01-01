"use client";

import { toast } from "sonner";
import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { CalendarPlusIcon, VideoIcon, AudioLinesIcon, ClockFadingIcon, HistoryIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ColumnDef } from "@tanstack/react-table";
import {
  useMutation,
  useQueryClient,
  useQuery,
  useSuspenseQuery,
} from "@tanstack/react-query";

import { useTRPC } from "@/trpc/client";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/error-state";
import { useConfirm } from "@/hooks/use-confirm";
import { LoadingState } from "@/components/loading-state";
import { GeneratedAvatar } from "@/components/generated-avatar";
import { DataTable } from "@/components/data-table";
import { DataPagination } from "@/components/data-pagination";
import { EmptyState } from "@/components/empty-state";
import { NewMeetingDialog } from "@/modules/meetings/ui/components/new-meeting-dialog";
import { MeetingScheduleDisplay } from "@/modules/meetings/ui/components/meeting-schedule-display";
import { Input } from "@/components/ui/input";
import { formatDuration, formatMeetingDuration } from "@/lib/utils";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

import { UpdateAgentDialog } from "../components/update-agent-dialog";
import { AgentIdViewHeader } from "../components/agent-id-view-header";
import { MeetingStatus } from "@/modules/meetings/types";

interface Props {
  agentId: string;
}

const VOICE_LABELS: Record<string, string> = {
  alloy: "Alloy",
  ash: "Ash",
  ballad: "Ballad",
  coral: "Coral",
  echo: "Echo",
  sage: "Sage",
  shimmer: "Shimmer",
  verse: "Verse",
};

export const AgentIdView = ({ agentId }: Props) => {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [updateAgentDialogOpen, setUpdateAgentDialogOpen] = useState(false);
  const [newMeetingOpen, setNewMeetingOpen] = useState(false);
  const [versionHistoryOpen, setVersionHistoryOpen] = useState(false);
  const [meetingPage, setMeetingPage] = useState(1);
  const [meetingSearchInput, setMeetingSearchInput] = useState("");
  const [meetingSearch, setMeetingSearch] = useState("");
  const [meetingStatus, setMeetingStatus] = useState<MeetingStatus | undefined>();

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setMeetingSearch(meetingSearchInput);
    }, 300);

    return () => window.clearTimeout(timeoutId);
  }, [meetingSearchInput]);

  const { data, isFetching } = useSuspenseQuery(
    trpc.agents.getOne.queryOptions({
      id: agentId,
      page: meetingPage,
      pageSize: 10,
      search: meetingSearch || undefined,
      status: meetingStatus,
    })
  );
  const isMeetingHistoryLoading =
    isFetching || meetingSearchInput !== meetingSearch;

  const versionsQuery = useQuery({
    ...trpc.agents.listVersions.queryOptions({ agentId }),
    enabled: versionHistoryOpen,
  });

  const restoreVersion = useMutation(
    trpc.agents.restoreVersion.mutationOptions({
      onSuccess: async () => {
        await Promise.all([
          queryClient.invalidateQueries(
            trpc.agents.getOne.queryOptions({ id: agentId })
          ),
          queryClient.invalidateQueries(trpc.agents.getMany.pathFilter()),
          queryClient.invalidateQueries(
            trpc.agents.listVersions.queryOptions({ agentId })
          ),
        ]);
        toast.success("Agent restored");
      },
      onError: (error) => {
        toast.error(error.message);
      },
    })
  );

  const [RestoreConfirmation, confirmRestore] = useConfirm(
    "Restore this version?",
    "The agent name, instructions, and voice will be replaced. Restoring appends a new version and preserves history."
  );

  const handleRestoreVersion = async (versionId: string) => {
    const ok = await confirmRestore();
    if (!ok) return;
    await restoreVersion.mutateAsync({ agentId, versionId });
  };

  const meetingColumns = useMemo<ColumnDef<(typeof data.meetings.items)[number]>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Meeting name",
        cell: ({ row }) => (
          <Link
            href={`/meetings/${row.original.id}`}
            onClick={(event) => event.stopPropagation()}
            className="font-medium capitalize underline-offset-4 hover:underline"
          >
            {row.original.name}
          </Link>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <Badge variant="outline" className="capitalize">
            {row.original.status}
          </Badge>
        ),
      },
      {
        accessorKey: "createdAt",
        header: "Date and time",
        cell: ({ row }) => (
          <span className="whitespace-nowrap">
            {row.original.scheduledAt ? (
              <MeetingScheduleDisplay
                scheduledAt={row.original.scheduledAt}
                className="items-start"
              />
            ) : row.original.startedAt ? (
              format(row.original.startedAt, "MMM d, yyyy h:mm a")
            ) : (
              format(row.original.createdAt, "MMM d, yyyy h:mm a")
            )}
          </span>
        ),
      },
      {
        accessorKey: "duration",
        header: "Duration",
        cell: ({ row }) => (
          <Badge variant="outline" className="flex w-fit items-center gap-x-2">
            <ClockFadingIcon className="size-4 text-blue-700" />
            {formatMeetingDuration(row.original.duration)}
          </Badge>
        ),
      },
    ],
    []
  );

  const removeAgent = useMutation(
    trpc.agents.remove.mutationOptions({
      onSuccess: async () => {
        await Promise.all([
          queryClient.invalidateQueries(trpc.agents.getMany.pathFilter()),
          queryClient.invalidateQueries(trpc.dashboard.getOverview.queryOptions()),
          queryClient.invalidateQueries(trpc.meetings.pathFilter()),
        ]);
        router.push("/agents");
      },
      onError: (error) => {
        toast.error(error.message);
      },
    })
  );

  const [RemoveConfirmation, confirmRemove] = useConfirm(
    "Are you sure?",
    `This permanently deletes the agent. We will keep all associated meetings (${data.meetingCount}), including summaries, transcripts, and recordings. Select another agent to start upcoming meetings or use Ask AI. You cannot delete an agent with active or processing meetings.`
  );

  const handleRemoveAgent = async () => {
    const ok = await confirmRemove();
    if (!ok) return;
    await removeAgent.mutateAsync({ id: agentId });
  };

  const meetingCount = `${data.totalMeetings} ${data.totalMeetings === 1 ? "meeting" : "meetings"}`;
  const voice = data.voice || "alloy";

  return (
    <>
      <RemoveConfirmation />
      <RestoreConfirmation />
      <NewMeetingDialog
        open={newMeetingOpen}
        onOpenChange={setNewMeetingOpen}
        defaultAgent={{ id: agentId, name: data.name }}
      />
      <Sheet open={versionHistoryOpen} onOpenChange={setVersionHistoryOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto p-0 sm:max-w-xl">
          <SheetHeader className="border-b pr-12">
            <SheetTitle>Version History</SheetTitle>
            <SheetDescription>
              Review snapshots and restore a previous agent configuration.
            </SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-4 p-4">
            {versionsQuery.isPending ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Loading versions...
              </p>
            ) : versionsQuery.isError ? (
              <p className="py-8 text-center text-sm text-red-600">
                Could not load version history.
              </p>
            ) : versionsQuery.data.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No versions yet.
              </p>
            ) : (
              versionsQuery.data.map((version, index) => {
                const olderVersion = versionsQuery.data[index + 1];
                return (
                  <div key={version.id} className="rounded-lg border p-4">
                    <div className="mb-3 flex items-start justify-between gap-3">
                      <div>
                        <p className="font-medium">Version {version.versionNumber}</p>
                        <p className="text-xs text-muted-foreground">
                          {format(version.createdAt, "MMM d, yyyy h:mm a")}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={restoreVersion.isPending}
                        onClick={() => void handleRestoreVersion(version.id)}
                      >
                        Restore
                      </Button>
                    </div>
                    <div className="mb-3 grid gap-2 text-sm sm:grid-cols-2">
                      <div>
                        <span className="text-muted-foreground">Name:</span>{" "}
                        {version.name}
                      </div>
                      <div>
                        <span className="text-muted-foreground">Voice:</span>{" "}
                        {VOICE_LABELS[version.voice] ?? version.voice}
                      </div>
                    </div>
                    {olderVersion ? (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <p className="mb-1 text-xs font-medium text-muted-foreground">
                            Current snapshot
                          </p>
                          <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-neutral-50 p-2 text-xs">
                            {version.instructions}
                          </pre>
                        </div>
                        <div>
                          <p className="mb-1 text-xs font-medium text-muted-foreground">
                            Previous snapshot
                          </p>
                          <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-neutral-50 p-2 text-xs">
                            {olderVersion.instructions}
                          </pre>
                        </div>
                      </div>
                    ) : (
                      <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-neutral-50 p-2 text-xs">
                        {version.instructions}
                      </pre>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </SheetContent>
      </Sheet>
      <UpdateAgentDialog
        open={updateAgentDialogOpen}
        onOpenChange={setUpdateAgentDialogOpen}
        initialValues={data}
      />
      <div className="flex-1 py-4 px-4 md:px-8 flex flex-col gap-y-4">
        <AgentIdViewHeader
          agentId={agentId}
          agentName={data.name}
          onEdit={() => setUpdateAgentDialogOpen(true)}
          onRemove={handleRemoveAgent}
        />
        <div className="bg-white rounded-lg border">
          <div className="px-4 py-5 gap-y-5 flex flex-col col-span-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-x-3">
                <GeneratedAvatar
                  variant="botttsNeutral"
                  seed={data.name}
                  className="size-10 shrink-0"
                />
                <h2 className="break-words min-w-0 text-2xl font-medium">{data.name}</h2>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setVersionHistoryOpen(true)}
                >
                  <HistoryIcon aria-hidden="true" />
                  Version History
                </Button>
                <Button type="button" onClick={() => setNewMeetingOpen(true)}>
                  <CalendarPlusIcon aria-hidden="true" />
                  Schedule Meeting
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge asChild variant="outline" className="gap-x-2 [&>svg]:size-4">
                <Link
                  href={{ pathname: "/meetings", query: { agentId } }}
                  aria-label={`View ${meetingCount} for ${data.name}`}
                >
                  <VideoIcon className="text-blue-700" aria-hidden="true" />
                  {meetingCount}
                </Link>
              </Badge>
              <Badge variant="secondary" className="flex items-center gap-2">
                <AudioLinesIcon className="size-4" />
                Voice: {VOICE_LABELS[voice] ?? voice}
              </Badge>
            </div>
            <div className="flex flex-col gap-y-4">
              <p className="text-lg font-medium">Instructions</p>
              <p className="text-neutral-800">{data.instructions}</p>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {[
            ["Total Meetings", data.totalMeetings],
            ["Completed Meetings", data.completedMeetings],
            ["Upcoming Meetings", data.upcomingMeetings],
            ["Cancelled Meetings", data.cancelledMeetings],
            ["Total Call Duration", formatDuration(data.totalCallDuration)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border bg-white p-4">
              <p className="text-sm text-muted-foreground">{label}</p>
              <p className="mt-2 text-xl font-semibold">{value}</p>
            </div>
          ))}
        </div>
        <section className="rounded-lg border bg-white p-4 md:p-5">
          <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <h3 className="text-lg font-medium">Meeting history</h3>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                className="bg-white sm:w-56"
                placeholder="Filter by name"
                value={meetingSearchInput}
                onChange={(event) => {
                  setMeetingSearchInput(event.target.value);
                  setMeetingPage(1);
                }}
              />
              <select
                className="h-9 rounded-md border border-input bg-white px-3 text-sm"
                value={meetingStatus ?? ""}
                onChange={(event) => {
                  setMeetingStatus((event.target.value || undefined) as MeetingStatus | undefined);
                  setMeetingPage(1);
                }}
                aria-label="Filter meetings by status"
              >
                <option value="">All statuses</option>
                {Object.values(MeetingStatus).map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {isMeetingHistoryLoading ? (
            <div className="flex min-h-32 items-center justify-center text-sm text-muted-foreground">
              Loading meeting history...
            </div>
          ) : data.meetings.items.length > 0 ? (
            <>
              <DataTable
                data={data.meetings.items}
                columns={meetingColumns}
                onRowClick={(meeting) => router.push(`/meetings/${meeting.id}`)}
              />
              <DataPagination
                page={meetingPage}
                totalPages={data.meetings.totalPages}
                onPageChange={setMeetingPage}
              />
            </>
          ) : meetingSearch || meetingStatus ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No meetings match the selected filters.
            </p>
          ) : (
            <EmptyState
              title="No meetings yet"
              description="Meetings associated with this agent will appear here."
            />
          )}
        </section>
      </div>
    </>
  );
};

export const AgentsIdViewLoading = () => {
  return (
    <LoadingState
      title="Loading Agents"
      description="This may take a few seconds"
    />
  );
};
export const AgentsIdViewError = () => {
  return (
    <ErrorState
      title="Error Loading Agents"
      description="Something went wrong"
    />
  );
};
