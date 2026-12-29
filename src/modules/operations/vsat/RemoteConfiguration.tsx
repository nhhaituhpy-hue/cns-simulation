import { useState } from 'react';
import { manualPowerLocked, type Command } from './engine';
import { object } from './objects';
import type { PanelProps } from './panel';
import { Edit } from './RemoteReadings';
import { Confirm, fieldsFor, Maintenance, type DeviceTarget } from './RemoteActions';
import s from './remote.module.css';

function ConfigForm(props: PanelProps & { unit: DeviceTarget }) {
  const { state, lang, unit } = props;
  const writable = state.access.nms === 'control';
  const [pending, setPending] = useState<Command | null>(null);
  const keys = fieldsFor(unit).map((p) => p.key);
  return (
    <>
      <fieldset className={s.form} disabled={!!pending}>
        <legend>{object(unit).name} · SNMP</legend>
        <Edit {...props} keys={keys} source="nms" writable={writable} send={setPending} />
        <Maintenance {...props} source="nms" writable={writable} />
      </fieldset>
      {pending && (
        <Confirm
          {...props}
          disabled={props.disabled || manualPowerLocked(state, pending.source, pending.key)}
          command={pending}
          cancel={() => setPending(null)}
        >
          <p>
            {lang === 'vi' ? 'Thiết bị đích' : 'Target device'}: {object(unit).name}
          </p>
        </Confirm>
      )}
    </>
  );
}

export function Configuration(props: PanelProps) {
  const { state, selected, view, lang, select } = props;
  const tdma = state.chain === 'tdma';
  const targets: DeviceTarget[] = tdma ? ['cel', 'buc'] : ['mp', 'cdm', 'buc'];
  const target = selected === 'lnb' ? (tdma ? 'cel' : 'cdm') : object(selected).unit;
  const unit = targets.find((id) => id === target) ?? targets[0];
  const online = view.management.snmp && view.management[unit];
  return (
    <>
      <div className={s.line}>
        {targets.map((id) => (
          <button type="button" key={id} aria-pressed={unit === id} onClick={() => select(id)}>
            {object(id).name}
          </button>
        ))}
      </div>
      {online ? (
        <ConfigForm {...props} key={`${unit}:${state.access.nms}`} unit={unit} />
      ) : (
        <p className={s.issue} role="status">
          {object(unit).name} · {lang === 'vi' ? 'Không liên lạc được thiết bị' : 'Device unreachable'}
        </p>
      )}
    </>
  );
}
