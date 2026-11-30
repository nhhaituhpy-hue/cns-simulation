import { describe, expect, it } from "vitest";
import { cloneDefaultDmePmdtData } from "@/lib/dme-pmdt-defaults";
import { deriveDmeCabinetLedState } from "@/lib/dme1119a/cabinet-leds";
import { recomputeDmeDerivedData } from "@/lib/dme1119a/derived-data";
import { dmeLcuAlarmKeys } from "@/lib/dme1119a/lcu-display";
import { createDmePmdtStore } from "@/stores/dme-pmdt-store";

describe('DME LCU source matrix', () => {
  it('uses Integral/Standby classification, independently of which CCA measured the alarm', () => {
    const data = cloneDefaultDmePmdtData();
    const rule = data.monitorConfigGeneral.find(r => r.parameter === 'Delay')!;
    Object.assign(rule, {integralPrimary:true, integralSecondary:false, standbyPrimary:false, standbySecondary:true});
    for (const rows of [data.integralData, data.standbyData]) {
      const delay = rows.find(r => r.label === 'Delay')!;
      delay.mon1Status = delay.mon2Status = 'alarm';
    }
    expect(deriveDmeCabinetLedState(data).lcu.monitors).toEqual({ integral:{1:'primary-alarm',2:'primary-alarm'}, standby:{1:'secondary-alarm',2:'secondary-alarm'} });
  });
  it('reads per-CCA values, omits ERP on standby and exposes current trigger selections', async () => {
    const {dmeLcuScreen} = await import('@/lib/dme1119a/lcu-display');
    const d=cloneDefaultDmePmdtData();
    const tuples = (n:number) => Object.fromEntries(dmeLcuScreen(d,n).rows);
    expect(tuples(0)['TX Power']).toBe('1011'); expect(tuples(1)['TX Power']).toBe('1033');
    expect(tuples(2)['TX Power']).toBe('968'); expect(tuples(3)['TX Power']).toBe('963');
    expect(Object.keys(tuples(0))).toEqual(['Delay','Spacing','TX Power','ERP','Eff','PRF']);
    expect(Object.keys(tuples(2))).toEqual(['Delay','Spacing','TX Power','Eff','PRF']);
    d.monitorTrigger.monitor2='Forward Power'; expect(tuples(4)).toEqual({'Monitor 1':'Integral Delay','Monitor 2':'Forward Power'});
    d.rmsConfigStation.transmitterConfig='Single Transmitter'; expect(dmeLcuScreen(d,2).title).toBe('Triggers');
  });
  it('shows relay position independently from RF and the red OFF indicator', () => {
    const store = createDmePmdtStore();
    store.getState().lcuCommand('local');
    store.getState().lcuCommand('antenna', 2);
    store.getState().lcuCommand('off', 1);
    store.getState().lcuCommand('off', 2);
    const data = store.getState().data;
    const tx = deriveDmeCabinetLedState(data).lcu.transmitters;
    expect(tx[1]).toMatchObject({load:'green', antenna:'off', off:'red'});
    expect(tx[2]).toMatchObject({load:'off', antenna:'green', off:'red'});
    expect(data.integralData.find(r => r.label === 'Tx Power')?.mon2Value).toBe('0');
  });
  it('keeps a bypassed monitor fault visible but excludes it from audible alarms', async () => {
    const { dmeLcuAlarmKeys, sampleDmeLcuMonitors } = await import('@/lib/dme1119a/lcu-display');
    const d=cloneDefaultDmePmdtData(); d.integralData[0].mon2Status='alarm'; d.monitorTimers.integralShutdownDelay=0;
    const q=sampleDmeLcuMonitors(d, 0, new Map());
    expect(q.integral[2]).toBe('primary-alarm');
    expect(dmeLcuAlarmKeys(d,q)).toContain('integral:2:Delay:primary-alarm');
    d.monitors.integral.bypass=true;
    expect(dmeLcuAlarmKeys(d,q)).not.toContain('integral:2:Delay:primary-alarm');
    expect(q.integral[2]).toBe('primary-alarm');
    d.rmsStatus.rcsuCommunicationError=true;
    expect(dmeLcuAlarmKeys(d,q)).toContain('remoteControlFault');
  });
  it('does not sound twice for an isolated monitor fault via the aggregate RMS maintenance lamp', () => {
    let t = 0;
    const store = createDmePmdtStore({ now: () => new Date(t) });
    const s = store.getState;
    const d = structuredClone(s().data);
    d.monitorOffsets.monitor1.find(row => row.parameter === 'Delay Offset')!.integral = 1.2;
    store.setState({ data: recomputeDmeDerivedData(d) });
    const audible = () => dmeLcuAlarmKeys(s().data, s().lcuMonitors).filter(k => !s().lcuSilencedKeys.includes(k));
    expect(s().data.rmsStatus.maintenanceAlert).toBe(true);
    expect(audible()).toEqual([]);
    t = 7000; s().refreshClock();
    expect(audible()).toEqual(['integral:1:Delay:primary-alarm']);
    s().lcuCommand('silence'); expect(audible()).toEqual([]);
    const ac = structuredClone(s().data); ac.rmsStatus.acFailure = true;
    store.setState({ data: ac }); expect(audible()).toContain('maintenance:ac');
  });
  it('qualifies a continuous fault with the DME clock; a different fault cannot inherit its elapsed time', () => {
    let t=0; const store=createDmePmdtStore({now:()=>new Date(t)}); const s=()=>store.getState();
    const mark=(name:string) => {const d=structuredClone(s().data); for(const r of d.integralData) r.mon2Status=r.label===name?'alarm':'normal'; store.setState({data:d});};
    mark('Delay'); expect(s().lcuMonitors.integral[2]).not.toBe('primary-alarm');
    t=6000; s().refreshClock(); mark('Spacing'); t=7000; s().refreshClock(); expect(s().lcuMonitors.integral[2]).not.toBe('primary-alarm');
    t=13000; s().refreshClock(); expect(s().lcuMonitors.integral[2]).toBe('primary-alarm');
    mark(''); expect(s().lcuMonitors.integral[2]).toBe('normal');
  });
});
