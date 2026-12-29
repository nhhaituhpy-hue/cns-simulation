import { render, screen, fireEvent, within, cleanup } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import { Remote } from '@/modules/operations/vsat/Remote';
import { initial, snapshot } from '@/modules/operations/vsat/engine';

afterEach(cleanup);
for (const mode of ['buc', 'modem'] as const) {
  it(`${mode} separates HTTP, SNMP and restricted Telnet without granting write privileges on selection`, () => {
    const state = initial();
    const unit = mode === 'modem' ? 'cdm' : 'buc';
    state.access[unit] = 'view';
    const send = vi.fn();
    render(
      <Remote
        {...{
          mode,
          state,
          view: snapshot(state),
          lang: 'vi',
          send,
          open: vi.fn(),
          select: vi.fn(),
          selected: '',
          disabled: false,
        }}
      />,
    );
    const group = screen.getByRole('group', { name: 'Giao thức quản lý' });
    const choose = (name: string) => fireEvent.click(within(group).getByRole('button', { name }));
    choose('SNMP');
    expect(screen.getByRole('region', { name: 'MIB Browser' })).toBeVisible();
    expect(screen.queryByText('Danh mục lệnh')).toBeNull();
    choose('Telnet');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByText('Telnet yêu cầu quyền điều khiển.')).toBeVisible();
    expect(send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Điều khiển' }));
    expect(send).toHaveBeenCalledExactlyOnceWith({
      type: 'access',
      source: 'telnet',
      key: unit,
      value: 'control',
    });
  });
}
it('refuses a partial Amplifier group at the training journal limit', () => {
  const state = initial();
  state.access.buc = 'control';
  const send = vi.fn();
  render(
    <Remote
      {...{
        mode: 'buc' as const,
        state,
        view: snapshot(state),
        lang: 'en' as const,
        send,
        open: vi.fn(),
        select: vi.fn(),
        selected: '',
        disabled: false,
        remainingEvents: 1,
      }}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Config' }));
  fireEvent.change(screen.getByLabelText('Attenuation (dB)'), { target: { value: '1.25' } });
  const change = screen.getByRole('button', { name: 'Change Configuration' });
  expect(change).toBeEnabled();
  fireEvent.change(screen.getByLabelText('Amplifier'), { target: { value: 'false' } });
  expect(change).toBeDisabled();
  fireEvent.click(change);
  expect(send).not.toHaveBeenCalled();
});
it('does not offer a conflicting manual CDM power edit with AUPC enabled', () => {
  const state = initial({ values: { aupc: true } });
  state.access.cdm = 'control';
  render(
    <Remote
      {...{
        mode: 'modem' as const,
        state,
        view: snapshot(state),
        lang: 'en' as const,
        send: vi.fn(),
        open: vi.fn(),
        select: vi.fn(),
        selected: '',
        disabled: false,
      }}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Configuration' }));
  expect(screen.getByLabelText('Tx Power Level (dBm)')).toBeDisabled();
});
