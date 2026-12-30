import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { MonitorStatus } from '@/components/vor/screens/monitor-status';
import { RmsMaintenanceAlerts } from '@/components/vor/screens/rms-maintenance-alerts';
import { PmdtSidebar } from '@/components/vor/pmdt-sidebar';
import { TxDataMain } from '@/components/vor/screens/tx-data-main';
import { useVorPmdtStore as store } from '@/stores/vor-pmdt-store';
import { buildDvor1150aSnapshot, createCsbPractice } from '@/lib/dvor1150a';

afterEach(() => { cleanup(); store.getState().reset(); });
const lamp = (label:string) => screen.getByText(label).parentElement!.querySelector('.pmdt-monitor-status-mark')!.textContent;

it.each([1,2] as const)('never interprets a primary alarm on MON2 as Secondary on MON%i', n => {
  store.getState().startReviewScenario(createCsbPractice('maintenance'));
  render(<MonitorStatus monitorNumber={n} />);
  expect(lamp('Primary Alarm')).toBe('R');
  expect(lamp('Secondary Alarm')).toBe('');
  expect(lamp('Pre-Alarm')).toBe('');
  expect(lamp('Maintenance Alert')).toBe('Y');
  expect(lamp('Antenna #1 Az Fault - RF Level')).toBe('Y');
});
it('scopes secondary indications to the affected CCA, not a warning or a primary alarm', () => {
  store.getState().reset();
  const config=structuredClone(store.getState().config);
  config.monitor.routing.hz30Modulation={primary:false,secondary:true};
  config.monitor.calibration.mon2.hz30ModulationScale=180;
  const derived=buildDvor1150aSnapshot(config);
  store.setState({config,derived,data:derived.data});
  const {rerender}=render(<MonitorStatus monitorNumber={1} />);
  expect(lamp('Secondary Alarm')).toBe('');
  rerender(<MonitorStatus monitorNumber={2} />);
  expect(lamp('Secondary Alarm')).toBe('Y');
  expect(lamp('Pre-Alarm')).toBe('');
  expect(lamp('Primary Alarm')).toBe('');
});
it('matches Figure 3-10 blank AGen positions and shows TX1 carrier loss',()=>{
  store.getState().startReviewScenario(createCsbPractice('maintenance'));
  render(<><RmsMaintenanceAlerts/><PmdtSidebar/><TxDataMain/></>);
  expect(screen.queryByLabelText('Primary Alarm, AGen 1')).toBeNull();
  expect(screen.getByLabelText('Primary Alarm, Mon 2')).toBeChecked();
  expect(screen.getByLabelText('Maintenance Alert, AGen 1')).toBeChecked();
  expect(document.querySelector('[data-vor-field-id="txPower.0.tx1"]')).toHaveTextContent('0.0');
  expect(document.querySelector('[data-vor-field-id="txVswr.0.value1"]')).toHaveTextContent('—');
});

it('renders the selected main, actual antenna and TX1 Off before the first clock tick', () => {
  expect(store.getState().startReviewScenario(createCsbPractice())).toBe(true);
  const view = render(<><RmsMaintenanceAlerts/><PmdtSidebar/></>);
  expect(view.container.querySelector('[data-vor-field-id="transmitters.tx1.main"] .pmdt-indicator')).toHaveTextContent(/^$/);
  view.unmount();
  store.setState({ loginDialogOpen: false });
  render(<><RmsMaintenanceAlerts/><PmdtSidebar/></>);
  for (const [tx, values] of [['tx1', ['G', '', '', 'R']], ['tx2', ['', 'G', '', '']]] as const) {
    const cells = ['main', 'antenna', 'load', 'off'].map(key =>
      document.querySelector(`[data-vor-field-id="transmitters.${tx}.${key}"] .pmdt-indicator`)?.textContent?.trim());
    expect(cells).toEqual(values);
  }
  expect(screen.getByLabelText('Primary Alarm, Mon 1')).not.toBeChecked();
  expect(screen.getByLabelText('Primary Alarm, Mon 2')).not.toBeChecked();
  expect(screen.getByLabelText('Maintenance Alert, AGen 1')).toBeChecked();
});
