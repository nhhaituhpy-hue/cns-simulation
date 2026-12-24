"use client";

import type { ScenarioParametersModuleId } from "@/lib/scenario-parameters";
import { usePracticeSubmission, type PracticeSubmissionController } from "./attempt-feedback-client";
import { AttemptFeedbackResult } from "./attempt-feedback-result";
import { useScenarioStore } from "@/stores/scenario-store";

export interface PracticeFeedbackButtonProps {
  moduleId: ScenarioParametersModuleId;
  scenarioId: string;
  scenarioName?: string;
  getPayload: () => Record<string, unknown> | null;
  buttonClassName?: string;
  attemptKey?: string | number | null;
  onRestart?: () => boolean | void;
  submission?: PracticeSubmissionController;
  hideSubmit?: boolean;
}

export function PracticeFeedbackButton(props: PracticeFeedbackButtonProps) {
  const identity = useScenarioStore((state) => state.sessionIdentity);
  return props.submission
    ? <PracticeFeedbackControls key={JSON.stringify([identity, props.moduleId, props.scenarioId])} {...props} submission={props.submission} />
    : <StandalonePracticeFeedback key={JSON.stringify([identity, props.moduleId, props.scenarioId])} {...props} />;
}

function StandalonePracticeFeedback(props: PracticeFeedbackButtonProps) {
  const submission = usePracticeSubmission(props);
  return <PracticeFeedbackControls key={props.attemptKey ?? "current"} {...props} submission={submission} />;
}

function PracticeFeedbackControls({
  buttonClassName,
  onRestart,
  submission,
  hideSubmit = false,
}: PracticeFeedbackButtonProps & { submission: PracticeSubmissionController }) {
  return (
    <>
      {submission.submissionId ? <>
        <AttemptFeedbackResult target={{ practiceSubmissionId: submission.submissionId }} />
        {onRestart ? <button type="button" onClick={() => { if (onRestart() !== false) submission.reset(); }} className={buttonClassName}>Bắt đầu lượt ôn tập mới</button> : null}
      </> : !hideSubmit ? (
        <button type="button" disabled={submission.pending} onClick={() => void submission.submit()} className={buttonClassName ?? "inline-flex min-h-10 items-center justify-center rounded-full border border-[#0284c7] bg-[#e0f2fe] px-4 py-2 text-xs font-semibold text-[#0369a1] hover:bg-[#bae6fd] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284c7] disabled:opacity-60"}>
          {submission.pending ? "Đang nộp bài…" : "Nộp bài ôn tập"}
        </button>
      ) : null}
      {submission.error ? <p role="alert">{submission.error}</p> : null}
    </>
  );
}
