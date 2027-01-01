import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import {
  canRetrySummary,
  isTranscriptTimeoutFailure,
  TRANSCRIPT_TIMEOUT_MESSAGE,
} from "../../utils/summary-processing";
import type { MeetingGetOne } from "../../types";

export const ProcessingState = ({
  meeting,
  onRetry,
  isRetrying,
  error,
}: {
  meeting: MeetingGetOne;
  onRetry: () => void;
  isRetrying: boolean;
  error?: string;
}) => {
  const retryable = canRetrySummary(meeting);
  const timedOut = isTranscriptTimeoutFailure(meeting);

  let title = "Generating summary";
  let description =
    "Your transcript is being processed. This may take a few minutes.";

  if (timedOut && !retryable) {
    title = "Transcript unavailable";
    description = TRANSCRIPT_TIMEOUT_MESSAGE;
  } else if (timedOut && retryable) {
    title = "Transcript available — ready to retry";
    description =
      "The transcript arrived after processing timed out. You can retry summary generation now.";
  } else if (retryable) {
    title = "Summary generation failed";
    description = "We couldn't generate a summary. You can retry now.";
  }

  return (
    <div className="bg-white rounded-lg px-4 py-5 flex flex-col gap-y-8 items-center justify-center">
      <EmptyState
        image="/processing.svg"
        title={title}
        description={description}
      />
      {retryable && (
        <Button onClick={onRetry} disabled={isRetrying}>
          {isRetrying && <Loader2 className="mr-2 size-4 animate-spin" />}
          Retry Summary
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
};
