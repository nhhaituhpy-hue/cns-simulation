'use client';

import type { PanelProps } from './panel';
import { Cards, MpFace, CelFace, Utilities, Selector } from './RackFaces';
import { RackRear } from './RackRear';
import { RackConsole } from './RackConsole';
import s from './rack.module.css';

type RackProps = PanelProps & { mode: 'rack' | 'rear' | 'mp' | 'cdm' };
export function Rack(props: RackProps) {
  if (props.mode === 'rear')
    return (
      <section className={s.root}>
        <RackRear {...props} />
      </section>
    );
  const scpc = props.state.chain === 'scpc';
  const key = `${props.state.runId}:${props.state.bootUntil.cdm}:${props.view.power.cdm}`;
  if (scpc && props.mode === 'mp')
    return (
      <section className={s.root}>
        <div className={s.rails}>
          <MpFace {...props} />
        </div>
        <Cards {...props} />
        <RackConsole
          {...props}
          unit="mp"
          key={`${props.state.runId}:${props.state.bootUntil.mp}:${props.view.power.mp}`}
        />
      </section>
    );
  if (scpc && props.mode === 'cdm')
    return (
      <section className={s.root}>
        <RackConsole key={key} {...props} unit="cdm" />
        <Selector {...props} />
      </section>
    );
  return (
    <section className={s.root} aria-label="TST">
      <div className={s.rails}>
        {scpc ? (
          <>
            <MpFace {...props} />
            <RackConsole key={key} {...props} unit="cdm" compact />
          </>
        ) : (
          <CelFace {...props} />
        )}
        <Utilities {...props} />
      </div>
      {scpc && <Cards {...props} />}
      <Selector {...props} />
    </section>
  );
}
