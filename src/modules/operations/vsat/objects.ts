import type { Chain, Snapshot } from "./engine";
import type { Panel } from "./panel";
import { route } from "./flow";
const viNames: Record<string, string> = {
  switch: "Bộ chuyển mạch",
  feed: "Bộ tiếp sóng",
  antenna: "Anten",
  weather: "Mưa",
  hub: "Trạm trung tâm",
  remote: "Trạm xa TST",
  satellite: "GEO",
  carrier: "Sóng mang RF",
};
export class StationObject {
  constructor(
    readonly id: string,
    readonly name: string,
    readonly ports: string,
    readonly vi: string,
    readonly en: string,
    readonly ref: string,
    readonly panel: Panel,
    readonly unit = id,
  ) {}
  label(lang: "vi" | "en") {
    return lang === "vi" ? (viNames[this.id] ?? this.name) : this.name;
  }
  status(s: Snapshot) {
    return s.alarms.filter((a) => a.unit === this.unit || a.unit === this.id);
  }
}
const n = (...args: ConstructorParameters<typeof StationObject>) =>
  new StationObject(...args);
const tst = "TST · training-model";
export const catalog = [
  n(
    "service",
    "TST · E1",
    "PCM ↔ E1",
    "Cấp luồng thoại và dữ liệu cho bộ ghép kênh.",
    "Supplies voice and data to the multiplexer.",
    tst,
    "rear",
  ),
  n(
    "e1",
    "E1",
    "E1 ↔ I/O",
    "Kiểm tra cáp và đồng bộ đầu vào E1.",
    "Check the E1 cable and input synchronization.",
    "MP4100 · PDF 42",
    "rear",
    "mp",
  ),
  n(
    "card",
    "I/O",
    "E1 ↔ TS",
    "Card I/O nối cổng dịch vụ với các khe thời gian.",
    "The I/O card maps service ports to time slots.",
    "MP4100 · PDF 41–42",
    "mp",
    "mp",
  ),
  n(
    "mp",
    "MP4100",
    "TS ↔ DATA",
    "Ghép các khe thời gian. Kiểm tra nguồn đồng hồ và kết nối chéo.",
    "Multiplexes time slots. Check clock source and cross-connect.",
    "MP4100 · PDF 125–131",
    "mp",
  ),
  n(
    "cdm",
    "CDM-570AL",
    "DATA ↔ IF",
    "Điều chế và giải điều chế SCPC. Đối chiếu sóng mang, FEC và Eb/No.",
    "Modulates and demodulates SCPC. Check carrier, FEC and Eb/No.",
    "CDM-570A/L · PDF 35, 103",
    "cdm",
  ),
  n(
    "lan",
    "LAN",
    "IP ↔ Ethernet",
    "Tạo lưu lượng IP theo tải yêu cầu.",
    "Originates the offered IP traffic.",
    tst,
    "rear",
  ),
  n(
    "switch",
    "Switch",
    "Ethernet ↔ VLAN",
    "Phân luồng dịch vụ và quản lý.",
    "Separates management and service traffic.",
    tst,
    "rear",
  ),
  n(
    "cel",
    "CEL-230",
    "VLAN ↔ TDM / TDMA",
    "Thu TDM từ hub để đồng bộ. Phát từng cụm theo khe được cấp; QoS điều tiết hàng đợi.",
    "Locks to hub TDM. Transmits bursts in allocated slots; QoS shapes the queue.",
    "CEL-230 · PDF 7–10 · UHP 10–11",
    "cel",
  ),
  n(
    "ifTx",
    "IF TX",
    "TX OUT → IFL",
    "Đưa tín hiệu trung tần tới bộ đổi tần phát.",
    "Carries transmit IF to the upconverter.",
    tst,
    "rear",
  ),
  n(
    "ifRx",
    "IF RX",
    "IFL → RX IN",
    "Đưa tín hiệu thu về bộ giải điều chế.",
    "Returns receive IF to the demodulator.",
    tst,
    "rear",
  ),
  n(
    "buc",
    "BUC · LPOD",
    "IF → RF",
    "Đổi tần lên và khuếch đại. Kiểm tra Mute, nhiệt độ và dòng điện.",
    "Upconverts and amplifies. Check mute, temperature and current.",
    "LPOD · PDF 19–21",
    "buc",
  ),
  n(
    "lnb",
    "LNB",
    "RF → IF",
    "Khuếch đại tạp âm thấp và đổi tần xuống. Kiểm tra nguồn và độ trôi dao động nội.",
    "Low-noise amplification and downconversion. Check supply and oscillator drift.",
    tst,
    "link",
  ),
  n(
    "feed",
    "Feed",
    "BUC → RF → LNB",
    "Ghép đường phát và thu với mặt phản xạ.",
    "Couples transmit and receive paths to the reflector.",
    "CEL TDM/TDMA · PDF 28",
    "link",
    "antenna",
  ),
  n(
    "antenna",
    "Antenna",
    "Feed ↔ GEO",
    "Chỉnh phương vị, góc ngẩng và phân cực theo chất lượng thu.",
    "Peak receive quality with azimuth, elevation and polarization.",
    "CEL TDM/TDMA · PDF 28",
    "link",
  ),
  n(
    "carrier",
    "RF",
    "Up ↑ / Down ↓",
    "Sóng mang qua khí quyển. Theo dõi dự trữ tuyến và nhiễu.",
    "Atmospheric path. Check interference and link margin.",
    tst,
    "link",
  ),
  n(
    "satellite",
    "GEO",
    "UL ↔ Transponder ↔ DL",
    "Bộ phát đáp chuyển tiếp giữa TST và trạm đối diện.",
    "The transponder relays traffic between TST and the far end.",
    tst,
    "link",
  ),
  n(
    "hub",
    "Hub",
    "GEO ↔ WAN",
    "Đầu xa SCPC hoặc trạm trung tâm cấp đồng bộ và khe TDMA.",
    "SCPC peer or central hub providing timing and TDMA slots.",
    "UHP · PDF 10–11, 19",
    "nms",
  ),
  n(
    "remote",
    "Remote · TST",
    "LAN ↔ GEO",
    "Trạm đối diện nhận lưu lượng khi chọn mạng lưới Mesh.",
    "Far-end terminal carrying traffic in a mesh network.",
    tst,
    "nms",
  ),
  n(
    "weather",
    "Rain",
    "RF ↔ RF",
    "Mưa làm giảm dự trữ tuyến. So sánh C/N trước và sau bù công suất.",
    "Rain erodes margin. Compare C/N before and after power compensation.",
    tst,
    "link",
  ),
  n(
    "power",
    "UPS",
    "AC / DC",
    "Kiểm tra nguồn lưới và dự phòng.",
    "Check mains and standby supplies.",
    tst,
    "rear",
  ),
  n(
    "nms",
    "RADview",
    "SNMP ↔ EMS",
    "Đối chiếu cảnh báo quản lý với trạng thái vật lý.",
    "Compare management alarms to physical link state.",
    "RADview · PDF 19, 529",
    "nms",
  ),
];
export function objects(chain: Chain) {
  const ids = new Set([
    ...route(chain, "tx"),
    ...route(chain, "rx"),
    "remote",
    "weather",
    "switch",
    "power",
    "nms",
  ]);
  return catalog.filter((x) => ids.has(x.id));
}
export function object(id: string) {
  return catalog.find((x) => x.id === id) ?? catalog[0];
}
