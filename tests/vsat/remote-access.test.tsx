import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { initial } from '@/modules/operations/vsat/engine';
import { Access } from '@/modules/operations/vsat/RemoteAccess';

it('requests a scoped role without credentials and enforces protocol and frozen-session boundaries', () => {
  const state = initial();
  const send = vi.fn();
  const props = {
    state,
    send,
    disabled: false,
    lang: 'en' as const,
    unit: 'cdm' as const,
    protocol: 'web' as const,
    online: true,
  };
  const { rerender } = render(<Access {...props} />);
  const control = () => screen.getByRole('button', { name: 'Control' });
  fireEvent.click(control());
  expect(send).toHaveBeenCalledWith({ type: 'access', key: 'cdm', source: 'web', value: 'control' });
  expect(screen.queryByRole('textbox')).toBeNull();
  rerender(<Access {...props} online={false} />);
  expect(control()).toBeDisabled();
  rerender(<Access {...props} disabled />);
  expect(control()).toBeDisabled();
  rerender(<Access {...props} state={{ ...state, access: { cdm: 'control' } }} lang="vi" protocol="snmp" />);
  expect(screen.getByRole('button', { name: 'Điều khiển' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
  expect(send).toHaveBeenLastCalledWith({ type: 'access', key: 'cdm', source: 'snmp', value: 'off' });
});
