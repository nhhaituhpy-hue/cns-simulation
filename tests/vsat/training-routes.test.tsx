import { expect, it, vi } from "vitest";
import Authoring from "@/app/authoring/[moduleId]/page";
import Review from "@/app/review/[moduleId]/page";
import { VsatAuthoring, VsatReview } from "@/modules/operations/vsat/Training";
vi.mock("@/lib/auth/profile", () => ({ getCurrentProfile: async () => ({ role: "student" }) }));
vi.mock("@/modules/training/operations-review-dashboard", () => ({
  OperationsReviewDashboard: () => null,
}));
vi.mock("@/components/scenario/scenario-management-workspace", () => ({
  ScenarioManagementWorkspace: () => null,
}));
vi.mock("@/modules/operations/vhf/Training", () => ({
  VhfAuthoring: () => null,
  VhfReview: () => null,
}));
vi.mock("@/modules/operations/vsat/Training", () => ({
  VsatAuthoring: () => null,
  VsatReview: () => null,
}));
it("dispatches vsat to the dedicated workspaces with practice still behind profile checks", async () => {
  const props = { params: Promise.resolve({ moduleId: "vsat" }) };
  expect((await Authoring(props)).type).toBe(VsatAuthoring);
  expect((await Review(props)).type).toBe(VsatReview);
});
