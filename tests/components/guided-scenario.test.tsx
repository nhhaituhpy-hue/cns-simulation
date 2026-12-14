import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { previewDvor220Scenario } from "@/modules/operations/dvor-220/domain/scenario";
import { StrictMode } from "react";
import { ScenarioManagementWorkspace } from "@/components/scenario/scenario-management-workspace";
import { createTemplateDefinition } from "@/lib/ai/scenario-generation/capabilities";
import {
  parseScenarioParameters,
  type ScenarioParametersModuleId,
} from "@/lib/scenario-parameters";
const proto = HTMLDialogElement.prototype;
const oldModal = Object.getOwnPropertyDescriptor(proto, "showModal");
beforeEach(() =>
  Object.defineProperty(proto, "showModal", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    },
  }),
);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  if (oldModal) Object.defineProperty(proto, "showModal", oldModal);
  else Reflect.deleteProperty(proto, "showModal");
});
function setup(moduleId: ScenarioParametersModuleId, edit = false) {
  const definition = createTemplateDefinition(moduleId, "carrier-9960");
  const posts: Record<string, unknown>[] = [];
  const onFetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith("/api/scenario-libraries"))
      return Response.json({
        practice: [],
        exam: [],
        libraryRevisions: { practice: 0, exam: 0 },
      });
    const row = {
      moduleId,
      id: "row",
      scenarioId: definition.id,
      revision: 7,
      definition,
      name: "Bài đang lưu",
      difficulty: "basic",
      sourceFileName: "file.json",
    };
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      posts.push(body);
      return edit && posts.length === 1
        ? Response.json({ error: "Xung đột phiên bản" }, { status: 409 })
        : Response.json({
            success: true,
            scenario: {
              ...row,
              definition: body.definition,
              scenarioId: body.definition.id,
            },
          });
    }
    return Response.json(edit ? [row] : []);
  });
  vi.stubGlobal("fetch", onFetch);
  render(
    <StrictMode>
      <ScenarioManagementWorkspace moduleId={moduleId} />
    </StrictMode>,
  );
  return { posts, onFetch, definition };
}
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
it("creates an independent native PMDT scenario with no AI calls or implicit publication", async () => {
  const { posts, onFetch } = setup("dvor-1150a");
  click("Tạo kịch bản");
  expect(await screen.findByRole("dialog")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Mẫu tình huống"), {
    target: { value: "carrier-9960" },
  });
  expect(screen.getByLabelText("Chỉ PMDT")).toBeChecked();
  fireEvent.change(screen.getByLabelText("Tên kịch bản"), {
    target: { value: "Tín hiệu bất thường" },
  });
  click("Tiếp tục");
  click("Tiếp tục");
  click("Tiếp tục");
  expect(posts).toHaveLength(0);
  click("Lưu kịch bản");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(posts).toHaveLength(1);
  const saved = parseScenarioParameters("dvor-1150a", posts[0].definition)!;
  expect(saved.name).toBe("Tín hiệu bất thường");
  expect(saved.id).not.toBe(
    createTemplateDefinition("dvor-1150a", "carrier-9960").id,
  );
  expect(saved.diagnosis).toBeUndefined();
  expect(
    onFetch.mock.calls.every(
      ([url, init]) =>
        !url.includes("/api/ai/") &&
        (!init?.method || url === "/api/scenario-parameters"),
    ),
  ).toBe(true);
});
it("requires checkpoints and exact catalog hardware, removes targets on PMDT-only switch", async () => {
  const { posts } = setup("dvor-1150a");
  click("Tạo kịch bản");
  fireEvent.change(screen.getByLabelText("Mẫu tình huống"), {
    target: { value: "audio-generator-tx1" },
  });
  expect(screen.getByLabelText("PMDT + phần cứng")).toBeChecked();
  expect(
    (screen.getByLabelText("Đề bài cho thí sinh") as HTMLTextAreaElement).value,
  ).not.toContain("1A3A2");
  click("Tiếp tục");
  click("Tiếp tục");
  click("Bỏ phần cứng 1");
  click("Tiếp tục");
  expect(screen.getByRole("alert")).toHaveTextContent("Chọn ít nhất một");
  fireEvent.change(screen.getByLabelText("Thêm phần cứng"), {
    target: { value: "diagram-audio-1" },
  });
  click("Tiếp tục");
  click("Lưu kịch bản");
  await waitFor(() => expect(posts.length).toBe(1));
  const d = parseScenarioParameters("dvor-1150a", posts[0].definition)!;
  expect(d.diagnosis?.expectedHardware[0].diagramHotspotId).toBe(
    "diagram-audio-1",
  );
  expect(d.diagnosis?.pmdtCheckpoints.length).toBeGreaterThan(0);
  click("Tạo kịch bản");
  fireEvent.change(screen.getByLabelText("Mẫu tình huống"), {
    target: { value: "audio-generator-tx1" },
  });
  fireEvent.click(screen.getByLabelText("Chỉ PMDT"));
  click("Tiếp tục");
  click("Tiếp tục");
  expect(screen.queryByLabelText("Thêm phần cứng")).toBeNull();
  click("Tiếp tục");
  click("Lưu kịch bản");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(
    parseScenarioParameters("dvor-1150a", posts[1].definition)?.diagnosis
      ?.expectedHardware ?? [],
  ).toEqual([]);
});
it("keeps the original ID and revision, retains edits on conflict", async () => {
  const { posts, definition } = setup("dvor-1150", true);
  fireEvent.click(await screen.findByRole("button", { name: /Bài đang lưu/ }));
  click("Sửa từng bước");
  expect(screen.queryByLabelText("Mẫu tình huống")).toBeNull();
  fireEvent.change(screen.getByLabelText("Tên kịch bản"), {
    target: { value: "Bài đã sửa" },
  });
  click("Tiếp tục");
  click("Tiếp tục");
  click("Tiếp tục");
  click("Lưu thay đổi");
  expect(await screen.findByRole("alert")).toHaveTextContent("Xung đột");
  expect(posts[0]).toMatchObject({
    expectedRowId: "row",
    expectedRevision: 7,
    definition: {
      id: definition.id,
      name: "Bài đã sửa",
      configuration:
        "configuration" in definition ? definition.configuration : null,
    },
  });
  click("Quay lại");
  click("Quay lại");
  click("Quay lại");
  expect(screen.getByLabelText("Tên kịch bản")).toHaveValue("Bài đã sửa");
});
it("suggests a permitted native recovery target without silently adding requirements", async () => {
  const { posts } = setup("dvor-1150a");
  click("Tạo kịch bản");
  fireEvent.change(screen.getByLabelText("Mẫu tình huống"), {
    target: { value: "carrier-9960" },
  });
  click("Tiếp tục");
  click("Tiếp tục");
  const accept = screen.getByRole("button", {
    name: /Dùng làm đích.*Output power.*70 W/i,
  });
  expect(posts).toHaveLength(0);
  expect(accept).toHaveAccessibleName(/cấp quyền chỉnh cả hai TX/);
  fireEvent.click(accept);
  click("Tiếp tục");
  click("Lưu kịch bản");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(
    parseScenarioParameters("dvor-1150a", posts[0].definition)
      ?.studentEditableFieldIds,
  ).toContain("transmitters.tx2.nominal.outputPower");
  expect(
    parseScenarioParameters("dvor-1150a", posts[0].definition)?.successCriteria
      .configurationValues,
  ).toContainEqual({
    fieldId: "transmitters.tx1.nominal.outputPower",
    value: 70,
  });
});

it("makes the DVOR 220 station source explicit and saves an effective TX1-only azimuth fault", async () => {
  const { posts } = setup("dvor-220");
  click("Tạo kịch bản");
  const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  change("Tên kịch bản", "Lệch phương vị TX1");
  change("Đề bài cho thí sinh", "Kiểm tra số đo phương vị.");
  click("Tiếp tục");
  const search = (id: string) => change("Tìm thông số", id);
  search("configuration.station.azimuthOffsetDeg");
  fireEvent.change(screen.getByRole("spinbutton"), {target:{value:"1"}});
  search("configuration.transmitters.tx1.azimuthOffsetDeg");
  const field = screen.getByRole("spinbutton");
  expect(field).toBeDisabled();
  expect(field).toHaveValue(1);
  change("Nguồn phương vị TX1", "individual");
  expect(field).toBeEnabled();
  expect(field).toHaveValue(0);
  fireEvent.change(field, { target: { value: "5" } });
  change("Nguồn phương vị TX1", "station");
  expect(field).toHaveValue(1);
  change("Nguồn phương vị TX1", "individual");
  expect(field).toHaveValue(5);
  click("Tiếp tục");click("Tiếp tục");click("Lưu kịch bản");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const d = parseScenarioParameters("dvor-220", posts[0].definition)!;
  expect(d.configuration.transmitters.tx1).toMatchObject({ useStationAzimuth: false, azimuthOffsetDeg: 5, useStationModulation: true });
  expect(d.configuration.transmitters.tx2.useStationAzimuth).toBe(true);
  expect(d.configuration.station.azimuthOffsetDeg).toBe(1);
  const reading = previewDvor220Scenario(d).snapshot.monitors.mon1.channels.cha.readings.bearingError;
  expect(reading.status).toBe("alarm");
  expect(reading.value).toBeCloseTo(5, 0);

});

it("finds the paired DVOR 220 controls by visible names and switches only the selected TX group", async () => {
  setup("dvor-220");
  click("Tạo kịch bản");
  await screen.findByRole("dialog");
  const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  change("Mẫu tình huống", "carrier-9960");
  click("Tiếp tục");
  change("Tìm thông số", "điều chế 30 Hz");
  const tx1 = screen.getByLabelText("Độ sâu điều chế 30 Hz · TX1");
  const tx2 = screen.getByLabelText("Độ sâu điều chế 30 Hz · TX2");
  expect(tx1).toBeDisabled();
  change("Nguồn điều chế 30 Hz và Voice TX2", "individual");
  expect(tx2).toBeEnabled();
  expect(tx1).toBeDisabled();
  change("Tìm thông số", "configuration.transmitters.tx2.voiceModulationPercent");
  expect(screen.getByRole("spinbutton")).toBeEnabled();
  change("Tìm thông số", "configuration.transmitters.tx2.identModulationPercent");
  expect(screen.getByRole("spinbutton")).toBeDisabled();
  change("Nguồn mã và điều chế IDENT TX2", "individual");
  change("Tìm thông số", "configuration.transmitters.tx2.identCode");
  expect(screen.getByLabelText("Mã nhận dạng IDENT · TX2")).toBeEnabled();
});
