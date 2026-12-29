import { cleanup, render, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import { initial, snapshot } from '@/modules/operations/vsat/engine';
import { Remote } from '@/modules/operations/vsat/Remote';
afterEach(cleanup);
for (const mode of ['buc', 'modem'] as const) {
  it(`${mode} never forwards pasted shell syntax, simulator shortcuts, foreign device frames or credentials`, () => {
    const state = initial();
    state.access[mode === 'buc' ? 'buc' : 'cdm'] = 'control';
    const send = vi.fn();
    render(
      <Remote
        {...{
          state,
          view: snapshot(state),
          mode,
          send,
          lang: 'en',
          disabled: false,
          selected: '',
          select: vi.fn(),
          open: vi.fn(),
        }}
      />,
    );
    const protocol = within(screen.getByRole('group', { name: 'Management protocol' }));
    fireEvent.click(protocol.getByRole('button', { name: 'Telnet' }));
    const input = screen.getByLabelText('Command');
    for (const value of [
      'GET gain;pwd',
      'SET gain 55',
      'REBOOT',
      'SHOW status',
      'GET constructor',
      '<1/ATT=Infinity',
      '<1/MUT=1;ls',
      '<1/MUT=1<1/TMP?',
      '<1/MUT=0x1',
      '<1/ATT=22.00',
      '<1/MUT=2',
      '<1/ATT=01.01',
      '<1/ATT?'.repeat(20),
      'password hidden-local-string',
      mode === 'buc' ? '<1/TXO=1' : '<1/ATT=03.25',
    ]) {
      fireEvent.change(input, { target: { value } });
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(send).not.toHaveBeenCalled();
    }
    expect(screen.getByRole('log')).not.toHaveTextContent('hidden-local-string');
    fireEvent.click(protocol.getByRole('button', { name: 'SNMP' }));
    expect(screen.queryByLabelText('Command')).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });
}
