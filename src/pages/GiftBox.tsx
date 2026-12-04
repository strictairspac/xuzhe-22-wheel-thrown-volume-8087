import { useState } from 'react'
import Tabs from '@mui/material/Tabs'
import Tab from '@mui/material/Tab'
import SectionHead from '../components/SectionHead'
import { useBoxWorkspace } from '../boxStore'
import PackingPanel from '../components/giftbox/PackingPanel'
import BoxesPanel from '../components/giftbox/BoxesPanel'
import RegistryPanel from '../components/giftbox/RegistryPanel'
import FailureProbe from '../components/giftbox/FailureProbe'

const tabs = [
  { value: 'pack', label: '配盒台' },
  { value: 'boxes', label: '礼盒与补杯' },
  { value: 'registry', label: '烧后杯与订单' },
] as const

type TabValue = typeof tabs[number]['value']

export default function GiftBox() {
  const { cups, orders, boxes, ledger } = useBoxWorkspace()
  const [tab, setTab] = useState<TabValue>('pack')
  const intact = cups.filter(cup => !cup.broken).length
  const waiting = boxes.reduce((sum, box) => sum + box.slots.filter(slot => slot.damaged).length, 0)

  return <main>
    <SectionHead title="双杯礼盒" hint="两杯实测都在订单容量范围内、杯间差不超限才配成一盒；未装盒的杯可重排，配齐的订单数最大化。" />
    <section className="panel" style={{ marginBottom: 20 }}>
      <div className="gift-summary">
        <span><strong>{cups.length}</strong> 只烧后杯（完好 {intact} · 报损 {cups.length - intact}）</span>
        <span><strong>{orders.length}</strong> 个订单</span>
        <span><strong>{boxes.length}</strong> 盒已装</span>
        <span><strong>{waiting}</strong> 个槽位待补杯</span>
        <span><strong>{ledger.length}</strong> 条幂等台账</span>
      </div>
    </section>
    <Tabs value={tab} onChange={(_, value: TabValue) => setTab(value)} aria-label="双杯礼盒功能页"
      sx={{ mb: 2, '& .MuiTab-root': { textTransform: 'none', fontWeight: 600 } }}>
      {tabs.map(item => <Tab key={item.value} value={item.value} label={item.label} />)}
    </Tabs>
    {tab === 'pack' && <PackingPanel />}
    {tab === 'boxes' && <BoxesPanel />}
    {tab === 'registry' && <RegistryPanel />}
    <FailureProbe />
  </main>
}
