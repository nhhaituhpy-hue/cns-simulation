import { expect, it } from 'vitest';
import { portBanks } from '@/modules/operations/vsat/rack-ports';

it('routes the IF pair only through the active modem; exposes both ends and the separate power feeds', () => {
  const common = ['ac', 'dc', 'ups', 'ifRx', 'ifTx', 'buc', 'lnb', 'antenna', 'management', 'select'];
  for (const chain of ['scpc', 'tdma'] as const) {
    const ids = portBanks(chain).flatMap((bank) => bank.ports.map((port) => port.key));
    expect(ids.sort()).toEqual(
      [
        ...common,
        ...(chain === 'scpc'
          ? ['mpPower', 'cdmPower', 'e1', 'serial', 'alarm', 'lan1']
          : ['celPower', 'rx2', 'usb', 'lan1', 'lan2']),
      ].sort(),
    );
    const modem = portBanks(chain).find((bank) => bank.unit === (chain === 'scpc' ? 'cdm' : 'cel'));
    expect(modem?.ports.filter((p) => p.key.startsWith('if')).map((p) => p.name)).toEqual(
      chain === 'scpc' ? ['Rx', 'Tx'] : ['RX1', 'TX OUT'],
    );
  }
});

it('offers a real Ethernet patch for SCPC IP traffic independent of management', () => {
  expect(
    portBanks('scpc')
      .flatMap((b) => b.ports)
      .find((p) => p.key === 'lan1')?.name,
  ).toBe('TRAFFIC');
});
