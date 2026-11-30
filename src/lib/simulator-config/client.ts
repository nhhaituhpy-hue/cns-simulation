import type {
  SimulatorConfigApplyResponse,
  SimulatorConfigAction,
  SimulatorConfigResponse,
  SupportedSimulatorConfigId,
} from "./types";
import { DME1119A_CONFIG_DTO_VERSION, DVOR1150A_CONFIG_DTO_VERSION, DVOR1150A_EXPECTED_OWNER_HEADER, SIMULATOR_CONFIG_DTO_HEADER } from "./wire";

function consumerHeaders(simulatorId: SupportedSimulatorConfigId, expectedOwner?: string): Record<string, string> {
  if (simulatorId === "dme-1119a") return {
    [SIMULATOR_CONFIG_DTO_HEADER]: DME1119A_CONFIG_DTO_VERSION,
    ...(expectedOwner !== undefined ? { [DVOR1150A_EXPECTED_OWNER_HEADER]: expectedOwner } : {}),
  };
  return simulatorId === "dvor-1150a"
    ? {
        [SIMULATOR_CONFIG_DTO_HEADER]: DVOR1150A_CONFIG_DTO_VERSION,
        ...(expectedOwner !== undefined ? { [DVOR1150A_EXPECTED_OWNER_HEADER]: expectedOwner } : {}),
      }
    : {};
}

async function readResponse<T>(response: Response): Promise<T> {
  const payload = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw Object.assign(new Error(payload.error ?? `Simulator configuration request failed (${response.status}).`),
      { status: response.status });
  }
  return payload;
}

export function loadSimulatorConfig(
  simulatorId: SupportedSimulatorConfigId,
  expectedOwner?: string,
): Promise<SimulatorConfigResponse> {
  return fetch(`/api/simulator-config/${encodeURIComponent(simulatorId)}`, {
    method: "GET",
    cache: "no-store",
    headers: consumerHeaders(simulatorId, expectedOwner),
  }).then((response) => readResponse<SimulatorConfigResponse>(response));
}

export function initializeSimulatorConfig(
  simulatorId: SupportedSimulatorConfigId,
  expectedOwner?: string,
): Promise<SimulatorConfigResponse> {
  return fetch(`/api/simulator-config/${encodeURIComponent(simulatorId)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...consumerHeaders(simulatorId, expectedOwner) },
    body: JSON.stringify({}),
  }).then((response) => readResponse<SimulatorConfigResponse>(response));
}

export function applySimulatorConfig({
  simulatorId,
  config,
  expectedRevision,
  action = "apply",
  backupConfig,
  changedFields,
  operatorUserId,
  sessionId,
  expectedOwner,
}: {
  simulatorId: SupportedSimulatorConfigId;
  config: unknown;
  expectedRevision: number;
  action?: SimulatorConfigAction;
  backupConfig?: unknown;
  changedFields?: readonly string[];
  operatorUserId?: string | null;
  sessionId?: string | null;
  expectedOwner?: string;
}): Promise<SimulatorConfigApplyResponse> {
  return fetch(`/api/simulator-config/${encodeURIComponent(simulatorId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...consumerHeaders(simulatorId, expectedOwner) },
    body: JSON.stringify({
      action,
      config,
      backupConfig,
      expectedRevision,
      changedFields,
      operatorUserId,
      sessionId,
    }),
  }).then((response) => readResponse<SimulatorConfigApplyResponse>(response));
}
