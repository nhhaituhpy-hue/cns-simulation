import { fireEvent, render, screen } from '@testing-library/react';
import { afterAll, expect, it } from 'vitest';
import { createCsbPractice } from '@/lib/dvor1150a';
import { useVorPmdtStore } from '@/stores/vor-pmdt-store';
import { Dvor1150aHardwareStage } from '@/components/vor/dvor1150a-hardware-stage';

const proto = HTMLDialogElement.prototype;
const old = Object.getOwnPropertyDescriptor(proto, 'showModal');
if (!old) Object.defineProperty(proto, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.open=true; } });
afterAll(()=>{ if(!old) Reflect.deleteProperty(proto,'showModal'); });

it('separates selection, cancellation and actual card replacement',()=>{
  const state=useVorPmdtStore.getState;
  expect(state().startReviewScenario(createCsbPractice("maintenance"))).toBe(true);
  state().login('SEC3','THREE');
  state().openView('tx-data','tx-data-main',['Transmitters','Data'],'Transmitter Data');
  state().setScenarioStage('hardware');
  const ui=render(<Dvor1150aHardwareStage />);
  const button=screen.queryByRole('button',{name:'Thay'});
  expect(button).not.toBeNull();
  expect(button).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox',{name:/1A5A3/}));
  expect(state().scenarioHardwareSelection).toEqual([]);
  expect(state().data.txPower[0].tx1).toBe(0);
  fireEvent.click(screen.getByRole('button',{name:'Hủy'}));
  expect(state().scenarioStage).toBe('pmdt');
  ui.unmount();
  state().setScenarioStage('hardware');
  render(<Dvor1150aHardwareStage />);
  fireEvent.click(screen.getByRole('checkbox',{name:/1A5A4/}));
  fireEvent.click(screen.getByRole('checkbox',{name:/1A5A3/}));
  expect(screen.getByRole('checkbox',{name:/1A5A4/})).not.toBeChecked();
  fireEvent.click(screen.getByRole('button',{name:'Thay'}));
  expect(state().scenarioStage).toBe('pmdt');
  expect(state().data.txPower[0].tx1).toBe(80);
});
