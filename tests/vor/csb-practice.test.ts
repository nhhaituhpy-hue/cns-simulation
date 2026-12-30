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
  const d = dvor.createCsbPractice();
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
