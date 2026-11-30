"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  applySimulatorConfig,
  initializeSimulatorConfig,
  loadSimulatorConfig,
} from "@/lib/simulator-config/client";
import { collectChangedConfigFields } from "@/lib/simulator-config/diff";
import { parameterChangesFromHistory } from "@/lib/simulator-config/parameter-change";
import { dme1119aConfigAdapter, type Dme1119aPersistedConfig } from "@/lib/simulator-config/dme-1119a";
import { projectDme1119aApply, projectDme1119aLocalBackup } from "@/lib/simulator-config/dme-1119a-persistence";
import { attachDvor1150aTabSession } from "@/lib/simulator-config/dvor-1150a-tab-session";
import {
  dvor1150ConfigAdapter,
  extractDvor1150Config,
} from "@/lib/simulator-config/dvor-1150";
import {
  dvor220ConfigAdapter,
  extractDvor220Config,
} from "@/lib/simulator-config/dvor-220";
import {
  dme320ConfigAdapter,
  extractDme320Config,
  getDme320ConfigPersistenceAction,
} from "@/lib/simulator-config/dme-320";
import type { SupportedSimulatorConfigId } from "@/lib/simulator-config/types";
import { hydrateDme320ProfilesWhenIdle, type Dme320StoreApi } from "@/modules/operations/dme-320/store/dme320-store";
import type { Dvor220StoreApi } from "@/modules/operations/dvor-220/store/dvor220-store";
import { useDmePmdtStore } from "@/stores/dme-pmdt-store";
import { useDvor1150PmdtStore } from "@/stores/dvor1150-pmdt-store";
import { useScenarioStore } from "@/stores/scenario-store";
import { useVorPmdtStore } from "@/stores/vor-pmdt-store";

type SyncStatus = "" | "loading" | "saving" | "saved" | "error" | "offline";

function createSessionId(): string | null {
  return typeof globalThis.crypto?.randomUUID === "function"
    ? globalThis.crypto.randomUUID()
    : null;
}

function areJsonEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function Dvor1150aConfigPersistence() {
  const generation = useVorPmdtStore((state) => state.configurationSession);
  const sync = useVorPmdtStore((state) => state.scenario.active ? null : state.configurationSync);
  useEffect(() => { attachDvor1150aTabSession(); }, [generation]);
  const visible = sync?.status === "saving" || sync?.status === "error";
  return <span className={visible ? "relative z-10 block bg-amber-100 px-2 py-1 text-xs text-amber-950" : "sr-only"}
    role="status" aria-live="polite">{sync?.error ? `error: ${sync.error}` : sync?.status}</span>;
}

type Dme1119aPersistenceProps = {
  startFreshSession?: boolean;
  expectedOwner?: string;
  allowWrites?: boolean;
  children?: ReactNode;
};

export function Dme1119aConfigPersistence({ expectedOwner, ...props }: Dme1119aPersistenceProps) {
  const websiteOwner = useScenarioStore((state) => state.sessionIdentity);
  const owner = expectedOwner ?? websiteOwner ?? undefined;
  return <Dme1119aProfileSession key={owner} expectedOwner={owner} {...props} />;
}

type Dme1119aWriteQueue = {
  sessionId: string | null;
  revision: number;
  applied: Dme1119aPersistedConfig;
  backup: Dme1119aPersistedConfig;
  confirmedBackup: Dme1119aPersistedConfig;
  tail: Promise<void>;
  pending: number;
  failed: boolean;
};

// Reentry waits for the same owner's pending PUTs before loading a revision.
// Keep only a notice (not the snapshots) if a write failed after the view left.
const dme1119aPendingWrites = new Map<string, Dme1119aWriteQueue>();
const dme1119aWriteFailures = new Set<string>();

async function loadDme1119aProfile(owner?: string) {
  const pending = owner ? dme1119aPendingWrites.get(owner) : undefined;
  if (pending) {
    let tail: Promise<void>;
    do {
      tail = pending.tail;
      await tail;
    } while (tail !== pending.tail);
  }
  return loadSimulatorConfig("dme-1119a", owner);
}

function Dme1119aProfileSession({ startFreshSession = false, expectedOwner, allowWrites = true, children }: Dme1119aPersistenceProps) {
  const replaceConfig = useDmePmdtStore((state) => state.replaceConfig);
  const queueRef = useRef<Dme1119aWriteQueue | null>(null);
  const hydrationRequestRef = useRef<ReturnType<typeof loadDme1119aProfile> | null>(null);
  const sessionStartedRef = useRef(false);
  const mountedRef = useRef(false);
  const [hydrateStatus, setHydrateStatus] = useState<"loading" | "saved" | "offline">("loading");
  const [writeStatus, setWriteStatus] = useState<"saving" | "saved" | "error" | null>(null);

  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (queueRef.current !== null || hydrateStatus === "offline") return;
    let cancelled = false;
    if (startFreshSession && !sessionStartedRef.current) {
      // The singleton can outlive the route or website account. Reset at
      // entry, not when switching between the two views of this session.
      useDmePmdtStore.getState().reset();
      sessionStartedRef.current = true;
    }
    // Keep one in-flight GET across effect replay (including React StrictMode).
    const request = (hydrationRequestRef.current ??= loadDme1119aProfile(expectedOwner));

    async function hydrate() {
      try {
        const response = await request;
        if (cancelled || !mountedRef.current) return;
        const config = dme1119aConfigAdapter.parseConfig(response.appliedConfig);
        const backupConfig = dme1119aConfigAdapter.parseConfig(response.backupConfig ?? response.appliedConfig);
        if (!config || !backupConfig) throw new Error("Cấu hình DME 1119A từ server không hợp lệ.");
        // A scenario activated while GET was in flight stays authoritative.
        if (!useDmePmdtStore.getState().scenario.active) {
          replaceConfig(config, backupConfig, parameterChangesFromHistory(response.history, "RMS"));
        }
        queueRef.current = {
          sessionId: createSessionId(), revision: response.persisted ? response.revision : 0,
          applied: config, backup: backupConfig, confirmedBackup: backupConfig,
          tail: Promise.resolve(), pending: 0, failed: false,
        };
        if (expectedOwner && dme1119aWriteFailures.delete(expectedOwner)) setWriteStatus("error");
        setHydrateStatus("saved");
      } catch (error) {
        if (cancelled || !mountedRef.current) return;
        console.error("DME 1119A configuration hydration failed:", error);
        setHydrateStatus("offline");
      } finally {
        if (hydrationRequestRef.current === request) hydrationRequestRef.current = null;
      }
    }

    void hydrate();
    return () => { cancelled = true; };
  }, [expectedOwner, hydrateStatus, replaceConfig, startFreshSession]);

  useEffect(() => {
    if (!allowWrites) return;
    return useDmePmdtStore.subscribe((state, previousState) => {
      const queue = queueRef.current;
      if (!mountedRef.current || !queue || queue.failed) return;
      if (state.mode !== "preview" || previousState.mode !== "preview" || state.scenario.active || previousState.scenario.active) return;

      const command = state.lastCommand;
      let action: "apply" | "restore" | "backup";
      if ((command === "Configuration Apply" || command?.startsWith("Configuration Apply: ")) && previousState.configDirty && !state.configDirty) {
        action = "apply";
      } else if (command === "RMS Config Restore" && (command !== previousState.lastCommand || state.flashWriteAtMs !== previousState.flashWriteAtMs)) {
        action = "restore";
      } else if (command === "RMS Config Backup" && previousState.needBackup && !state.needBackup && state.configurationBackup) {
        action = "backup";
      } else {
        return;
      }

      // There is no safe cookie-only write: the API checks this captured
      // owner against the authenticated account on both POST and PUT.
      if (!expectedOwner) {
        setWriteStatus("error");
        return;
      }
      const config = action === "apply"
        ? projectDme1119aApply(queue.applied, previousState.data, previousState.configDraft, state.data, previousState.draftPowerIntent)
        : action === "restore" ? queue.backup : queue.applied;
      const changedFields = collectChangedConfigFields(action === "backup" ? queue.backup : queue.applied, config);
      if (action !== "backup" && changedFields.length === 0) return;

      const backupConfig = action === "apply" ? undefined : config;
      const operatorUserId = state.authenticatedUserId ?? undefined;
      // Capture an ordered projection of the accepted commands. The worker
      // must not read from the singleton after an await or depend on the view.
      queue.applied = config;
      if (action === "backup") queue.backup = config;
      queue.pending += 1;
      setWriteStatus("saving");
      dme1119aPendingWrites.set(expectedOwner, queue);
      queue.tail = queue.tail
        .then(async () => {
          if (queue.failed) return;
          if (queue.revision === 0) {
            // GET is always read-only, even on PMDT. Only an accepted explicit
            // PMDT save creates the row, and must not rehydrate the live device.
            const initialized = await initializeSimulatorConfig("dme-1119a", expectedOwner);
            if (!initialized.persisted || initialized.revision !== 1) throw new Error("Cấu hình DME 1119A đã thay đổi ở phiên khác.");
            queue.revision = initialized.revision;
          }
          const response = await applySimulatorConfig({
            simulatorId: "dme-1119a",
            expectedOwner,
            action,
            config,
            backupConfig,
            expectedRevision: queue.revision,
            changedFields,
            operatorUserId,
            sessionId: queue.sessionId,
          });
          if (!response.persisted || response.revision !== queue.revision + 1) {
            throw new Error("Máy chủ không xác nhận đúng phiên bản cấu hình DME 1119A.");
          }
          queue.revision = response.revision;
          if (action === "backup") queue.confirmedBackup = config;
        })
        .catch((error) => {
          // Later snapshots may include this operation or depend on its backup.
          // Stop instead of implicitly retrying it under a different command.
          queue.failed = true;
          console.error("DME 1119A configuration persistence failed:", error);
          if (!mountedRef.current) {
            dme1119aWriteFailures.add(expectedOwner);
            return;
          }
          setWriteStatus("error");
          const current = useDmePmdtStore.getState();
          if (queue.backup !== queue.confirmedBackup && current.mode === "preview" && !current.scenario.active && current.configurationBackup) {
            // Do not let a later local Restore use an unacknowledged backup.
            // Running data remains untouched; reload the profile to reconcile it.
            useDmePmdtStore.setState({ configurationBackup: projectDme1119aLocalBackup(current.configurationBackup, queue.confirmedBackup) });
          }
        })
        .finally(() => {
          queue.pending -= 1;
          if (queue.pending === 0) {
            if (dme1119aPendingWrites.get(expectedOwner) === queue) dme1119aPendingWrites.delete(expectedOwner);
            if (mountedRef.current && !queue.failed) setWriteStatus("saved");
          }
        });

      if (action === "backup" && state.configurationBackup) {
        // An immediate local Restore must use the same projected snapshot as
        // the server. Leave the running device and its volatile controls alone.
        useDmePmdtStore.setState({ configurationBackup: projectDme1119aLocalBackup(state.configurationBackup, config) });
      }
    });
  }, [allowWrites, expectedOwner]);

  if (hydrateStatus === "loading" && children) {
    return <p className="p-4 text-sm" role="status">Đang tải cấu hình DME 1119A…</p>;
  }
  return <>
    <span className={writeStatus === "error" ? "block bg-amber-100 px-2 py-1 text-xs text-amber-950" : "sr-only"} role="status" aria-live="polite">
      {writeStatus === "error" ? "Không thể xác nhận đã lưu cấu hình DME 1119A trên máy chủ. Hãy mở lại hồ sơ và kiểm tra trước khi lưu lại." : writeStatus ?? hydrateStatus}
    </span>
    {children}
  </>;
}

function Dvor1150ConfigPersistence() {
  const replaceConfig = useDvor1150PmdtStore((state) => state.replaceConfig);
  const revisionRef = useRef(0);
  const readyRef = useRef(false);
  const sessionIdRef = useRef<string | null>(null);
  const persistChainRef = useRef(Promise.resolve());
  const [status, setStatus] = useState<SyncStatus>("");

  useEffect(() => {
    sessionIdRef.current = createSessionId();
    readyRef.current = false;
    const initialCommit = useDvor1150PmdtStore.getState().configurationCommit;
    let cancelled = false;

    async function hydrate() {
      setStatus("loading");
      try {
        let response = await loadSimulatorConfig("dvor-1150");
        if (!response.persisted) response = await initializeSimulatorConfig("dvor-1150");
        const config = dvor1150ConfigAdapter.parseConfig(response.appliedConfig);
        const backupConfig = dvor1150ConfigAdapter.parseConfig(
          response.backupConfig ?? response.appliedConfig,
        );
        if (!config || !backupConfig) throw new Error("Cấu hình DVOR 1150 từ server không hợp lệ.");
        if (cancelled) return;
        const state = useDvor1150PmdtStore.getState();
        if (state.configDirty || state.configurationCommit !== initialCommit) {
          setStatus("offline");
          return;
        }
        replaceConfig(config, backupConfig, parameterChangesFromHistory(response.history, "RMS"));
        revisionRef.current = response.revision;
        readyRef.current = true;
        useDvor1150PmdtStore.setState({ configurationPersistenceReady: true });
        setStatus("saved");
      } catch {
        if (cancelled) return;
        // The PMDT must remain usable in a local/offline training session.
        // The Zustand store is already initialized from the DVOR 1150 baseline,
        // so leave it intact and disable remote persistence for this session.
        readyRef.current = false;
        setStatus("offline");
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
      readyRef.current = false;
      useDvor1150PmdtStore.setState({ configurationPersistenceReady: false, configurationBackupPending: false });
    };
  }, [replaceConfig]);

  useEffect(() => {
    return useDvor1150PmdtStore.subscribe((state, previousState) => {
      if (!readyRef.current) return;
      // Scenarios are examiner-controlled, session-only exercises. Never
      // persist either their injected baseline or student corrections.
      if (state.scenario.active || previousState.scenario.active) return;
      const commit = state.configurationCommit;
      if (!commit || commit === previousState.configurationCommit) return;

      const currentConfig = extractDvor1150Config(state.config);
      const previousConfig = extractDvor1150Config(previousState.config);
      const { action } = commit;
      const sessionId = sessionIdRef.current;

      const backupConfig = action === "backup" ? currentConfig : state.configurationBackup
        ? extractDvor1150Config(state.configurationBackup)
        : undefined;
      const previousBackupConfig = previousState.configurationBackup
        ? extractDvor1150Config(previousState.configurationBackup)
        : undefined;
      setStatus("saving");
      persistChainRef.current = persistChainRef.current
        .then(async () => {
          if (!readyRef.current || sessionIdRef.current !== sessionId) return;
          const response = await applySimulatorConfig({
            simulatorId: "dvor-1150",
            action,
            config: currentConfig,
            backupConfig: action === "backup" || action === "restore" ? backupConfig : undefined,
            expectedRevision: revisionRef.current,
            changedFields: collectChangedConfigFields(
              action === "backup" && previousBackupConfig ? previousBackupConfig : previousConfig,
              currentConfig,
            ),
            operatorUserId: state.authenticatedUserId ?? undefined,
            sessionId,
          });
          if (!readyRef.current || sessionIdRef.current !== sessionId) return;
          revisionRef.current = response.revision;
          if (action === "backup" && useDvor1150PmdtStore.getState().configurationBackupPending) {
            useDvor1150PmdtStore.getState().finishConfigurationBackup(currentConfig);
          }
          setStatus("saved");
        })
        .catch((error) => {
          if (!readyRef.current || sessionIdRef.current !== sessionId) return;
          console.error("DVOR 1150 configuration persistence failed:", error);
          if (action === "backup") useDvor1150PmdtStore.getState().finishConfigurationBackup(null);
          setStatus("error");
        });
    });
  }, []);

  const message = status === "error" ? "Configuration could not be saved to the server."
    : status === "offline" ? "Offline configuration: changes last for this session only." : null;
  return <span className={message ? "dvor1150-config-notice" : "sr-only"} role="status">{message ?? status}</span>;
}

function Dvor220ConfigPersistence({ store }: { store: Dvor220StoreApi }) {
  const revisionRef = useRef(0);
  const readyRef = useRef(false);
  const sessionIdRef = useRef<string | null>(null);
  const persistChainRef = useRef(Promise.resolve());
  const [status, setStatus] = useState<SyncStatus>("");

  useEffect(() => {
    sessionIdRef.current = createSessionId();
    readyRef.current = false;
    let cancelled = false;

    async function hydrate() {
      setStatus("loading");
      try {
        let response = await loadSimulatorConfig("dvor-220");
        if (!response.persisted) response = await initializeSimulatorConfig("dvor-220");
        const running = dvor220ConfigAdapter.parseConfig(response.appliedConfig);
        const flash = dvor220ConfigAdapter.parseConfig(response.backupConfig ?? response.appliedConfig);
        if (!running || !flash) throw new Error("Cấu hình DVOR 220 từ server không hợp lệ.");
        if (cancelled) return;
        if (store.getState().device.scenario.active) {
          setStatus("");
          return;
        }
        store.getState().replaceConfigurationLayers(
          running,
          flash,
          parameterChangesFromHistory(response.history, "RMS"),
        );
        revisionRef.current = response.revision;
        readyRef.current = true;
        setStatus("saved");
      } catch (error) {
        if (cancelled) return;
        console.error("DVOR 220 configuration hydration failed:", error);
        setStatus("error");
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
      readyRef.current = false;
    };
  }, [store]);

  useEffect(() => {
    return store.subscribe((state, previousState) => {
      if (!readyRef.current) return;
      if (state.device.scenario.active || previousState.device.scenario.active) return;
      const current = state.device.configuration;
      const previous = previousState.device.configuration;
      const runningChanged = !areJsonEqual(current.running, previous.running);
      const flashChanged = !areJsonEqual(current.flash, previous.flash);
      if (!runningChanged && !flashChanged) return;

      let action: "apply" | "restore" | "flash-save" | null = null;
      if (previous.draftDirty && !current.draftDirty && runningChanged) {
        action = "apply";
      } else if (previous.flashDirty && !current.flashDirty && flashChanged) {
        action = "flash-save";
      } else if (!current.draftDirty && !current.flashDirty && runningChanged && areJsonEqual(current.running, current.flash)) {
        action = "restore";
      } else if (!current.draftDirty && runningChanged) {
        action = "apply";
      }
      if (!action) return;

      const running = extractDvor220Config(current.running);
      const previousRunning = extractDvor220Config(previous.running);
      const previousFlash = extractDvor220Config(previous.flash);
      const flash = action === "flash-save" || action === "restore"
        ? extractDvor220Config(current.flash)
        : undefined;
      persistChainRef.current = persistChainRef.current
        .then(async () => {
          const response = await applySimulatorConfig({
            simulatorId: "dvor-220",
            action,
            config: running,
            backupConfig: flash,
            expectedRevision: revisionRef.current,
            changedFields: collectChangedConfigFields(
              action === "flash-save" ? previousFlash : previousRunning,
              action === "flash-save" ? extractDvor220Config(current.flash) : running,
            ),
            operatorUserId: state.device.session.username ?? undefined,
            sessionId: sessionIdRef.current,
          });
          revisionRef.current = response.revision;
          setStatus("saved");
        })
        .catch((error) => {
          console.error("DVOR 220 configuration persistence failed:", error);
          setStatus("error");
        });
    });
  }, [store]);

  return <span className="sr-only" role="status" aria-live="polite">{status}</span>;
}

function Dme320ConfigPersistence({ store }: { store: Dme320StoreApi }) {
  const revisionRef = useRef(0);
  const readyRef = useRef(false);
  const sessionIdRef = useRef<string | null>(null);
  const persistChainRef = useRef(Promise.resolve());
  const [status, setStatus] = useState<SyncStatus>("");

  useEffect(() => {
    sessionIdRef.current = createSessionId();
    readyRef.current = false;
    let cancelled = false;
    let deferredHydration: (() => void) | null = null;

    async function hydrate() {
      setStatus("loading");
      try {
        let response = await loadSimulatorConfig("dme-320");
        if (!response.persisted) response = await initializeSimulatorConfig("dme-320");
        const running = dme320ConfigAdapter.parseConfig(response.appliedConfig);
        const flash = dme320ConfigAdapter.parseConfig(response.backupConfig ?? response.appliedConfig);
        if (!running || !flash) throw new Error("Cấu hình DME 320 từ server không hợp lệ.");
        if (cancelled) return;
        if (store.getState().simulation.scenario.active) setStatus("");
        deferredHydration = hydrateDme320ProfilesWhenIdle(
          store, running, flash, parameterChangesFromHistory(response.history, "RMS"),
          () => {
            revisionRef.current = response.revision;
            readyRef.current = true;
            setStatus("saved");
          },
        );
      } catch (error) {
        if (cancelled) return;
        console.error("DME 320 configuration hydration failed:", error);
        setStatus("error");
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
      readyRef.current = false;
      deferredHydration?.();
    };
  }, [store]);

  useEffect(() => {
    return store.subscribe((state, previousState) => {
      if (!readyRef.current) return;
      const current = state.simulation.config;
      const previous = previousState.simulation.config;
      const action = getDme320ConfigPersistenceAction(state.simulation, previousState.simulation);
      if (!action) return;

      const running = extractDme320Config(current.running);
      const previousRunning = extractDme320Config(previous.running);
      const previousFlash = extractDme320Config(previous.flash);
      const flash = action === "flash-save" || action === "restore"
        ? extractDme320Config(current.flash)
        : undefined;
      persistChainRef.current = persistChainRef.current
        .then(async () => {
          const response = await applySimulatorConfig({
            simulatorId: "dme-320",
            action,
            config: running,
            backupConfig: flash,
            expectedRevision: revisionRef.current,
            changedFields: collectChangedConfigFields(
              action === "flash-save" ? previousFlash : previousRunning,
              action === "flash-save" ? extractDme320Config(current.flash) : running,
            ),
            operatorUserId: state.simulation.session.userId ?? undefined,
            sessionId: sessionIdRef.current,
          });
          revisionRef.current = response.revision;
          setStatus("saved");
        })
        .catch((error) => {
          console.error("DME 320 configuration persistence failed:", error);
          setStatus("error");
        });
    });
  }, [store]);

  return <span className="sr-only" role="status" aria-live="polite">{status}</span>;
}

export function SimulatorConfigPersistence({
  simulatorId,
}: {
  simulatorId: SupportedSimulatorConfigId;
}) {
  if (simulatorId === "dvor-1150a") return <Dvor1150aConfigPersistence />;
  if (simulatorId === "dme-1119a") return <Dme1119aConfigPersistence />;
  return null;
}

export function Dvor1150ConfigPersistenceBoundary() {
  return <Dvor1150ConfigPersistence />;
}

export function Dvor220ConfigPersistenceBoundary({ store }: { store: Dvor220StoreApi }) {
  return <Dvor220ConfigPersistence store={store} />;
}

export function Dme320ConfigPersistenceBoundary({ store }: { store: Dme320StoreApi }) {
  return <Dme320ConfigPersistence store={store} />;
}
