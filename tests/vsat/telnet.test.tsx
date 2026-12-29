import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useReducer } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { initial, snapshot, transition, type Command, type Options } from '@/modules/operations/vsat/engine';
import { Terminal } from '@/modules/operations/vsat/RemoteTerminal';

afterEach(cleanup);
function session(unit: 'buc' | 'cdm' = 'buc', options: Options = {}, accept = true) {
  const sent = vi.fn();
  let external: (cmd: Command) => void;
  function Panel() {
    const [state, dispatch] = useReducer(transition, options, (init) => {
      const start = initial(init);
      start.access[unit] = 'control';
      return start;
    });
    external = dispatch;
    function send(cmd: Command) {
      sent(cmd);
      if (accept) dispatch(cmd);
    }
    return (
      <Terminal
        {...{
          unit,
          state,
          send,
          view: snapshot(state),
          open: vi.fn(),
          select: vi.fn(),
          selected: '',
          disabled: false,
          lang: 'en',
          writable: true,
          protocol: 'telnet',
        }}
      />
    );
  }
  render(<Panel />);
  const input = screen.getByRole('textbox', { name: 'Command' });
  const log = screen.getByRole('log');
  function key(name: string) {
    fireEvent.keyDown(input, { key: name });
  }
  function run(value: string) {
    fireEvent.change(input, { target: { value } });
    key('Enter');
  }
  return { sent, input, log, key, run, later: (cmd: Command) => act(() => external(cmd)) };
}

it('pairs a framed request with the device reply and only acknowledges an applied write', () => {
  const { sent, run, log } = session();
  run('<1/MUT=1');
  expect(sent).toHaveBeenCalledExactlyOnceWith({ type: 'set', source: 'telnet', key: 'mute', value: true });
  expect(log).toHaveTextContent('<1/MUT=1');
  expect(log).toHaveTextContent('>0001/MUT=');
  expect(log).not.toHaveTextContent('>0001/MUT=1');
  run('<0001/MUT?');
  expect(log).toHaveTextContent('>0001/MUT=1');
  expect(sent).toHaveBeenLastCalledWith({ type: 'inspect', source: 'telnet', key: 'mute' });
});

it('accepts padded addresses and lower-case LPOD instructions; mismatched addresses do not respond', () => {
  const { sent, run, log } = session('buc', { values: { remoteAddress: 412 } });
  run('<1/MUT=1');
  expect(sent).not.toHaveBeenCalled();
  expect(log).toHaveTextContent('No response');
  run('<412/att=12.25');
  run('<0412/ATT?');
  expect(log).toHaveTextContent('>0412/ATT=12.25');
  run('<412/SPA=0002');
  expect(log).toHaveTextContent('>0412/SPA=');
  run('<02/SPA?');
  expect(log).toHaveTextContent('>0002/SPA=0002');
});

it('shows LPOD configuration as CR-separated fields, current temperature and utility status', () => {
  const { run, log } = session();
  run('<1/AMP=0');
  run('<1/AMP?');
  expect(log).toHaveTextContent('>0001/AMP=0');
  run('<1/ATT?');
  expect(log).toHaveTextContent('>0001/ATT=00.00');
  run('<1/TMP?');
  expect(log).toHaveTextContent('>0001/TMP=+40.0');
  run('<1/RCS?');
  expect(log).toHaveTextContent('>0001/RCS= ATT=00.00 AMP=0 MUT=0 ONL=1 ESW=1 AOF=00.00 AFR=1 XRF=N/A');
  run('<1/RUS?');
  expect(log).toHaveTextContent('>0001/RUS= ADR=0001 BDR=09600 REF=087');
});

it('reports the hardware mute on a thermal fault, not a writable third state', () => {
  const { run, sent, log } = session('buc', { faults: { bucHot: true } });
  run('<1/MUT?');
  expect(log).toHaveTextContent('>0001/MUT=2');
  run('<1/MUT=2');
  expect(log).toHaveTextContent('>0001/MUT?');
  expect(sent).toHaveBeenCalledTimes(1);
});

it('rejects invalid syntax before permissions and never replays credentials or malformed commands', () => {
  const { sent, run, input, log, key } = session('buc', { allowed: [] });
  for (const line of [
    'SHOW status',
    'SET mute ON',
    'GET current',
    'root:secret',
    '<1/SRC=secret',
    '<1/MUT=secret',
    '<1/ATT=15.15',
    '<1/ATT=1.00',
    '<1/ATT=20.25',
    '<1/TMP=40',
    '<1/XYZ?',
    '<1/TXO?',
  ])
    run(line);
  expect(sent).not.toHaveBeenCalled();
  expect(log).not.toHaveTextContent(/secret|SHOW|SET mute|GET current/);
  expect(log).toHaveTextContent('>0001/ATT?');
  expect(log).toHaveTextContent('>0001/TMP?');
  expect(log).toHaveTextContent('>0001/XYZ!');
  expect(log).toHaveTextContent('>0001/TXO!');
  expect(log).not.toHaveTextContent('Operation not permitted');
  run('<1/MUT=1');
  expect(log).toHaveTextContent('Operation not permitted');
  expect(log).not.toHaveTextContent('>0001/MUT=');
  expect(sent).not.toHaveBeenCalled();
  run('<1/MUT?');
  run('<1/ATT?');
  run('unsafe');
  key('ArrowUp');
  expect(input).toHaveValue('<1/ATT?');
  key('ArrowUp');
  expect(input).toHaveValue('<1/MUT?');
  key('ArrowDown');
  expect(input).toHaveValue('<1/ATT?');
  key('Escape');
  expect(input).toHaveValue('');
  run('Q');
  expect(sent).toHaveBeenLastCalledWith({ type: 'access', key: 'buc', source: 'telnet', value: 'off' });
});

it('requests explicit confirmation before an LPOD reboot; cancel is safe', () => {
  const { sent, run } = session();
  run('<1/RBT=1');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel action' }));
  expect(sent).not.toHaveBeenCalled();
  run('<1/RBT=1');
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  expect(sent).toHaveBeenCalledExactlyOnceWith({ type: 'reboot', source: 'telnet', key: 'buc' });
});

it('does not report success when the host does not record the command', () => {
  const { run, log } = session('buc', {}, false);
  run('<1/MUT=1');
  expect(log).not.toHaveTextContent('>0001/MUT=');
  expect(log).toHaveTextContent('No response');
});

it('uses the CDM-570AL base modem grammar, signed power, CMO 1 and serial example address', () => {
  const { run, log, sent } = session('cdm');
  run('<1/TXO=0');
  expect(sent).toHaveBeenCalledExactlyOnceWith({
    type: 'set',
    source: 'telnet',
    key: 'carrier',
    value: false,
  });
  run('<1/TFQ?');
  expect(log).toHaveTextContent('>0001/TFQ=1200.0000');
  run('<0/TFQ=0950.9872');
  run('<0000/TFQ?');
  expect(log).toHaveTextContent('>0000/TFQ=0950.9872');
  run('<1/TPL=13.4');
  expect(sent).toHaveBeenLastCalledWith({ type: 'set', source: 'telnet', key: 'txPower', value: -13.4 });
  run('<1/TPL?');
  expect(log).toHaveTextContent('>0001/TPL=13.4');
  sent.mockClear();
  for (const line of ['<1/MUT?', '<1/TMP?', '<1/txo=1', '<1/TXO=3', '<1/TFQ=950', '<1/RFQ=2250.0001'])
    run(line);
  expect(sent).not.toHaveBeenCalled();
  expect(log).toHaveTextContent('>0001/MUT!');
  expect(log).toHaveTextContent('>0001/TXO?');
  expect(log).toHaveTextContent('>0001/RFQ?');
});

it('uses mode and lock-dependent replies rather than fabricated readings', () => {
  const { run, sent, log } = session('cdm', { values: { aupc: true, lnbPower: false } });
  run('<1/TPL=13.4');
  expect(sent).not.toHaveBeenCalled();
  expect(log).toHaveTextContent('>0001/TPL*');
  run('<1/EBN?');
  expect(log).toHaveTextContent('>0001/EBN=99.9');
});

it('restores keyboard focus after Escape cancels reboot', () => {
  const { input, run, sent } = session();
  input.focus();
  run('<1/RBT=1');
  const cancel = screen.getByRole('button', { name: 'Cancel action' });
  expect(cancel).toHaveFocus();
  fireEvent.keyDown(cancel, { key: 'Escape' });
  expect(input).toHaveFocus();
  expect(sent).not.toHaveBeenCalled();
});

it('does not mistake an engine rejection for an accepted write', () => {
  function Panel() {
    const [state, dispatch] = useReducer((s: ReturnType<typeof initial>, cmd: Command) =>
      transition({ ...s, allowed: [] }, cmd), undefined, () => {
      const start = initial();
      start.access.buc = 'control';
      return start;
    });
    return (
      <Terminal
        state={state}
        view={snapshot(state)}
        send={(cmd) => dispatch(cmd)}
        open={vi.fn()}
        select={vi.fn()}
        selected=""
        disabled={false}
        unit="buc"
        lang="vi"
        writable
        protocol="telnet"
      />
    );
  }
  render(<Panel />);
  fireEvent.change(screen.getByRole('textbox', { name: 'Lệnh' }), { target: { value: '<1/AMP=0' } });
  fireEvent.click(screen.getByRole('button', { name: 'Chạy' }));
  expect(screen.getByRole('log')).not.toHaveTextContent('>0001/AMP=');
  expect(screen.getByRole('log')).toHaveTextContent('Thao tác không được phép');
});


it('never confirms a dropped Telnet write from a later identical event', () => {
  const { run, log, later } = session('buc', {}, false);
  run('<1/MUT=1');
  expect(log).toHaveTextContent('No response');
  later({ type: 'set', source: 'telnet', key: 'mute', value: true });
  expect(log).not.toHaveTextContent('>0001/MUT=');
  expect(log).toHaveTextContent('No response');
});

it('retains verified profile frames in recall without emitting learner actions', () => {
  const { sent, input, log, run, key } = session();
  run('<1/LRS=3');
  run('<1/LRS?');
  expect(sent).not.toHaveBeenCalled();
  expect(log).toHaveTextContent('>0001/LRS=3');
  key('ArrowUp');
  expect(input).toHaveValue('<1/LRS?');
  key('ArrowUp');
  expect(input).toHaveValue('<1/LRS=3');
});
