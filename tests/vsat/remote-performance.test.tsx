import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { initial, snapshot } from '@/modules/operations/vsat/engine';
import { Performance } from '@/modules/operations/vsat/RemotePerformance';

it('plots actual samples on the simulation clock, without extra browser-timer points, and isolates runs', () => {
  const state = initial();
  const view = snapshot(state);
  const props = { state, view, lang: 'en' as const, online: true };
  const { rerender } = render(<Performance {...props} />);
  const plot = () => screen.getByRole('img', { name: /Eb\/No/ });
  expect(plot().querySelectorAll('circle')).toHaveLength(1);
  rerender(<Performance {...props} state={{ ...state, now: 100 }} />);
  expect(plot().querySelectorAll('circle')).toHaveLength(1);
  rerender(<Performance {...props} state={{ ...state, now: 1200 }} view={{ ...view, ebNo: 0 }} />);
  expect(plot().querySelectorAll('circle')).toHaveLength(2);
  expect(plot().textContent).toContain('0 dB');
  fireEvent.change(screen.getByRole('combobox', { name: 'Measurement' }), { target: { value: 'throughput' } });
  expect(screen.getByRole('img', { name: /Throughput/ }).textContent).toContain(`${view.throughput} kbps`);
  rerender(<Performance {...props} state={{ ...state, runId: 'next' }} />);
  expect(screen.getByRole('img').querySelectorAll('circle')).toHaveLength(1);
  rerender(<Performance {...props} online={false} />);
  expect(screen.queryByRole('img')).toBeNull();
});
