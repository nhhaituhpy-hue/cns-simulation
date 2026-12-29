import type { State } from './engine-types';
import { rounded, type Carrier } from './engine-rf';

// A repeating, slowed five-slot frame. Grant is per frame; burst is the
// instantaneous gate, not a service-level indicator. Queue = excess 1 kbit
// training packets waiting after one second of the current traffic regime.
export class TrafficGrant {
  readonly capacity: number;
  readonly slot: number;
  readonly allocated: number;
  readonly burst: boolean;
  readonly throughput: number;
  readonly queue: number;
  readonly latency: number;
  readonly loss: number;
  constructor(s: State, link: Carrier, service: boolean, ingress: boolean) {
    const tdma = s.chain === 'tdma';
    const v = s.values;
    const demand = Number(tdma ? v.load : v.dataRate);
    const channel = link.robust ? 1024 : 2048;
    this.capacity = tdma ? Math.min(channel, Number(v.mir)) : Number(v.dataRate);
    const grant = service ? Math.min(this.capacity, demand) : 0;
    this.slot = tdma ? Math.floor(s.now / 200) % 5 : 0;
    this.allocated = tdma ? Math.ceil((4 * grant) / channel) : 0;
    this.burst = this.slot < this.allocated;
    this.throughput = rounded(grant * (1 - link.loss / 100));
    this.loss = !service ? 100 : demand ? rounded(100 * (1 - this.throughput / demand)) : 0;
    this.queue = tdma && ingress ? Math.min(1000, demand - grant) : 0;
    const priority = grant ? Math.min(1, Number(v.cir) / grant) : 0;
    const wait = tdma ? 20 + ((1000 * this.queue) / Math.max(1, grant)) * (1 - priority / 2) : 0;
    this.latency = service ? rounded(264 + wait) : 0;
  }
}
