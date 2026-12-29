import type { Param, Value } from './engine';

// CDM §6.1.2: move by decimal place; limits and resolution belong to the engine.
export function digitSteps(p: Param) {
  const step = p.step ?? 1;
  const limit = Math.max(Math.abs(p.min ?? 0), Math.abs(p.max ?? 0));
  const result: number[] = [];
  for (let place = step; place > 0 && place <= limit; place *= 10) {
    result.push(Number(place.toPrecision(10)));
  }
  return result;
}

export function adjust(p: Param, value: Value, delta: number, cursor: number): Value {
  if (p.options?.length) {
    const opts = p.options;
    return opts[(opts.indexOf(value) + delta + opts.length) % opts.length];
  }
  if (typeof value === 'boolean') return !value;
  if (typeof value !== 'number') return value;
  const step = digitSteps(p)[cursor] ?? p.step ?? 1;
  const next = Number((value + delta * step).toFixed(8));
  return Math.min(p.max ?? Infinity, Math.max(p.min ?? -Infinity, next));
}

export type Menu = {
  label: string;
  vi: string;
  page: number;
  children?: Menu[];
  key?: string;
  action?: 'save' | 'restore' | 'switch' | 'reboot' | 'access';
  read?:
    | 'alarms'
    | 'history'
    | 'rx'
    | 'tx'
    | 'interface'
    | 'route'
    | 'test'
    | 'odu'
    | 'stats'
    | 'aupc'
    | 'inventory'
    | 'clock'
    | 'card'
    | 'link';
  shortcut?: number;
};
const branch = (label: string, vi: string, page: number, ...children: Menu[]): Menu => ({
  label,
  vi,
  page,
  children,
});
const setting = (label: string, vi: string, page: number, key: string): Menu => ({ label, vi, page, key });
const status = (label: string, vi: string, page: number, read: Menu['read']): Menu => ({
  label,
  vi,
  page,
  read,
});
const command = (label: string, vi: string, page: number, action: Menu['action']): Menu => ({
  label,
  vi,
  page,
  action,
});
const rates = [
  setting('Mod', 'Điều chế', 118, 'modulation'),
  setting('Code', 'Tỷ lệ mã FEC', 118, 'fec'),
  setting('Data', 'Tốc độ dữ liệu', 118, 'dataRate'),
  setting('Sym', 'Tốc độ ký hiệu', 251, 'symbolRate'),
];
const tx = branch(
  'Tx',
  'Phát',
  116,
  ...rates,
  setting('Frq', 'Tần số phát', 120, 'txFreq'),
  setting('On/Off', 'Sóng mang', 120, 'carrier'),
  setting('Pwr', 'Mức phát', 121, 'txPower'),
  setting('AUPC', 'Điều khiển công suất', 122, 'aupc'),
  setting('Clk', 'Đồng hồ phát', 124, 'cdmClock'),
  setting('α', 'Hệ số dốc lọc', 125, 'rollOff'),
);
const rx = branch('Rx', 'Thu', 126, ...rates, setting('Frq', 'Tần số thu', 129, 'rxFreq'));
export const cdmTree = branch(
  'SELECT',
  'Menu chính',
  109,
  branch(
    'Config',
    'Cấu hình',
    110,
    command('Rem', 'Điều khiển từ xa', 111, 'access'),
    branch(
      'All',
      'Tất cả tham số',
      115,
      ...(tx.children ?? []),
      setting('RxFrq', 'Tần số thu', 129, 'rxFreq'),
      setting('TI', 'Giao diện', 135, 'interface'),
    ),
    tx,
    rx,
    setting('TI', 'Giao diện', 135, 'interface'),
    branch(
      'ODU',
      'Thiết bị ngoài trời',
      407,
      branch(
        'BUC',
        'Bộ nâng tần',
        407,
        setting('Mute', 'Khóa phát', 408, 'mute'),
        setting('Gain', 'Độ lợi', 0, 'gain'),
        setting('Att', 'Suy hao', 0, 'attenuation'),
      ),
      branch(
        'LNB',
        'Bộ hạ tần',
        409,
        setting('Power', 'Cấp nguồn', 409, 'lnbPower'),
        setting('Volts', 'Điện áp', 409, 'lnbVoltage'),
      ),
    ),
  ),
  branch(
    'Monitor',
    'Giám sát',
    143,
    status('Alarms', 'Cảnh báo', 143, 'alarms'),
    status('Rx', 'Mức thu', 144, 'rx'),
    status('Event', 'Nhật ký lỗi', 145, 'history'),
    status('Stats', 'Thống kê', 146, 'stats'),
    status('AUPC', 'Điều khiển công suất', 148, 'aupc'),
    status('ODU', 'Thiết bị ngoài trời', 149, 'odu'),
  ),
  branch(
    'Test',
    'Kiểm tra',
    150,
    status('Mode', 'Chế độ kiểm tra', 150, 'test'),
    status('TST', 'Đo kiểm đường truyền', 0, 'link'),
  ),
  branch(
    'Info',
    'Thông tin',
    153,
    status('Tx', 'Phát', 153, 'tx'),
    status('Rx', 'Thu', 154, 'rx'),
    status('Intfc', 'Giao diện', 155, 'interface'),
    status('1:1', 'Dự phòng', 156, 'route'),
  ),
  branch(
    'Save/Load',
    'Lưu / nạp',
    156,
    command('Save', 'Lưu cấu hình', 157, 'save'),
    command('Load', 'Nạp cấu hình', 157, 'restore'),
  ),
  branch(
    'Util',
    'Tiện ích',
    158,
    command('Reset', 'Khởi động lại', 0, 'reboot'),
    command('1:1', 'Chuyển nhánh', 0, 'switch'),
  ),
);

// Window the lower line for the extended TST menu; never hide the cursor.
export function vfdRows(menu: Menu, index: number) {
  const rows = [[menu.label.toUpperCase() + ':']];
  for (const child of menu.children ?? []) {
    const row = rows[rows.length - 1];
    if (row.join(' ').length + 1 + child.label.length <= 24) row.push(child.label);
    else rows.push([child.label]);
  }
  const active = menu.children?.[index]?.label ?? '';
  return [rows[0], rows.slice(1).find((row) => row.includes(active)) ?? rows[1] ?? []];
}

// MP-4100 §3: the local terminal is separate from the indicator-only fascia.
const item = (shortcut: number, menu: Menu): Menu => ({ ...menu, shortcut });
export const mpDb = branch(
  'DB Tools',
  'Quản lý cấu hình',
  227,
  item(1, command('Load DB', 'Nạp cấu hình', 227, 'restore')),
  item(4, command('Update DB', 'Lưu cấu hình', 227, 'save')),
);
export const mpTree = branch(
  'Main Menu',
  'Menu chính',
  152,
  item(
    1,
    branch(
      'Inventory',
      'Danh mục phần cứng',
      164,
      item(1, status('System', 'Khung máy', 164, 'inventory')),
      item(2, status('I/O', 'Card I/O', 164, 'card')),
    ),
  ),
  item(
    2,
    branch(
      'Configuration',
      'Cấu hình',
      165,
      item(
        2,
        branch(
          'System',
          'Hệ thống',
          165,
          item(1, status('Card Type', 'Loại card', 165, 'inventory')),
          item(2, setting('Clock Source', 'Nguồn đồng hồ', 240, 'clock')),
          item(
            3,
            branch(
              'TS Assignment',
              'Gán khe thời gian',
              165,
              item(1, setting('Start TS', 'Khe thời gian đầu', 336, 'timeslot')),
              item(2, setting('Cross-connect', 'Đấu chéo', 55, 'crossConnect')),
            ),
          ),
          item(10, command('Reset Device', 'Khởi động lại', 165, 'reboot')),
        ),
      ),
      item(6, mpDb),
    ),
  ),
  item(
    3,
    branch(
      'Monitoring',
      'Giám sát',
      442,
      item(
        1,
        branch(
          'System',
          'Hệ thống',
          447,
          item(1, status('Active Alarms (ON)', 'Cảnh báo hiện hành', 447, 'alarms')),
          item(4, status('History Alarms', 'Nhật ký cảnh báo', 447, 'history')),
          item(5, status('Timing', 'Đồng hồ', 447, 'clock')),
        ),
      ),
      item(2, status('Physical Layer', 'Cổng E1', 442, 'clock')),
      item(3, status('Logical Layer', 'Lưu lượng', 442, 'stats')),
    ),
  ),
  item(
    4,
    branch(
      'Diagnostics',
      'Chẩn đoán',
      588,
      item(1, status('I/O', 'Trạng thái card', 588, 'card')),
      item(2, status('E1', 'Đồng bộ E1', 0, 'clock')),
    ),
  ),
  item(
    5,
    branch(
      'File Utilities',
      'Tệp cấu hình',
      351,
      item(1, command('Restore', 'Khôi phục', 0, 'restore')),
      item(2, command('Save', 'Lưu', 0, 'save')),
    ),
  ),
);
