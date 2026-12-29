import { useId, useState } from 'react';
import { catalog, validValue, type Param, type Value } from './engine';
import type { PanelProps } from './panel';
import { allowed } from './RemoteActions';
import s from './lpod.module.css';

// MN-LPOD Rev. 10, Fig. 4-6. Order matters: one independent draft per blue section.
const sections = [
  { title: 'Serial', keys: ['remoteAddress', 'baudRate'], action: 'Change Serial Configuration' },
  {
    title: 'Amplifier',
    keys: ['amp', 'attenuation', 'attOffset', 'autoRecovery', 'mute', 'auxMute', 'offlineMute'],
    action: 'Change Configuration',
  },
  { title: 'Reference', keys: ['refAdjust', 'extRefMute'], action: 'Change Configuration' },
  { title: 'Low Forward Power Threshold (dBm)', keys: ['lowForward'], action: 'Change' },
  { title: 'FSK Address', keys: ['fskAddress'], action: 'Change' },
];
const labels: Record<string, string> = {
  attenuation: 'Attenuation (dB)',
  refAdjust: 'Ref Freq Adjust (0-255)',
  lowForward: 'Low Forward Power Threshold (dBm)',
};
const modes: Record<string, [string, string]> = {
  amp: ['Off', 'On'],
  autoRecovery: ['Manual', 'Automatic'],
};
function optionText(key: string, value: Value) {
  if (typeof value !== 'boolean') return String(value);
  return (modes[key] ?? ['Disabled', 'Enabled'])[Number(value)];
}
function display(key: string, value: Value) {
  if (typeof value !== 'number') return String(value);
  if (['attenuation', 'attOffset', 'lowForward'].includes(key)) return value.toFixed(2).padStart(5, '0');
  if (key === 'refAdjust') return String(value).padStart(3, '0');
  if (key === 'fskAddress') return String(value).padStart(2, '0');
  return String(value);
}
function parse(p: Param, text: string) {
  if (!text.trim()) return undefined;
  if (typeof p.default === 'boolean') return text === 'true' ? true : text === 'false' ? false : undefined;
  return typeof p.default === 'number' ? Number(text) : text;
}

type Props = PanelProps & { writable: boolean };
function Group({ section, ...props }: Props & { section: (typeof sections)[number] }) {
  const { state, lang, writable, send } = props;
  const { title, keys, action } = section;
  const [draft, setDraft] = useState<Record<string, string>>({});
  const id = useId();
  const fields = keys.map((key) => {
    const p = catalog.get(key)!;
    const current = state.values[key];
    const text = draft[key] ?? display(key, current);
    const value = parse(p, text);
    const locked = !writable || p.trainer || !allowed(props, { type: 'set', source: 'web', key });
    const invalid = !validValue(key, value);
    return { p, text, value, locked, invalid, changed: value !== current };
  });
  const changes = fields.filter((field) => field.changed);
  const full = changes.length > (props.remainingEvents ?? Infinity);
  const blocked = full || !changes.length || changes.some((field) => field.locked || field.invalid);
  function apply() {
    if (blocked) return;
    for (const { p, value } of changes) send({ type: 'set', source: 'web', key: p.key, value });
  }
  const single = keys.length === 1;
  return (
    <fieldset className={`${s.panel} ${s.group}`} data-single={single}>
      <legend className={s.hidden}>{title}</legend>
      {!single && <b>{title}</b>}
      <div className={s.fields}>
        {fields.map(({ p, text, locked, invalid, changed }) => {
          const choices = p.options ?? (typeof p.default === 'boolean' ? [false, true] : undefined);
          const control = {
            id: `${id}-${p.key}`,
            name: p.key,
            value: text,
            disabled: locked,
            'aria-invalid': invalid,
            'aria-describedby': invalid ? `${id}-${p.key}-error` : undefined,
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
              if (!locked) setDraft({ ...draft, [p.key]: e.target.value });
            },
          };
          return (
            <div key={p.key} className={s.field} data-dirty={changed}>
              <label htmlFor={control.id}>{labels[p.key] ?? p.label}</label>
              {choices ? (
                <select {...control}>
                  {choices.map((v) => (
                    <option key={String(v)} value={String(v)}>
                      {optionText(p.key, v)}
                    </option>
                  ))}
                </select>
              ) : (
                <input type="number" min={p.min} max={p.max} step={p.step} {...control} />
              )}
              {invalid && (
                <span role="alert" id={control['aria-describedby']}>
                  {p.min} – {p.max} · {lang === 'vi' ? 'Bước' : 'Step'} {p.step}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className={s.actions}>
        <button
          type="button"
          aria-label={title === 'Reference' || single ? `${action} · ${title}` : action}
          disabled={blocked}
          onClick={apply}
        >
          {action}
        </button>
        <button
          type="button"
          aria-label={title === 'Amplifier' ? 'Reset' : `Reset · ${title}`}
          disabled={!writable || !Object.keys(draft).length}
          onClick={() => setDraft({})}
        >
          Reset
        </button>
      </div>
      {full && (
        <span role="alert">
          {lang === 'vi' ? 'Không đủ chỗ trong nhật ký.' : 'Not enough journal space.'}
        </span>
      )}
    </fieldset>
  );
}

export function LpodAmplifier(props: Props) {
  return (
    <div className={s.amplifier}>
      {sections.map((section) => (
        <Group
          key={`${section.title}:${section.keys.map((key) => props.state.values[key]).join(':')}`}
          {...props}
          section={section}
        />
      ))}
      <p className={s.note}>
        TST ·{' '}
        {props.lang === 'vi'
          ? 'Amplifier, Attenuation và Mute tác động lên RF. Các mục khác chỉ lưu giá trị.'
          : 'Amplifier, Attenuation and Mute affect RF. Other settings are stored only.'}
      </p>
    </div>
  );
}
