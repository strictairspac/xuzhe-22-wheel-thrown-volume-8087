import type { BoxState, FiredCup, GiftOrder } from './types'

export const seedCups: FiredCup[] = [
  { id: 'cup-01', name: 'V-07 杯 01', measured: 326, nominal: 330, note: '出窑第一批，杯身无瑕疵。', broken: false },
  { id: 'cup-02', name: 'V-07 杯 02', measured: 331, nominal: 330, note: '', broken: false },
  { id: 'cup-03', name: 'V-07 杯 03', measured: 338, nominal: 335, note: '鼓腹略涨，容量偏高。', broken: false },
  { id: 'cup-04', name: 'V-07 杯 04', measured: 334, nominal: 335, note: '', broken: false },
  { id: 'cup-05', name: 'V-07 杯 05', measured: 322, nominal: 330, note: '', broken: false },
  { id: 'cup-06', name: 'V-07 杯 06', measured: 329, nominal: 330, note: '', broken: false },
  { id: 'cup-07', name: 'V-07 杯 07', measured: 345, nominal: 340, note: '回肩段偏厚。', broken: false },
  { id: 'cup-08', name: 'V-07 杯 08', measured: 342, nominal: 340, note: '', broken: false },
  { id: 'cup-09', name: 'V-07 杯 09', measured: 336, nominal: 340, note: '', broken: false },
  { id: 'cup-10', name: 'V-07 杯 10', measured: 349, nominal: 340, note: '容量贴上限，留边复核过。', broken: false },
  { id: 'cup-11', name: 'V-07 杯 11', measured: 318, nominal: 320, note: '', broken: false },
  { id: 'cup-12', name: 'V-07 杯 12', measured: 324, nominal: 320, note: '', broken: false },
  { id: 'cup-13', name: 'V-07 杯 13', measured: 305, nominal: 320, note: '实测偏低，仅可配宽公差订单。', broken: false },
  { id: 'cup-14', name: 'V-07 杯 14', measured: 330, nominal: 330, note: '', broken: false },
  { id: 'cup-15', name: 'V-07 杯 15', measured: 333, nominal: 335, note: '', broken: false },
  { id: 'cup-16', name: 'V-07 杯 16', measured: 341, nominal: 340, note: '', broken: false },
  { id: 'cup-17', name: 'V-07 杯 17', measured: 327, nominal: 330, note: '', broken: false },
  { id: 'cup-18', name: 'V-07 杯 18', measured: 339, nominal: 335, note: '', broken: false },
  { id: 'cup-19', name: 'V-07 杯 19', measured: 320, nominal: 320, note: '', broken: false },
  { id: 'cup-20', name: 'V-07 杯 20', measured: 352, nominal: 340, note: '超出多数订单上限，暂留。', broken: false },
  { id: 'cup-21', name: 'V-07 杯 21', measured: 337, nominal: 335, note: '', broken: false },
  { id: 'cup-22', name: 'V-07 杯 22', measured: 328, nominal: 330, note: '口沿微磕，待复检。', broken: false },
]

export const seedOrders: GiftOrder[] = [
  { id: 'order-a', name: '订单 A · 标准双杯礼', minMl: 325, maxMl: 340, diffLimit: 8, boxesWanted: 3, note: '门店主力款，杯间差控制在 8 mL 内。' },
  { id: 'order-b', name: '订单 B · 宽公差礼盒', minMl: 315, maxMl: 345, diffLimit: 15, boxesWanted: 2, note: '电商款，允许较大杯间差。' },
  { id: 'order-c', name: '订单 C · 大容量礼盒', minMl: 335, maxMl: 350, diffLimit: 10, boxesWanted: 2, note: '只收 335 mL 以上的杯。' },
]

export const seedBoxState: BoxState = {
  cups: seedCups.map(cup => ({ ...cup })),
  orders: seedOrders.map(order => ({ ...order })),
  boxes: [],
  ledger: [],
  failNextSave: false,
}
