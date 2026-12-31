// @vitest-environment node
import { selexReferenceCriterionIds } from '@/lib/scenario-exams/hardware-presentation';
import { expect, it } from 'vitest';
import * as dvor from '@/lib/dvor1150a';
import { createVorPmdtStore } from '@/stores/vor-pmdt-store';
import { evaluateScenarioExamResult } from '@/lib/scenario-exams/evaluation';
import { guideDvor1150a } from '@/lib/scenarios/guide-selex';
import { dvorHardwareOccurrenceKey } from '@/modules/devices/dvor-1150a/block-diagram-data';

function setup() {
  expect(dvor.createCsbPractice).toBeTypeOf('function');
  const d = dvor.createCsbPractice("maintenance");
  expect(dvor.validateDvor1150aScenarioDefinition(d)).toEqual([]);
  expect(dvor.parseDvor1150aScenarioDefinition(JSON.parse(JSON.stringify(d)))).toEqual(d);
  const s = createVorPmdtStore().getState;
  expect(s().startReviewScenario(d)).toBe(true);
  expect(s().login('SEC3', 'THREE')).toBe(true);
  const key = dvorHardwareOccurrenceKey(d.diagnosis!.expectedHardware[0]);
  const power = () => s().data.txPower[0].tx1;
  const inspect = () => s().openView('tx-data','tx-data-main',['Transmitters','Data'],'Transmitter Data');
  const guide = () => guideDvor1150a(s(),s().scenario);
  const payload = () => structuredClone({checkpoint: { config: s().config, scenarioId: d.id, scenarioRunId: s().scenario.runId, scenarioStartedAt: s().scenario.startedAt, scenarioStage: s().scenarioStage }, scenarioHardwareSelection:s().scenarioHardwareSelection, actionHistory:s().actionHistory, evidenceStats:s().evidenceStats, attemptEvents:s().attemptEvents});
  const grade = (p=payload()) => evaluateScenarioExamResult('dvor-1150a', d, p);
  return {d,s,key,power,inspect,guide,payload,grade};
}
it('isolates failed CSB to TX1; checking a box and swapping the wrong card cannot repair it',()=>{
  const {s,key,power,inspect,guide,grade}=setup();
  expect(power()).toBe(0);
  expect(s().derived.monitors.mon1.parameters.txPower.value).toBe(0);
  expect(s().data.txPower[1].tx1).toBeGreaterThan(0);
  expect(s().data.txPower[0].tx2).toBeGreaterThan(0);
  expect(guide()?.text).toContain('Transmitter Data');
  expect(s().replacePracticeCard(key)).toBe(false);
  inspect();
  s().setScenarioStage('hardware');
  expect(s().replacePracticeCard('carrier-amplifier::diagram-carrier-2::carrier-1a5a4')).toBe(true);
  expect(power()).toBe(0);
  expect(grade().solved).toBe(false);
  s().setScenarioStage('hardware');
  expect(s().replacePracticeCard(key)).toBe(true);
  expect(power()).toBeCloseTo(80);
  expect(grade()).toMatchObject({hardwareComplete:true,solved:false});
});

it('requires measured 100 W, post-replacement Apply of power and phase, two green monitors and release of bypass',()=>{
  const {s,d,key,power,inspect,guide,grade,payload}=setup();
  inspect();
  s().setScenarioStage('hardware');
  expect(s().replacePracticeCard(key)).toBe(true);
  s().setConfigValue(dvor.csbPower,100);
  expect(power()).toBe(80);
  expect(s().applyConfigChanges()).toBe(true);
  expect(power()).toBe(100);
  expect(grade().solved).toBe(false);
  expect(guide()?.text).toContain('33');
  s().setConfigValue(dvor.csbPhase,33);
  expect(s().applyConfigChanges()).toBe(true);
  expect(grade().solved).toBe(false);
  s().setConfigValue('simulation.integralMonitorBypass',false);
  for(const monitor of Object.values(s().derived.monitors)) {
    expect(monitor.parameters.txPower.value).toBe(100);
    expect(Object.entries(monitor.parameters).filter(([,p])=>p.indicator!=='green')).toEqual([]);
  }
  expect(grade().status).toBe('SOLVED');
  expect(guide()?.solved).toBe(true);
  const forged=payload();
  forged.actionHistory.find(a=>a.controlId==='practice-replace-card')!.input='other';
  expect(grade(forged).solved).toBe(false);
  const tampered=payload();
  tampered.checkpoint.config.simulation.csbTx1='failed';
  expect(grade(tampered).solved).toBe(false);
  expect(s().startReviewScenario(d)).toBe(true);
  expect(power()).toBe(0);
  expect(grade().solved).toBe(false);
  expect(s().startReviewScenario(dvor.createCarrierAmplifierTx2Scenario())).toBe(true);
  expect(s().config.simulation.csbTx1).toBeUndefined();
});
it.each(['On before repair', 'Off after SOLVED', 'Off after early release'])('ignores accepted Bypass no-op: %s', step => {
  const {s,key,inspect,guide,grade}=setup();
  const bypass = (on: boolean) => s().setConfigValue('simulation.integralMonitorBypass',on);
  const repeat = (on: boolean) => {
    bypass(on);
    expect(s().actionHistory.at(-1)).toMatchObject({accepted:true,controlId:'simulation.integralMonitorBypass',
      before:{monitorBypass:on},after:{monitorBypass:on}});
  };
  if (step === 'On before repair') repeat(true);
  inspect();
  s().setScenarioStage('hardware');
  expect(s().replacePracticeCard(key)).toBe(true);
  const early = step === 'Off after early release';
  if (early) bypass(false);
  s().setConfigValue(dvor.csbPower,100);
  s().setConfigValue(dvor.csbPhase,33);
  expect(s().applyConfigChanges()).toBe(true);
  if (!early) bypass(false);
  if (step === 'Off after SOLVED') expect(grade().status).toBe('SOLVED');
  if (step !== 'On before repair') repeat(false);
  expect(grade().solved).toBe(!early);
  expect(guide()?.solved === true).toBe(!early);
});

it('does not allow calibration before replacement or accept malformed opted-in assignments',()=>{
  const {s,d}=setup();
  s().setConfigValue(dvor.csbPower,100);
  expect(s().configDirty).toBe(false);
  expect(dvor.parseDvor1150aScenarioDefinition({...d,practiceRepair:'unknown'})).toBeNull();
  expect(dvor.parseDvor1150aScenarioDefinition({...d,taskTargets:[]})).toBeNull();
});

it('counts recovery as required in the practice report and indicates actual PA loss',()=>{
  const {s,d}=setup();
  expect(selexReferenceCriterionIds('dvor-1150a',d)).toEqual([]);
  expect(s().data.systemPowerStatus.find(row=>row.name==='Carrier PA')?.tx1).toBe('red');
});
it('does not accept a practice-only RF model supplied to historical scenarios',()=>{
  const {d,payload}=setup();
  const old=dvor.createDefaultDvor1150aScenarioDefinition();
  const p=payload();
  p.checkpoint.scenarioId=old.id;
  expect(evaluateScenarioExamResult('dvor-1150a',old,p).status).toBe('UNVERIFIED');
  expect(d.practiceRepair).toBe('csb-tx1-v1');
});
it('guides recovery when phase was adjusted before power and bypass was released too early',()=>{
  const {s,key,inspect,guide,grade}=setup();
  inspect();s().setScenarioStage('hardware');s().replacePracticeCard(key);
  s().setConfigValue(dvor.csbPhase,33);s().applyConfigChanges();
  s().setConfigValue(dvor.csbPower,100);s().applyConfigChanges();
  s().setConfigValue('simulation.integralMonitorBypass',false);
  expect(grade().solved).toBe(false);
  expect(guide()?.text).toContain('Bypass');
  s().setConfigValue('simulation.integralMonitorBypass',true);
  expect(guide()?.text).toContain('pha');
  s().setConfigValue(dvor.csbPhase,32);s().applyConfigChanges();
  s().setConfigValue(dvor.csbPhase,33);s().applyConfigChanges();
  s().setConfigValue('simulation.integralMonitorBypass',false);
  expect(grade().solved).toBe(true);
});

it('keeps TX1 routed under Bypass but loses the decoded field on BOTH monitors with zero CSB', () => {
  const {s} = setup();
  const {derived, data}=s();
  expect(derived.voting).toMatchObject({ activeTransmitter:'tx1', transferRequested:false });
  expect(data.monitorIntegral).toMatchObject({normal:false,priAlarm:true,bypass:true});
  for (const m of Object.values(derived.monitors)) {
    expect(m.primaryAlarm).toBe(true);
    expect(m.parameters.azimuth).toMatchObject({value:'—', indicator:'gray'});
    for (const k of ['hz30Modulation','hz9960Modulation','deviation','identModulation','identCode'] as const) {
      expect(m.parameters[k]).toMatchObject({value:'—',indicator:'gray',executiveAlarm:false});
    }
    expect(m.parameters.identStatus).toMatchObject({value:'No Ident',indicator:'red'});
    expect(m.parameters.rfLevel).toMatchObject({value:'LOW',indicator:'red',executiveAlarm:true});
    expect(m.parameters.txPower).toMatchObject({value:0,indicator:'red',executiveAlarm:true});
    expect(m.sidebandVswr).toHaveLength(48); // antenna samples, not the four PA channels
  }
  expect(derived.monitorAnnunciation).toEqual({alarm:true,preAlarm:false});
  expect(data.alert).toBe(true);
});

it('shows the same lost field in the sidebar and integral table, without a phantom VSWR or PA fault on TX2', () => {
  const {s,inspect,key} = setup();
  const pa = (tx:'tx1'|'tx2',label:string) => s().derived.transmitterStatus[tx].txCarrierPaAlerts.find(a=>a.label===label)?.indicator;
  expect(s().data.sidebarParams.azimuth.value).toBe('—');
  expect(s().data.sidebarParams.rfLevel).toEqual({value:'LOW', status:'alarm'});
  expect(s().data.notchData).toHaveLength(0);
  expect(s().data.txVswr[0]).toMatchObject({value1:null, value2:1});
  expect(s().data.txFrequency[0].value1).not.toBeNull(); // separate divider
  for (const name of ['Carrier Power','Carrier Forward Power']) {
    expect(pa('tx1',name)).toBe('red');
    expect(pa('tx2',name)).toBe('green');
  }
  for (const name of ['Carrier Frequency','Carrier Reflected Power','PA Thermal Shutdown']) expect(pa('tx1',name)).toBe('green');
  inspect();s().setScenarioStage('hardware');expect(s().replacePracticeCard(key)).toBe(true);
  expect(s().data.txVswr[0].value1).not.toBeNull();
  expect(s().data.sidebarParams.azimuth.value).toBeTypeOf('number');
  expect(s().data.sidebarParams.rfLevel.value).toBeTypeOf('number');
  expect(pa('tx1','Carrier Power')).toBe('green');
  expect(pa('tx1','Carrier Forward Power')).toBe('red');
  expect(pa('tx1','CSB to SBO Phase Control')).toBe('red');
  s().setConfigValue(dvor.csbPower,100);expect(s().applyConfigChanges()).toBe(true);
  expect(pa('tx1','Carrier Forward Power')).toBe('green');
  expect(pa('tx1','CSB to SBO Phase Control')).toBe('red');
  s().setConfigValue(dvor.csbPhase,33);expect(s().applyConfigChanges()).toBe(true);
  expect(pa('tx1','CSB to SBO Phase Control')).toBe('green');
  expect(s().data.alert).toBe(false);
});

it('synchronizes the RMS alert matrix with each MON and the failed generator, without unrelated screenshot alarms', () => {
  const {s,key,inspect}=setup();
  const flags = (label:string) => s().data.monitorAgenAlerts.find(row=>row.label===label);
  expect(flags('Primary Alarm')).toMatchObject({mon1:true,mon2:true});
  expect(flags('Pre-Alarm')).toMatchObject({mon1:false,mon2:false});
  expect(flags('Maintenance Alert')).toMatchObject({agen1:true,agen2:false});
  for(const label of ['File System Fault','Backplane Switch Mismatch','Secondary Alarm']) expect(flags(label)).toMatchObject({mon1:false,mon2:false});
  expect(s().data.generalAlerts.find(a=>a.id==='local-mode')?.checked).toBe(true);
  inspect();s().setScenarioStage('hardware');s().replacePracticeCard(key);
  s().setConfigValue(dvor.csbPower,100);s().applyConfigChanges();
  expect(flags('Maintenance Alert')?.agen1).toBe(true);
  s().setConfigValue(dvor.csbPhase,33);s().applyConfigChanges();
  expect(flags('Primary Alarm')).toMatchObject({mon1:false,mon2:false});
  expect(flags('Maintenance Alert')).toMatchObject({agen1:false,agen2:false});
});

it('takes the sidebar from MON2 after a transfer, not from the failed TX1 path', () => {
  const {s}=setup();
  const c=structuredClone(s().config);
  Object.assign(c.transmitters.tx1,{load:true,onAir:false});
  Object.assign(c.transmitters.tx2,{load:false,onAir:true});
  c.monitor.calibration.mon2.rfLevelOffset=1;
  const x=dvor.buildDvor1150aSnapshot(c);
  expect(x.voting.activeTransmitter).toBe('tx2');
  expect(x.monitors.mon2.parameters.rfLevel.value).not.toBe(x.monitors.mon1.parameters.rfLevel.value);
  expect(x.data.sidebarParams.rfLevel.value).toBe(x.monitors.mon2.parameters.rfLevel.value);
  expect(x.data.sidebarParams.azimuth.value).toBeTypeOf('number');
  c.station.monitorConfig='Single Monitor';
  const single=dvor.buildDvor1150aSnapshot(c);
  expect(single.data.sidebarParams.rfLevel.value).toBe(single.monitors.mon1.parameters.rfLevel.value);
});
it('does not mistake a secondary alarm for a pre-alarm in the RMS matrix',()=>{
  const {s}=setup();const c=structuredClone(s().config);
  for(const field of ['rfLevel','txPower','identStatus'] as const) c.monitor.routing[field]={primary:false,secondary:true};
  const x=dvor.buildDvor1150aSnapshot(c);
  expect(x.data.monitorAgenAlerts.find(r=>r.label==='Secondary Alarm')).toMatchObject({mon1:true,mon2:true});
  expect(x.data.monitorAgenAlerts.find(r=>r.label==='Pre-Alarm')).toMatchObject({mon1:false,mon2:false});
  expect(x.monitors.mon1.parameters.rfLevel).toMatchObject({indicator:'yellow',executiveAlarm:true});
  expect(x.monitorAnnunciation.preAlarm).toBe(false);
});

it('keeps Integral Bypass and both MON alarms out of the unused Standby row (Fig. 3-7)',()=>{
  const {s}=setup();const c=structuredClone(s().config);
  const values=()=>dvor.buildDvor1150aSnapshot(c).data.rmsMonitorTransmitterStatus.monitors.map(r=>r.bypass);
  expect(values()).toEqual([true,false]);
  expect(s().data.rmsMonitorTransmitterStatus.monitors).toMatchObject([
    {name:'Integral',primaryAlarm:true,secondaryAlarm:false}, {name:'Standby',primaryAlarm:false,secondaryAlarm:false}
  ]);
  c.station.monitorConfig='Single Monitor';expect(values()).toEqual([true,false]);
  c.simulation.integralMonitorBypass=false;expect(values()).toEqual([false,false]);
});

it('opens after changeover on the first observable frame and on replay', () => {
  const d = dvor.createCsbPractice();
  const store = createVorPmdtStore();
  const s = store.getState;
  const observed: unknown[] = [];
  const unsubscribe = store.subscribe(state => {
    if (state.scenario.active) observed.push(state.data.transmitters);
  });
  const expected = {
    tx1: { main: 'green', antenna: 'gray', load: 'gray', off: 'red' },
    tx2: { main: 'gray', antenna: 'green', load: 'gray', off: 'gray' },
  };
  const preview = dvor.previewDvor1150aScenario(d);
  expect(preview.snapshot.data.transmitters).toMatchObject(expected);
  for (const start of [() => s().startReviewScenario(d), () => s().restoreScenario(), () => s().startReviewScenario(d)]) {
    expect(start()).toBe(true);
    expect(s().data.transmitters).toMatchObject(expected);
    expect(s().derived.mainTransmitter).toBe('tx1');
    expect(s().derived.voting.activeTransmitter).toBe('tx2');
    expect(s().config.transmitters.tx2.onAir).toBe(true);
    expect(s().configDraft).toEqual(s().config);
    expect(s().faultHistory.events).toHaveLength(1);
    expect(s().faultHistory.events[0].lcu).toMatchObject({antenna:'tx1', primaryAlarm:true});
    expect(s().monitorElapsed).toBe(0);
    expect(s().actionHistory).toEqual([]);
    expect(s().attemptEvents).toEqual([]);
  }
  unsubscribe();
  expect(observed.length).toBeGreaterThan(0);
  for (const lamps of observed) expect(lamps).toMatchObject(expected);
});

it('retains the actual protection deadline outside practice and the TX1 trip in the drill', () => {
  const d=dvor.createCsbPractice();
  expect(d.startPolicy.startMonitorBypassed).toBe(false);
  expect(d.configuration.station.standbyMode).toBe('Hot Standby');
  const s=createVorPmdtStore().getState;
  s().replaceConfig(dvor.configurationForDvor1150aScenario(d, s().config));
  const alarm=s().config.monitor.timers.shutdown;
  s().advanceMonitorTime(alarm-0.1);
  expect(s().derived.voting.activeTransmitter).toBe('tx1');
  expect(s().data.monitorIntegral.priAlarm).toBe(true);
  expect(s().data.txPower[1].tx1).toBeGreaterThan(0);
  s().advanceMonitorTime(0.1);
  expect(s().derived.voting.activeTransmitter).toBe('tx2');
  expect(s().faultHistory.events).toHaveLength(1);
  const afterProtection = s().data.transmitters;
  expect(s().startReviewScenario(d)).toBe(true);
  expect(s().data.transmitters).toEqual(afterProtection);
  expect(s().derived.voting.activeTransmitter).toBe('tx2');
  expect(s().data.transmitters.tx1.off).toBe('red');
  expect(s().data.transmitters.tx2.antenna).toBe('green');
  expect(s().data.rmsMonitorTransmitterStatus.transmitterOn).toEqual({tx1:false,tx2:true});
  expect(s().data.generalAlerts.find(r=>r.id==='standby-tx')?.checked).toBe(true);
  expect(s().data.alert).toBe(true);
  expect(s().data.rmsStatus.maintenanceAlert).toBe(true);
  expect(s().data.monitorAgenAlerts.find(row=>row.label==='Maintenance Alert')).toMatchObject({mon1:false,mon2:false,agen1:true,agen2:false});
  expect(s().data.monitorIntegral).toEqual({normal:true,priAlarm:false,secAlarm:false,bypass:false});
  for(const m of Object.values(s().derived.monitors)) expect(Object.values(m.parameters).filter(p=>p.indicator!=='green')).toEqual([]);
  s().advanceMonitorTime(30);
  expect(s().derived.voting.activeTransmitter).toBe('tx2');
  expect(s().faultHistory.events).toHaveLength(1);
  expect(s().faultHistory.events[0].lcu).toMatchObject({antenna:'tx1',primaryAlarm:true,bypass:false});
  expect(s().faultHistory.events[0].alarm.rows.find(r=>r.label==='Tx Power')?.mon1Value).toBe('0.0');
  expect(s().data.txPower[0].tx1).toBe(0);
  expect(s().data.txPower[0].tx2).toBeCloseTo(100);
  expect(s().data.txPower[1].tx1).toBe(0);
  expect(s().startReviewScenario(dvor.createCsbPractice('maintenance'))).toBe(true);
  expect(s().derived.voting.activeTransmitter).toBe('tx1');
  expect(s().data.monitorIntegral.bypass).toBe(true);
  expect(s().faultHistory.events).toHaveLength(0);
});

it('checks the faulty branch in Load and isolates it before repair, then requires actual TX1 recovery and bypass release',()=>{
  const {s,inspect,key}=setup(); const d=dvor.createCsbPractice();expect(s().startReviewScenario(d)).toBe(true);
  const guide=()=>guideDvor1150a(s(),s().scenario);
  const grade=()=>evaluateScenarioExamResult('dvor-1150a',d,{checkpoint:{config:s().config,scenarioId:d.id,scenarioRunId:s().scenario.runId,scenarioStartedAt:s().scenario.startedAt,scenarioStage:s().scenarioStage},scenarioHardwareSelection:s().scenarioHardwareSelection,actionHistory:s().actionHistory,evidenceStats:s().evidenceStats,attemptEvents:s().attemptEvents});
  s().openView('monitor-fault-history','monitor-fault-history',['Monitor 1','Fault History'],'Fault History');
  s().setConfigValue('simulation.local',true); inspect();
  expect(guide()?.text).toContain('Bypass');
  s().setConfigValue('simulation.integralMonitorBypass',true);
  expect(guide()?.text).toContain('Load');
  s().setScenarioStage('hardware');expect(s().replacePracticeCard(key)).toBe(false);s().setScenarioStage('pmdt');
  expect(s().setTransmitterMode('tx1','load')).toBe(true);
  expect(s().data.txPower[0].tx1).toBe(0);
  expect(s().data.txPower[1].tx1).toBeGreaterThan(0);
  expect(s().derived.voting.activeTransmitter).toBe('tx2');
  expect(s().data.monitorIntegral.normal).toBe(true);
  inspect();expect(guide()?.text).toContain('Off');
  s().setScenarioStage('hardware');expect(s().replacePracticeCard(key)).toBe(false);s().setScenarioStage('pmdt');
  expect(s().setTransmitterMode('tx1','off')).toBe(true);
  s().setScenarioStage('hardware');expect(s().replacePracticeCard(key)).toBe(true);
  expect(s().data.txPower[0].tx1).toBe(0);expect(grade().solved).toBe(false);
  expect(guide()?.text).toContain('Antenna');
  expect(s().setTransmitterMode('tx1','main')).toBe(true);
  expect(s().data.txPower[0].tx1).toBe(80);
  s().setConfigValue(dvor.csbPower,100);s().applyConfigChanges();
  s().setConfigValue(dvor.csbPhase,33);s().applyConfigChanges();
  s().setConfigValue('simulation.integralMonitorBypass',false);
  expect(s().data.alert).toBe(false);expect(grade().status).toBe('SOLVED');
  expect(s().faultHistory.events).toHaveLength(1);
  const noTripProof = s().actionHistory.map(event => event.controlId === 'monitor-fault-history'
    ? { ...event, after: { ...event.after, tx1Trip: false } } : event);
  expect(evaluateScenarioExamResult('dvor-1150a',d,{checkpoint:{config:s().config,scenarioId:d.id,scenarioRunId:s().scenario.runId,
    scenarioStartedAt:s().scenario.startedAt,scenarioStage:s().scenarioStage},scenarioHardwareSelection:s().scenarioHardwareSelection,
    actionHistory:noTripProof,evidenceStats:s().evidenceStats,attemptEvents:s().attemptEvents}).solved).toBe(false);
});

it('keeps the selected Main separate from Antenna on an older automatic checkpoint without Main', () => {
  const d = dvor.createCsbPractice();
  const s = createVorPmdtStore().getState;
  expect(s().startReviewScenario(d)).toBe(true);
  const {config, configDraft, configurationBackup, configDirty, needBackup, scenarioStage, diagnosticState, scenario} = s();
  const checkpoint = {config, configDraft, configurationBackup, configDirty, needBackup, scenarioStage, diagnosticState,
    scenarioId: d.id, scenarioRunId: scenario.runId, scenarioStartedAt: scenario.startedAt};
  const r = createVorPmdtStore().getState;
  expect(r().startReviewScenario(d)).toBe(true);
  r().restoreScenarioEvidence({checkpoint: structuredClone(checkpoint), actionHistory: [], attemptEvents: []});
  expect(r().derived.mainTransmitter).toBe('tx1');
  expect(r().data.transmitters).toEqual(s().data.transmitters);
  expect(r().data.generalAlerts.find(row => row.id === 'standby-tx')?.checked).toBe(true);
  expect(r().faultHistory.events).toHaveLength(1);
});

it('keeps the last good prior sample, alarm and RMS transitions at the original trip time on reload', () => {
  const d = dvor.createCsbPractice();
  const s = createVorPmdtStore({now: () => new Date('2026-11-22T05:00:00Z')}).getState;
  expect(s().startReviewScenario(d)).toBe(true);
  const trip = s().faultHistory.events[0];
  for (const mon of ['mon1','mon2'] as const) {
    expect(trip.prior[mon]?.rows.find(x => x.label === 'Tx Power')?.[`${mon}Value`]).toBe('100.0');
    expect(trip.alarm.rows.find(x => x.label === 'Tx Power')?.[`${mon}Value`]).toBe('0.0');
  }
  const entries = s().data.alarmLogs.filter(l => l.alarm === 'Tx Power' && l.type === 'Monitor 1');
  expect(entries.map(e=>e.state)).toEqual(['Normal','Alarm']);
  expect(s().data.maintenanceLogs.some(e=>e.alert === 'Standby Tx on the Air' && e.state==='Alert')).toBe(true);
  const {config,configDraft,configurationBackup,configDirty,needBackup,scenarioStage,diagnosticState,scenario} = s();
  const r = createVorPmdtStore({now: () => new Date('2026-11-22T06:00:00Z')}).getState;
  expect(r().startReviewScenario(d)).toBe(true);
  r().restoreScenarioEvidence({checkpoint:{config,configDraft,configurationBackup,configDirty,needBackup,scenarioStage,diagnosticState,
    scenarioId:d.id,scenarioRunId:scenario.runId,scenarioStartedAt:scenario.startedAt},actionHistory:[],attemptEvents:[]});
  expect(r().faultHistory.events).toEqual([trip]);
  expect(r().data.alarmLogs).toEqual(s().data.alarmLogs);
  expect(r().data.maintenanceLogs).toEqual(s().data.maintenanceLogs);
  r().advanceMonitorTime(2);
  expect(r().data.alarmLogs).toEqual(s().data.alarmLogs);
  expect(r().startReviewScenario(dvor.createDefaultDvor1150aScenarioDefinition())).toBe(true);
  expect(r().faultHistory.events).toHaveLength(0);
  expect(r().data.alarmLogs).not.toEqual(s().data.alarmLogs);
});

it('requires the trip on Fault History before replacing a card in the automatic exercise',()=>{
  const {s,inspect,key}=setup();const d=dvor.createCsbPractice();expect(s().startReviewScenario(d)).toBe(true);
  expect(guideDvor1150a(s(),s().scenario)?.text).toContain('Fault History');
  s().setConfigValue('simulation.local',true);s().setConfigValue('simulation.integralMonitorBypass',true);
  s().setTransmitterMode('tx1','load');inspect();s().setTransmitterMode('tx1','off');s().setScenarioStage('hardware');
  expect(s().replacePracticeCard(key)).toBe(false);
});

it('loads legacy auto without changing the examiner checkpoints',()=>{
  const d=dvor.createCsbPractice('legacy-auto');
  expect(dvor.parseDvor1150aScenarioDefinition(d)).toEqual(d);
  expect(dvor.csbHistoryRequired(d)).toBe(false);
  expect(dvor.csbHistoryRequired(dvor.createCsbPractice())).toBe(true);
});

it('records accepted RMS commands once, newest first, across ticks and checkpoint reload', () => {
  const { s, inspect } = setup();
  const d = dvor.createCsbPractice();
  expect(s().startReviewScenario(d)).toBe(true);
  s().setConfigValue('simulation.integralMonitorBypass', true);
  expect(s().actionHistory.at(-1)?.accepted).toBe(false);
  inspect();
  expect(s().data.rmsCommandLogs).toEqual([]);
  s().setConfigValue('simulation.local', true);
  expect(s().actionHistory.at(-1)?.accepted).toBe(true);
  s().setConfigValue('simulation.integralMonitorBypass', true);
  expect(s().actionHistory.at(-1)?.accepted).toBe(true);
  const { rmsCommandLogs, alarmLogs, maintenanceLogs } = s().data;
  expect(rmsCommandLogs.map(row => row.command)).toEqual(['Set simulation.integralMonitorBypass', 'Set simulation.local']);
  s().advanceMonitorTime(2);
  expect(s().data.rmsCommandLogs).toEqual(rmsCommandLogs);
  expect(s().derived.data.rmsCommandLogs).toEqual(rmsCommandLogs);
  const { config, configDraft, configurationBackup, configDirty, needBackup, scenarioStage, diagnosticState,
    scenario, actionHistory, attemptEvents, faultHistory, parameterChangeLogs } = s();
  const r = createVorPmdtStore().getState;
  expect(r().startReviewScenario(d)).toBe(true);
  r().restoreScenarioEvidence({ actionHistory, attemptEvents, checkpoint: {
    config, configDraft, configurationBackup, configDirty, needBackup, scenarioStage, diagnosticState,
    scenarioId: d.id, scenarioRunId: scenario.runId, scenarioStartedAt: scenario.startedAt,
    incidentHistory: { events: faultHistory.events, parameters: parameterChangeLogs, alarmLogs, maintenanceLogs, rmsCommandLogs },
  } });
  r().advanceMonitorTime(2);
  expect(r().data.rmsCommandLogs).toEqual(rmsCommandLogs);
  expect(r().derived.data.rmsCommandLogs).toEqual(rmsCommandLogs);
  expect(r().restoreScenario()).toBe(true);
  expect(r().data.rmsCommandLogs).toEqual([]);
});

it('starts with clean CSB handover logs after a Monitor 1 watchdog exclusion, including on replay', () => {
  const now = () => new Date('2026-11-22T05:00:00Z');
  const d = dvor.createCsbPractice();
  const fresh = createVorPmdtStore({ now }).getState;
  expect(fresh().startReviewScenario(d)).toBe(true);
  const { alarmLogs, maintenanceLogs } = fresh().data;
  expect(alarmLogs.length).toBeGreaterThan(0);
  expect(maintenanceLogs.length).toBeGreaterThan(0);
  const s = createVorPmdtStore({ now }).getState;
  expect(s().setMonitorTestResponse('mon1', false)).toBe(true);
  s().advanceMonitorTime(600);
  expect(s().monitorTests.excluded).toEqual(['mon1']);
  for (const start of [() => s().startReviewScenario(d), () => s().restoreScenario()]) {
    expect(start()).toBe(true);
    expect(s().monitorTests.excluded).toEqual([]);
    expect(s().data.alarmLogs).toEqual(alarmLogs);
    expect(s().data.maintenanceLogs).toEqual(maintenanceLogs);
    expect(s().data.rmsCommandLogs).toEqual([]);
    expect(s().derived.data).toBe(s().data);
    expect(s().faultHistory.events).toEqual(fresh().faultHistory.events);
    s().advanceMonitorTime(2);
    expect(s().data.alarmLogs).toEqual(alarmLogs);
    expect(s().data.maintenanceLogs).toEqual(maintenanceLogs);
  }
});
