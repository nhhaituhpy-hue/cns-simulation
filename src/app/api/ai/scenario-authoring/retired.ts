// Old tabs must not read a draft, enqueue a retry or mutate stored jobs.
export function scenarioAiRetired() {
  return Response.json(
    { code: "AI_SCENARIO_RETIRED", error: "Tính năng tạo kịch bản bằng AI đã ngừng hoạt động." },
    { status: 410, headers: { "Cache-Control": "private, no-store" } },
  );
}
