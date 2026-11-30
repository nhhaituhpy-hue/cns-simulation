import { applySimulatorConfig, initializeSimulatorConfig, loadSimulatorConfig } from "./client";
import { collectChangedConfigFields } from "./diff";
import { dvor1150aConfigAdapter } from "./dvor-1150a";
import { parameterChangesFromHistory } from "./parameter-change";
import type { Dvor1150aPersistedConfig, SimulatorConfigResponse } from "./types";
import { useScenarioStore } from "@/stores/scenario-store";
import { useVorPmdtStore, type DvorConfigurationBackupRequest, type DvorConfigurationSync } from "@/stores/vor-pmdt-store";

function readProfile(response: SimulatorConfigResponse) {
  const original = dvor1150aConfigAdapter.parseConfig(response.initialConfig);
  const applied = dvor1150aConfigAdapter.parseConfig(response.appliedConfig);
  const backup = response.preferences.dvor1150aHasBackup === true
    ? dvor1150aConfigAdapter.parseConfig(response.backupConfig) : undefined;
  if (!original || !applied || backup === null || !Number.isSafeInteger(response.revision) || response.revision < 0) {
    throw new Error("Invalid DVOR 1150A configuration profile.");
  }
  return { original, applied, backup, revision: response.revision, history: response.history };
}

/** Attaches once per store generation in this document. Surfaces only observe it. */
export function attachDvor1150aTabSession() {
  const store = useVorPmdtStore;
  store.getState().returnFromReviewScenario();
  const initial = store.getState();
  if (initial.queueProfileBackup) return;

  const generation = initial.configurationSession;
  // ScenarioSessionBoundary gates the web surfaces on the verified account.
  // Hold it for this generation; fetching with newer cookies must not rebind it.
  const expectedOwner = useScenarioStore.getState().sessionIdentity ?? undefined;
  const ownerArgs: [] | [string] = expectedOwner === undefined ? [] : [expectedOwner];
  const sessionId = globalThis.crypto?.randomUUID?.() ?? null;
  const current = () => store.getState().configurationSession === generation;
  const status = (configurationSync: DvorConfigurationSync) => {
    if (current()) store.setState({ configurationSync });
  };
  const queue: DvorConfigurationBackupRequest[] = [];
  let profile: ReturnType<typeof readProfile> | undefined;
  let hydrated = false;
  let loading = false;
  let draining = false;
  let blocked = false;
  // A PUT already sent before scenario entry can finish during the exercise.
  // Apply its acknowledgment to the operator layer only after it resumes.
  let deferredAck: { request: DvorConfigurationBackupRequest; snapshot: Dvor1150aPersistedConfig } | undefined;

  function publishProfile() {
    const state = store.getState();
    if (!current() || state.scenario.active || !profile || hydrated) return;
    hydrated = true;
    const preserveRunning = state.configDirty || state.needBackup || Boolean(state.lcu.initialization)
      || state.protectionState.automaticRoute || state.lcu.interlockedOff || state.monitorElapsed > 0
      || (!initial.scenario.active && (state.config !== initial.config || state.configDraft !== initial.configDraft));
    state.replaceConfig(profile.original, profile.backup, parameterChangesFromHistory(profile.history, "RMS"), preserveRunning);
  }

  async function hydrate() {
    if (loading || blocked || profile || !current() || store.getState().scenario.active) return;
    loading = true;
    status({ status: queue.length ? "saving" : "loading" });
    try {
      const response = await loadSimulatorConfig("dvor-1150a", ...ownerArgs);
      if (!current()) return;
      profile = readProfile(response);
      publishProfile();
      if (!queue.length) status({ status: "saved" });
      else void drain();
    } catch (error) {
      queue.length = 0;
      syncError(error, "Could not load the configuration profile. Use Config Backup to retry.");
    } finally {
      loading = false;
    }
  }

  async function drain() {
    if (draining || blocked || !profile || !hydrated || !current() || store.getState().scenario.active) return;
    draining = true;
    try {
      if (deferredAck) {
        store.getState().confirmProfileBackup(deferredAck.request, deferredAck.snapshot);
        deferredAck = undefined;
      }
      while (current() && !blocked && !store.getState().scenario.active) {
        const request = queue.shift();
        if (!request) break;
        status({ status: "saving" });
        try {
          if (profile.revision === 0) {
            const initialized = await initializeSimulatorConfig("dvor-1150a", ...ownerArgs);
            if (!current()) return;
            if (initialized.revision !== 1) throw Object.assign(new Error("Profile changed during initialization."), { status: 409 });
            const applied = dvor1150aConfigAdapter.parseConfig(initialized.appliedConfig);
            if (!applied) throw new Error("Invalid initialized DVOR 1150A profile.");
            profile.applied = applied;
            profile.revision = initialized.revision;
            if (store.getState().scenario.active) {
              queue.unshift(request);
              return;
            }
          }
          const response = await applySimulatorConfig({
            simulatorId: "dvor-1150a",
            action: "backup",
            config: profile.applied, // Backup never sends the running config as the applied profile.
            backupConfig: request.snapshot,
            expectedRevision: profile.revision,
            changedFields: collectChangedConfigFields(profile.backup ?? profile.applied, request.snapshot),
            operatorUserId: request.operatorUserId,
            sessionId,
            ...(expectedOwner !== undefined ? { expectedOwner } : {}),
          });
          if (!current()) return;
          if (response.revision !== profile.revision + 1) throw Object.assign(new Error("Unexpected backup revision."), { status: 409 });
          const snapshot = response.backupConfig === undefined ? request.snapshot
            : dvor1150aConfigAdapter.parseConfig(response.backupConfig);
          if (!snapshot) throw Object.assign(new Error("Invalid backup acknowledgment."), { status: 409 });
          profile.revision = response.revision;
          profile.backup = snapshot;
          if (store.getState().scenario.active) deferredAck = { request, snapshot };
          else store.getState().confirmProfileBackup(request, snapshot);
          if (!queue.length) status({ status: "saved" });
        } catch (error) {
          syncError(error, "Config Backup could not be saved. Use Config Backup to retry.");
        }
      }
    } finally {
      draining = false;
    }
  }

  function syncError(error: unknown, retryMessage: string) {
    if (!current()) return;
    const responseStatus = typeof error === "object" && error !== null && "status" in error ? error.status : undefined;
    blocked = responseStatus === 409 || (expectedOwner !== undefined && responseStatus === 401);
    if (blocked) queue.length = 0;
    status({ status: "error", conflict: blocked, error: blocked
      ? "Configuration or sign-in changed. Reload before retrying Config Backup."
      : retryMessage });
  }

  const unsubscribeIdentity = useScenarioStore.subscribe((state, previous) => {
    if (current() && (state.sessionIdentity !== previous.sessionIdentity || state.sessionScope !== previous.sessionScope)) {
      store.getState().reset();
    }
  });
  const unsubscribeSession = store.subscribe((state, previous) => {
    if (!current()) {
      queue.length = 0;
      unsubscribeIdentity();
      unsubscribeSession();
    } else if (!state.scenario.active && previous.scenario.active) {
      publishProfile();
      if (profile) void drain();
      else void hydrate();
    }
  });
  store.setState({ configurationSync: { status: "loading" }, queueProfileBackup: (request) => {
    if (!current() || blocked || store.getState().scenario.active) return;
    queue.push(request);
    status({ status: "saving" });
    if (profile) void drain();
    else void hydrate();
  } });
  void hydrate();
}
