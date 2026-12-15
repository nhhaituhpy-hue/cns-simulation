import type { ScenarioParametersModuleId } from "@/lib/scenario-parameters";
import type { ScenarioRubric } from "../scenario-blueprint/types";
import { sensitiveText } from "../scenario-blueprint/validation";
import { analyzeAttemptEvidence } from "./attempt-feedback";
import { loadAiProviderConfig } from "../provider/config";
import { requestScenarioJson } from "../provider/client";
import type { Pool } from "pg";
import { processNextGeneration } from "../scenario-generation/worker";
import { claimPracticeHint, heartbeatPracticeHint, completePracticeHint, failPracticeHint } from "./practice-hints";
import { preparePracticeQuestion } from "./practice-question";
import { answerPracticeKnowledge } from "./practice-knowledge";
import { answerTrainingLogin } from "./practice-training-login";
import type { ManualCitation } from "../scenario-blueprint/types";

export async function runNextPracticeHint(pool: Pool, workerId: string, signal?: AbortSignal, deps: { provider?: HintProvider; heartbeatMs?: number } = {}) {
  return processNextGeneration({
    claim: async () => { const job = await claimPracticeHint(pool, workerId); return job ? { id: job.id, attemptToken: job.attemptToken, input: job, documents: null } : null; },
    heartbeat: job => heartbeatPracticeHint(pool, job.id, job.attemptToken),
    loadDocuments: async () => null,
    generate: (input, _documents, abort) => generatePracticeHint(input, { provider: deps.provider, signal: abort }),
    complete: (job, result) => completePracticeHint(pool, job.id, job.attemptToken, result),
    fail: job => failPracticeHint(pool, job.id, job.attemptToken),
    signal, heartbeatMs: deps.heartbeatMs,
  });
}
import type { AiMessage } from "../scenario-generation/prompt";

export interface PracticeHintResult {
  sourceMode: "ai-assisted" | "deterministic-only" | "knowledge-only";
  kind?: "answer" | "next-step";
  answer?: string;
  references?: ManualCitation[];
  summary: string;
  nextSteps: string[];
  notice: string;
}
export interface PracticeHintEvidence {
  moduleId: ScenarioParametersModuleId;
  definition: unknown;
  rubric: ScenarioRubric | null;
  payload: Record<string, unknown> | null;
  question: string;
}
export type HintProvider = (messages: AiMessage[], signal?: AbortSignal) => Promise<unknown>;
export async function generatePracticeHint(input: PracticeHintEvidence, deps: { provider?: HintProvider; signal?: AbortSignal } = {}): Promise<PracticeHintResult> {
  const prepared = preparePracticeQuestion(input.question);
  const provider = deps.provider ?? ((messages: AiMessage[], signal?: AbortSignal) => { const config = loadAiProviderConfig(); return requestScenarioJson({ ...config, maxTokens: 900, timeoutMs: Math.min(config.timeoutMs, 30_000) }, messages, signal); });
  if (prepared.kind === "blocked") return { sourceMode: "knowledge-only", kind: "answer", summary: "Hỗ trợ sử dụng simulator", nextSteps: [], answer: "Không hỗ trợ tra cứu credential hệ thống thật. Hãy hỏi về thao tác hoặc tài khoản huấn luyện của đúng simulator, không gửi mật khẩu cá nhân.", references: [], notice: "Giữ credential thật ngoài hàng đợi và provider." };
  if (prepared.kind === "training-login") return answerTrainingLogin(input.moduleId, prepared.question);
  if (prepared.kind === "knowledge") return answerPracticeKnowledge(input.moduleId, prepared.question, provider, deps.signal);
  const analysis = analyzeAttemptEvidence(input.moduleId, input.definition, input.payload, input.rubric);
  // Compatibility for queued jobs and old tabs only. The live guide runs locally.
  const steps = analysis.nextSteps.filter(text => !sensitiveText(text)).slice(0, 12);
  if (!steps.length) steps.push("Đối chiếu trạng thái hiện tại và nhật ký thao tác với mục tiêu của bài ôn tập.");
  const rubricNotice = input.rubric ? "Đối chiếu rubric đã công bố." : "Chưa có rubric công bố; chỉ đối chiếu trạng thái native, không suy quy trình hoặc số bước đúng.";
  return { sourceMode: "deterministic-only", kind: "next-step", summary: "Hướng dẫn theo kịch bản.",
    nextSteps: [analysis.solved ? "Đã đạt yêu cầu của kịch bản." : steps[0]], notice: rubricNotice };
}
