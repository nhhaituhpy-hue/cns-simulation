import { expect, test } from 'vitest';
import { initial, snapshot, transition, type Options, type State } from '../../src/modules/operations/vsat/engine';

const tick = (s: State, ms: number) => transition(s, { type: 'tick', source: 'system', ms });
const enable = (s: State) => transition(s, { type: 'set', source: 'front', key: 'aupc', value: true });

test('AUPC cannot acquire its own feedback through a 7 dB fade', () => {
  const armed = enable(initial({ values: { rain: 7 } }));
  expect(armed.values.aupc).toBe(true);
  expect(snapshot(armed)).toMatchObject({ lock: false, tx: false, boost: 0 });
  const waiting = tick(armed, 4000);
  expect(snapshot(waiting)).toMatchObject({ lock: false, tx: false, boost: 0, txPower: 40 });
  const recovered = transition(waiting, { type: 'set', source: 'trainer', key: 'rain', value: 6 });
  expect(snapshot(tick(recovered, 3999))).toMatchObject({ lock: true, tx: true, boost: 0 });
  expect(snapshot(tick(recovered, 4000)).boost).toBe(2.4);
});

test('local lock alone cannot provide AUPC feedback if the peer cannot receive', () => {
  const armed = enable(initial({ values: { rain: 5, txPower: -22 } }));
  expect(snapshot(armed)).toMatchObject({ lock: true, tx: false, stopTx: 'carrier' });
  expect(snapshot(tick(armed, 24000))).toMatchObject({ lock: true, tx: false, boost: 0 });
});

test.each([
  [-30, 0],
  [-40, -10],
])('driven BUC at %i dBm IF reports low output even at %i dBm', (txPower, output) => {
  const view = snapshot(initial({ values: { txPower, gain: 50, attenuation: 20 } }));
  expect(view).toMatchObject({ txPower: output, tx: false, stopTx: 'buc', rx: true });
  expect(view.alarms).toContainEqual(expect.objectContaining({ id: 'low-tx', unit: 'buc' }));
});

test('no low output alarm without drive or with a disabled BUC', () => {
  const cases: Options[] = [
    { values: { carrier: false } },
    { connections: { ifTx: false } },
    { values: { mute: true } },
    { faults: { bucHot: true } },
    { connections: { buc: false } },
    { chain: 'tdma', faults: { tdma: true } },
  ];
  for (const options of cases) {
    const view = snapshot(initial(options));
    expect(view.txPower).toBe(0);
    expect(view.alarms.map((a) => a.id)).not.toContain('low-tx');
  }
});

test('each RF direction keeps its own loss when the other fails', () => {
  const muted = snapshot(initial({ values: { mute: true } }));
  expect(muted).toMatchObject({ loss: 100, tx: false, rx: true, directionLoss: { tx: 100, rx: 0 } });
  const noRx = snapshot(initial({ connections: { ifRx: false } }));
  expect(noRx).toMatchObject({ loss: 100, tx: true, rx: false, directionLoss: { tx: 0, rx: 100 } });
});

test('directional loss follows each margin, not the worse of the two or the service grant', () => {
  const weakTx = snapshot(initial({ values: { txPower: -25 } }));
  expect(weakTx).toMatchObject({ service: true, loss: 4, directionLoss: { tx: 4, rx: 0 } });
  const weakRx = snapshot(initial({ values: { rain: 5, txPower: -18 } }));
  expect(weakRx).toMatchObject({ service: true, loss: 4, directionLoss: { tx: 0, rx: 4 } });
  const congested = snapshot(initial({ chain: 'tdma', values: { load: 4096, mir: 1024 } }));
  expect(congested).toMatchObject({ loss: 75, directionLoss: { tx: 0, rx: 0 } });
});
