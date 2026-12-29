import type { Chain } from './engine';

type Kind = 'coax' | 'rj' | 'dsub' | 'usb' | 'iec' | 'dc';
export type Port = { key: string; name: string; kind: Kind; route: string; node: string };
type Bank = { unit: string; label: string; ref: string; ports: Port[] };
function port(key: string, name: string, kind: Kind, route: string, node = key): Port {
  return { key, name, kind, route, node };
}

// TST patch schedule. Only fitted interfaces are drawn. The two modems do not share a carrier.
export function portBanks(chain: Chain): Bank[] {
  const scpc = chain === 'scpc';
  const management = port('management', scpc ? 'M&C' : 'ETH', 'rj', 'RJ-45 ↔ NMS', 'nms');
  const select = port('select', '1:1', 'dsub', 'CONTROL ↔ A/B', 'switch');
  const banks: Bank[] = scpc
    ? [
        {
          unit: 'mp',
          label: 'MEGAPLEX-4100',
          ref: 'RAD · 126–132',
          ports: [port('mpPower', 'PS', 'iec', 'UPS → PS-A/B', 'mp')],
        },
        {
          unit: 'cdm',
          label: 'CDM-570AL',
          ref: 'CDM · 64–65',
          ports: [
            port('cdmPower', 'AC IN', 'iec', 'UPS → AC', 'cdm'),
            port('ifRx', 'Rx', 'coax', 'N ← LNB'),
            port('serial', 'DATA', 'dsub', 'DB25 ↔ MP', 'service'),
            port('lan1', 'TRAFFIC', 'rj', 'RJ-45 ↔ MP', 'lan'),
            management,
            select,
            port('e1', 'G.703', 'dsub', 'DB15 ↔ MP'),
            port('alarm', 'ALARMS', 'dsub', 'DB15 → TST', 'cdm'),
            port('ifTx', 'Tx', 'coax', 'N → BUC'),
          ],
        },
      ]
    : [
        {
          unit: 'cel',
          label: 'CEL-230',
          ref: 'CEL · 9–11',
          ports: [
            port('ifRx', 'RX1', 'coax', 'LNB → RX1'),
            port('rx2', 'RX2', 'coax', 'LNB → RX2', 'cel'),
            port('ifTx', 'TX OUT', 'coax', 'TX → BUC'),
            port('usb', 'CONSOLE', 'usb', 'miniUSB', 'cel'),
            port('lan1', 'LAN1', 'rj', 'RJ-45 ↔ LAN', 'lan'),
            port('lan2', 'LAN2', 'rj', 'RJ-45 ↔ LAN', 'lan'),
            port('celPower', 'AC IN', 'iec', 'UPS → AC', 'cel'),
          ],
        },
        { unit: 'switch', label: 'TST · A/B', ref: 'TST', ports: [management, select] },
      ];
  return [
    ...banks,
    {
      unit: 'antenna',
      label: 'IFL · ODU',
      ref: 'TST',
      ports: [
        port('buc', 'BUC', 'coax', 'IF TX → BUC'),
        port('lnb', 'LNB', 'coax', 'LNB → IF RX'),
        port('antenna', 'ANT', 'coax', 'RF ↔ FEED'),
      ],
    },
    {
      unit: 'power',
      label: 'UPS · PDU',
      ref: 'TST',
      ports: [
        port('ac', 'AC', 'iec', 'AC → PDU', 'power'),
        port('dc', 'DC', 'dc', 'DC → PDU', 'power'),
        port('ups', 'UPS', 'iec', 'UPS ↔ PDU', 'power'),
      ],
    },
  ];
}
