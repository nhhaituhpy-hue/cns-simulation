import { useLayoutEffect, useRef, useState } from 'react';
import type { Command, State } from './engine';
import { reasonText } from './engine';
import type { PanelProps } from './panel';
import { allowed, Confirm } from './RemoteActions';
import { addressOf, exchange, hardwareKeys, registers, type Exchange, type Target } from './telnet';
import styles from './telnet.module.css';

type Props = PanelProps & { unit: Target; protocol: 'telnet'; writable: boolean };
type Entry = Exchange & { id: number; at: number; time: number };

// send() returns void. Only the matching event, not validation or dispatch, proves acceptance.
function receipt({ command, at }: Entry, state: State) {
  const event = state.events[at];
  const actual = event?.command;
  if (
    command &&
    event?.seq === at + 1 &&
    actual?.source === 'telnet' &&
    actual.type === command.type &&
    actual.key === command.key &&
    actual.value === command.value &&
    (!event.accepted || command.type !== 'set' || event.after === command.value) &&
    event.runId === state.runId &&
    event.scenarioId === state.scenarioId
  )
    return event;
}

function Session(props: Props) {
  const { state, view, send, unit, lang, writable, disabled } = props;
  const vi = lang === 'vi';
  const locked =
    (props.remainingEvents ?? Infinity) < 1 ||
    disabled ||
    !writable ||
    state.access[unit] !== 'control' ||
    !view.management[unit] ||
    !view.management.telnet;
  const [lines, setLines] = useState<Entry[]>([]);
  const [submitted, setSubmitted] = useState<Entry | null>(null);
  const [pending, setPending] = useState<Command | null>(null);
  const [draft, setDraft] = useState('');
  const [cursor, setCursor] = useState(0);
  const sequence = useRef(0);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // Freeze writes in the dispatch batch. A host can publish a read snapshot
  // separately; only its matching event may release that query response.
  if (submitted) {
    const event = receipt(submitted, state);
    const issue = submitted.command && submitted.command.type !== 'inspect' && !event?.accepted
      ? (event?.reason ?? 'silent') : submitted.issue;
    setSubmitted(null);
    setLines((old) => [
      ...old.slice(-31).map((prev) => prev.command?.type === 'inspect' && prev.at === submitted.at
        ? { ...prev, issue: 'silent' } : prev),
      { ...submitted, issue },
    ]);
  }
  const history = lines.filter((line) => (line.command || line.local) && line.request);
  const address = addressOf(unit, state);
  const example = `<${address}/${unit === 'buc' ? 'MUT' : 'TFQ'}?`;
  const prompt = '(Q=Quit) Telnet-->';
  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lines]);

  function run(line: string, confirmed = false) {
    if (locked || !line || (pending && !confirmed)) return;
    const time = performance.now();
    const busy = lines.some(
      (entry) =>
        time - entry.time < 100 &&
        entry.command?.type === 'set' &&
        hardwareKeys.has(entry.command.key ?? '') &&
        !entry.issue,
    );
    let result = exchange(line, unit, state, view, busy);
    const cmd = result.command;
    setDraft('');
    setCursor(0);
    input.current?.focus();
    if (cmd?.type === 'access') return send(cmd);
    if (cmd && cmd.type !== 'inspect' && !allowed(props, cmd)) {
      result = { request: result.request, issue: 'denied' };
    } else if (cmd?.type === 'reboot' && !confirmed) {
      return setPending(cmd);
    }
    const entry = { ...result, id: ++sequence.current, at: state.events.length, time };
    setSubmitted(entry);
    if (result.command) send(result.command);
  }

  function recall(delta: number) {
    const next = Math.max(0, Math.min(history.length, cursor + delta));
    setCursor(next);
    setDraft(next ? (history.at(-next)?.request ?? '') : '');
  }
  return (
    <section className={styles.terminal} aria-label="Telnet">
      <div className={styles.screen}>
        <div className={styles.banner}>COMTECH EF DATA TELNET INTERFACE</div>
        <div
          className={styles.log}
          role="log"
          ref={log}
          aria-label={vi ? 'Phản hồi' : 'Responses'}
          tabIndex={0}
        >
          {lines.map((entry) => {
            const reading = entry.command?.type === 'inspect';
            const event = reading ? receipt(entry, state) : undefined;
            const issue = entry.issue ?? (reading && !event?.accepted ? (event?.reason ?? 'silent') : undefined);
            const note =
              issue === 'silent'
                ? vi
                  ? 'Không có phản hồi'
                  : 'No response'
                : issue && reasonText(issue, lang);
            return (
              <div key={entry.id} className={styles.pair}>
                <div>
                  {prompt}
                  {entry.request ?? '…'}
                </div>
                {note ? (
                  <div className={styles.issue}>[TST] {note}</div>
                ) : (
                  <div className={styles.reply}>{entry.reply}</div>
                )}
              </div>
            );
          })}
        </div>
        <div className={styles.line}>
          <span>{prompt}</span>
          <input
            ref={input}
            aria-label={vi ? 'Lệnh' : 'Command'}
            value={draft}
            disabled={locked}
            readOnly={!!pending}
            placeholder={example}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onPaste={(e) => {
              if (/[\r\n]/.test(e.clipboardData.getData('text'))) e.preventDefault();
            }}
            onChange={(e) => {
              setDraft(e.target.value.slice(0, 65));
              setCursor(0);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || !['Enter', 'ArrowUp', 'ArrowDown', 'Escape'].includes(e.key))
                return;
              e.preventDefault();
              e.stopPropagation();
              if (e.key === 'Enter') run(draft);
              else if (e.key === 'Escape') {
                setDraft('');
                setCursor(0);
              } else recall(e.key === 'ArrowUp' ? 1 : -1);
            }}
          />
          <button type="button" disabled={locked || !!pending || !draft} onClick={() => run(draft)}>
            {vi ? 'Chạy' : 'Run'}
          </button>
        </div>
      </div>
      {pending && !locked && (
        <Confirm
          {...props}
          command={pending}
          cancel={() => setPending(null)}
          send={() => run(`<${address}/RBT=1`, true)}
        />
      )}
      <div className={styles.info}>
        <span>
          {vi ? 'Mô phỏng cục bộ. Không nhập mật khẩu.' : 'Local simulation. Do not enter passwords.'}
        </span>
        <details>
          <summary>{vi ? 'Cú pháp' : 'Syntax'}</summary>
          <code>
            {example} · {unit === 'buc' ? `<${address}/ATT=12.25` : `<${address}/TXO=0`} · ↑ ↓ · Esc
          </code>
          <div>
            {vi ? 'Đọc / ghi' : 'Read / write'}:{' '}
            <code>
              {Object.entries(registers[unit])
                .filter(([, r]) => r.parse)
                .map(([code, r]) => `${code}=${r.format}`)
                .join(' · ')}
            </code>
          </div>
          <div>
            {vi ? 'Truy vấn' : 'Query'}:{' '}
            <code>
              {Object.entries(registers[unit])
                .filter(([, r]) => !r.parse)
                .map(([code]) => `${code}?`)
                .join(' · ')}
            </code>
          </div>
          <code>LRS=3{unit === 'buc' && ' · RBT=1'}</code>
        </details>
      </div>
    </section>
  );
}

export function Terminal(props: Props) {
  return (
    <Session
      key={JSON.stringify([props.unit, props.state.runId, props.state.scenarioId, props.state.chain])}
      {...props}
    />
  );
}
