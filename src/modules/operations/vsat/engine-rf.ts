import type { State } from './engine-types';

// Synthetic symmetric TST circuit, NOT a vendor C/N prediction. The two
// directions have equal clear-sky budgets. See docs/simulators/vsat-engine.md.
export const rounded = (n: number) => Math.round(n * 100) / 100;
export class Antenna {
  readonly pointingLoss: number;
  readonly aligned: boolean;
  constructor(s: State) {
    const az = Number(s.values.azimuth) - 180,
      el = Number(s.values.elevation) - 45;
    this.pointingLoss = Math.min(40, 1.2 * (az * az + el * el) + (s.values.polarization === 'H' ? 0 : 18));
    this.aligned = s.connections.antenna && this.pointingLoss <= 6;
  }
}

export class WeatherCell {
  readonly rain: number;
  readonly fade: number;
  constructor(s: State, antenna: Antenna) {
    this.rain = Number(s.values.rain);
    this.fade = this.rain + antenna.pointingLoss + Number(s.values.interference);
  }
}

export function lossAtMargin(margin: number) {
  return margin < 0 ? 100 : rounded(Math.max(0, 2 - margin) * 4);
}

export class Carrier {
  readonly robust: boolean;
  readonly cn: number;
  readonly ebNo: number;
  readonly esNo: number;
  readonly margin: number;
  readonly rxLevel: number;
  readonly loss: number;
  readonly upMargin: number;
  readonly downMargin: number;
  constructor(
    s: State,
    antenna: Antenna,
    weather: WeatherCell,
    output: number,
    peerBoost: number,
    signal: boolean,
  ) {
    const v = s.values;
    const scpc = s.chain === 'scpc';
    this.robust = !scpc && !!v.acm && weather.fade - peerBoost >= 4;
    const symbol = scpc ? Number(v.symbolRate) : 2048,
      data = scpc ? Number(v.dataRate) : this.robust ? 1024 : 2048;
    const bandwidth = symbol * (1 + (scpc ? Number(v.rollOff) : 35) / 100);
    // Local TX power moves remote margin only. The paired TST peer tracks
    // fading on its own return path, not the local receive power meter.
    const base = 12 - weather.fade;
    const density = (signal ? base + peerBoost : -40) + 10 * Math.log10(2048);
    this.cn = rounded(density - 10 * Math.log10(bandwidth));
    this.esNo = rounded(density - 10 * Math.log10(symbol));
    this.ebNo = rounded(density - 10 * Math.log10(data));
    this.rxLevel = signal ? rounded(-55 - weather.rain - antenna.pointingLoss) : -120;
    this.downMargin = rounded(this.ebNo - 6);
    this.upMargin = rounded(base - 6 + output - 40 + (this.robust ? 10 * Math.log10(2) : 0));
    this.margin = Math.min(this.upMargin, this.downMargin);
    this.loss = lossAtMargin(this.margin);
  }
}

// CDM Appendix E.3, PDF 497. Preconfigured TST initial conditions are
// settled. A live enable or a recovered return path must acquire feedback.
export const correctionMs = 4000;
export const maxCorrections = 6;
export function uplinkCorrection(s: State, rain: number, nominal: number) {
  const available = 43 - nominal - Number(s.values.gain) + Number(s.values.attenuation);
  const target = rounded(Math.max(0, Math.min(3, rain, available, -nominal)));
  if (s.chain === 'tdma' || s.feedbackAt === null) return target;
  const count = Math.min(maxCorrections, Math.floor((s.now - s.feedbackAt) / correctionMs));
  let level = 0;
  for (let n = 0; n < count && level < target; n++) {
    const gap = rounded(target - level);
    level = Math.min(target, rounded(level + (gap < 0.5 ? 0.1 : Math.round(gap * 8) / 10)));
  }
  return level;
}
