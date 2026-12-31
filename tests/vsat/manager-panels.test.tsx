import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, within } from '@testing-library/react';
import { initial, snapshot } from '@/modules/operations/vsat/engine';
import { Network } from '@/modules/operations/vsat/RemoteNetwork';
import { Device } from '@/modules/operations/vsat/RemoteDevice';
afterEach(cleanup);
function station(chain: 'tdma' | 'scpc') {
  const state = initial({ chain, connections: { e1: false } });
  return {
    state,
    view: snapshot(state),
    selected: 'mp',
    lang: 'en' as const,
    send: vi.fn(),
    select: vi.fn(),
    open: vi.fn(),
    disabled: false,
  };
}
it('filters the RADview repository and opens a live fault in the diagram without generating a command', () => {
  const p = station('scpc');
  render(<Network {...p} />);
  const tree = screen.getByRole('navigation', { name: 'Station tree' });
  const find = within(tree).getByRole('searchbox');
  fireEvent.change(find, { target: { value: 'lpod' } });
  expect(within(tree).queryByText('MP4100')).toBeNull();
  fireEvent.click(within(tree).getByRole('button', { name: 'Tree · BUC · LPOD' }));
  expect(p.select).toHaveBeenCalledWith('buc');
  const events = screen.getByRole('region', { name: 'Event Browser' });
  fireEvent.click(within(events).getByRole('button', { name: 'E1 loss of sync' }));
  expect(p.open).toHaveBeenCalledWith('diagram', 'e1');
  expect(p.send).not.toHaveBeenCalled();
});
it('renders live CEL interface state and links directly from the overview to the selected profile', () => {
  const p = station('tdma');
  const navigate = vi.fn();
  render(<Device {...p} page="overview" unit="cel" writable={false} navigate={navigate} />);
  const table = screen.getByRole('table', { name: 'Control Panel' });
  expect(table).toHaveTextContent('Demodulator 1');
  expect(table).toHaveTextContent('1500 MHz');
  fireEvent.click(within(table).getByRole('button', { name: 'TDM/SCPC RX' }));
  expect(navigate).toHaveBeenCalledWith('profiles');
  expect(p.send).not.toHaveBeenCalled();
});

it('does not localize a receive failure from simulator-only inputs in RADview', () => {
  for (const options of [{ values: { lnbPower: false } }, { faults: { lnbDrift: true } }]) {
    const state = initial(options);
    const page = render(<Network {...station('scpc')} state={state} view={snapshot(state)} />);
    const events = screen.getByRole('region', { name: 'Event Browser' });
    expect(events).toHaveTextContent('No receive lock');
    expect(events).not.toHaveTextContent(/No LNB power|LO offset/);
    expect(page.container.textContent).not.toContain('LNB · STOP');
    page.unmount();
  }
});
