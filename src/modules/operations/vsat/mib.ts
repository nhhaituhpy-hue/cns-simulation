import { catalog, type Param, type Snapshot } from './engine';

export type Unit = 'buc' | 'cdm';
export type Reading = {
  kind: 'reading';
  key: keyof Pick<
    Snapshot,
    'current' | 'temperature' | 'lock' | 'ebNo' | 'rxLevel' | 'esNo' | 'cn' | 'margin'
  >;
  label: string;
  vi: string;
  suffix: string;
};
export const readings: Record<Unit, Reading[]> = {
  buc: [
    { kind: 'reading', key: 'current', label: 'Current', vi: 'Dòng điện', suffix: 'A' },
    {
      kind: 'reading',
      key: 'temperature',
      label: 'Heatsink temperature',
      vi: 'Nhiệt độ tản nhiệt',
      suffix: '°C',
    },
  ],
  cdm: [
    { kind: 'reading', key: 'ebNo', label: 'Eb/No', vi: 'Eb/No', suffix: 'dB' },
    { kind: 'reading', key: 'lock', label: 'Rx lock', vi: 'Khóa thu', suffix: '' },
    { kind: 'reading', key: 'rxLevel', label: 'Rx level', vi: 'Mức thu', suffix: 'dBm' },
    { kind: 'reading', key: 'esNo', label: 'Es/No', vi: 'Es/No', suffix: 'dB' },
    { kind: 'reading', key: 'cn', label: 'C/N', vi: 'C/N', suffix: 'dB' },
    { kind: 'reading', key: 'margin', label: 'Margin', vi: 'Dự trữ', suffix: 'dB' },
  ],
};

// MN-LPOD Rev 10 §4.3.3 and MN-CDM570A Rev 1 §7.2.3. These are event
// identifiers, never instances. Keep v1 trap numbers distinct from v2 OIDs.
export type Notice = { kind: 'notice'; name: string; oid: string; trap: number; v1Name: string };
const root = '1.3.6.1.4.1.6247';
export const enterprise = { name: 'comtechEFData', oid: root };
const authentication: Notice = {
  kind: 'notice',
  name: 'Authentication Failure',
  v1Name: 'Authentication Failure',
  trap: 5,
  oid: '1.3.6.1.6.3.1.1.5.5',
};
function lpod(id: number, name: string): Notice {
  return { kind: 'notice', name, v1Name: `${name}V1`, oid: `${root}.48.1.3.1.${id}`, trap: 62474800 + id };
}
function modem(id: number, name: string): Notice {
  return { kind: 'notice', name, v1Name: name, oid: `${root}.85.1.3.1.${id}`, trap: 6247240 + id };
}
export const notices: Record<Unit, Notice[]> = {
  buc: [
    lpod(1, 'lpodPowerSupply24V1Status'),
    lpod(2, 'lpodPowerSupply24V2Status'),
    lpod(3, 'lpodPowerSupplyLNBStatus'),
    lpod(4, 'lpodPowerSupply13VStatus'),
    lpod(5, 'lpodPowerSupply10VStatus'),
    lpod(6, 'lpodRFPowerSupply10V1Status'),
    lpod(7, 'lpodRFPowerSupply10V2Status'),
    lpod(8, 'lpodPowerSupply7V8TStatus'),
    lpod(9, 'lpodPowerSupply5V8TStatus'),
    lpod(10, 'lpodPowerSupply2V5TStatus'),
    lpod(11, 'lpodPowerSupply1V2TStatus'),
    lpod(12, 'lpodPowerSupplyNeg5V8TStatus'),
    lpod(13, 'lpodFan1Status'),
    lpod(14, 'lpodFan2Status'),
    lpod(15, 'lpodTemperatureStatus'),
    lpod(16, 'lpodShutdownStatus'),
    lpod(17, 'lpodI2CStatus'),
    lpod(18, 'lpodForwardPowerStatus'),
    lpod(19, 'lpodChecksumStatus'),
    lpod(20, 'lpodFPGADoneStatus'),
    lpod(21, 'lpodBUCLockDetectStatus'),
    lpod(22, 'lpodRefLockDetectStatus'),
    lpod(23, 'lpodLNBCSStatus'),
    lpod(24, 'lpodSwitchStatus'),
    authentication,
  ],
  cdm: [
    modem(1, 'cdm570aUnitAlarm'),
    modem(2, 'cdm570aTxTrafficAlarm'),
    modem(3, 'cdm570aRxTrafficAlarm'),
    modem(4, 'cdm570aLODUAlarm'),
    { kind: 'notice', name: 'Cold Start', v1Name: 'Cold Start', trap: 1, oid: '1.3.6.1.6.3.1.1.5.1' },
    { kind: 'notice', name: 'Link Up', v1Name: 'Link Up', trap: 4, oid: '1.3.6.1.6.3.1.1.5.4' },
    authentication,
  ],
};

// MN-CDM570A §7.2.4: System group; RFC 1213 pp. 13–14, RFC 1157 §3.2.6.3.
export const systemDescription = {
  kind: 'system',
  name: 'sysDescr.0',
  key: 'cdm',
  oid: '1.3.6.1.2.1.1.1.0',
  value: 'CDM-570AL TST',
} as const;
// Never expose the full catalog: trainer, stored-only and other-unit controls
// have no place in this simulated management interface.
export type Setting = Param & { kind: 'setting' };
function controls(unit: Unit, keys: string[]): Setting[] {
  return keys.flatMap((key): Setting[] => {
    const field = catalog.get(key);
    if (!field || field.trainer || field.unit !== unit || field.fidelity === 'stored-only') return [];
    return [{ ...field, kind: 'setting' }];
  });
}
export const settings = {
  buc: controls('buc', ['amp', 'attenuation', 'mute']),
  cdm: controls('cdm', ['carrier', 'txPower', 'txFreq', 'rxFreq', 'aupc']),
};
export type MibNode = Reading | Setting | Notice | typeof systemDescription;
export function symbolOf(node: MibNode) {
  return 'key' in node && node.kind !== 'system' ? `TST.${node.key}` : node.name;
}
