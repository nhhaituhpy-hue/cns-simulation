import type { PanelProps } from './panel';
import type { Menu } from './rack-menu';

export type Unit = 'mp' | 'cdm';
const alarmUnits = { mp: ['mp', 'card', 'e1'], cdm: ['cdm', 'ifTx', 'ifRx', 'buc', 'lnb', 'carrier'] };
export function faults(p: PanelProps, unit: Unit, past = false) {
  return (past ? p.state.history : p.view.alarms).filter((a) => alarmUnits[unit].includes(a.unit));
}
export function summary(p: PanelProps, unit: Unit, node: Menu, index: number) {
  const { state, view: v } = p;
  const x = state.values;
  switch (node.read) {
    case 'alarms':
    case 'history': {
      const list = faults(p, unit, node.read === 'history');
      const item = list[index] ?? list[0];
      return [
        item ? `${item.severity.toUpperCase()} ${list.indexOf(item) + 1}/${list.length}` : node.label,
        item?.title ?? 'None',
      ];
    }
    case 'rx':
      return [v.lock ? `Eb/No=${v.ebNo} dB` : 'Demod: Not Locked', `RSL=${v.rxLevel} dBm`];
    case 'tx':
      return [`Tx:${x.txFreq} MHz ${x.carrier ? 'ON' : 'OFF'}`, `${x.modulation} ${x.fec} ${x.txPower} dBm`];
    case 'route':
      return [
        `1:1 Online: ${v.backup.cdm ? 'B' : 'A'}`,
        `Control: ${state.connections.select ? 'ON' : 'OFF'}`,
      ];
    case 'interface':
      return [`Interface: ${x.interface}`, `${x.dataRate} kbps`];
    case 'stats':
      return [`${v.throughput} kbps`, `Loss=${v.loss}%`];
    case 'odu':
      return [`BUC ${v.temperature} C ${v.current} A`, `LNB ${v.power.lnb ? `${x.lnbVoltage} V` : 'OFF'}`];
    case 'aupc':
      return [`AUPC ${x.aupc ? 'ON' : 'OFF'}`, `Boost ${v.boost} dB`];
    case 'test':
      return ['Test Mode: Norm', 'TST · Monitor only'];
    case 'link':
      return [`C/N=${v.cn} dB`, `Margin=${v.margin} dB`];
    case 'card':
      return ['I/O 1 · E1', state.faults.mpCard ? 'FAULT' : 'ON LINE'];
    case 'clock':
      return [`Clock: ${x.clock}`, `E1 ${v.e1Sync ? 'SYNC' : 'LOS'}`];
    case 'inventory':
      return ['PS-A PS-B CL-A', 'I/O 1 · E1'];
    default:
      return [node.label, ''];
  }
}
