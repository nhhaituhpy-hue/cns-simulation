import { indicated } from './engine-alarms';
import type { PanelProps } from './panel';
import type { Menu } from './rack-menu';

export type Unit = 'mp' | 'cdm';
export function cdmIndication(a: PanelProps['view']['alarms'][number]) {
  return a.unit === 'cdm' && ['unlock', 'carrier-off'].includes(a.id);
}
const mpUnits = ['mp', 'card', 'e1'];
export function faults(p: PanelProps, unit: Unit, past = false) {
  // CDM-570AL pp.143–145: receive unlock outranks secondary RX faults.
  // Do not turn a simulated cable/LO cause into a modem indication.
  if (unit === 'cdm') return past ? [] : p.view.alarms.filter(cdmIndication);
  return (past ? p.state.history : p.view.alarms).filter((a) => indicated(a) && mpUnits.includes(a.unit));
}
export function summary(p: PanelProps, unit: Unit, node: Menu, index: number) {
  const { state, view: v } = p;
  const x = state.values;
  switch (node.read) {
    case 'alarms':
    case 'history': {
      if (unit === 'cdm' && node.read === 'history') {
        const row = state.cdmLog[index] ?? state.cdmLog[0];
        return row ? [`Log ${state.cdmLog.indexOf(row) + 1} · ${row.at} ms`, `${row.kind} · ${row.title}`] : [node.label, 'None'];
      }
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
