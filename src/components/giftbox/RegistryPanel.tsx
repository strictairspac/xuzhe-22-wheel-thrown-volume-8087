import { useState } from 'react'
import { boxWorkspace, useBoxWorkspace } from '../../boxStore'
import { Button, StatusPill } from '../../library'
import type { FiredCup, GiftOrder } from '../../domain/box/types'
import { numberLabel } from '../../core/workspace'

const emptyCup = (): FiredCup => ({ id: '', name: '', measured: 0, nominal: 0, note: '', broken: false })
const emptyOrder = (): GiftOrder => ({ id: '', name: '', minMl: 300, maxMl: 350, diffLimit: 10, boxesWanted: 1, note: '' })

export default function RegistryPanel() {
  const { cups, orders, boxes } = useBoxWorkspace()
  const [cupDraft, setCupDraft] = useState<FiredCup | null>(null)
  const [orderDraft, setOrderDraft] = useState<GiftOrder | null>(null)
  const [error, setError] = useState('')
  const cupInBox = (id: string) => boxes.some(box => box.slots.some(slot => slot.cupId === id))

  async function runSaveCup() {
    if (!cupDraft) return
    setError(await boxWorkspace.saveCup(cupDraft))
    setCupDraft(null)
  }
  async function runSaveOrder() {
    if (!orderDraft) return
    setError(await boxWorkspace.saveOrder(orderDraft))
    setOrderDraft(null)
  }

  return <div className="result-stack">
    <section className="panel">
      <div className="actions"><h2>烧后杯登记</h2><Button primary onClick={() => { setCupDraft(emptyCup()); setError('') }}>新增烧后杯</Button></div>
      <p className="muted">每只烧后杯登记实测容量与对应标定；报损杯不可入盒，已入盒的杯只能通过报损补杯更换。</p>
      {cupDraft && <div className="editor-inline">
        <div className="form-grid compact">
          <label className="field"><span>杯号</span><input value={cupDraft.name} onChange={e => setCupDraft({ ...cupDraft, name: e.target.value })} placeholder="如 V-07 杯 23" /></label>
          <label className="field"><span>实测容量<small>mL</small></span><input type="number" value={cupDraft.measured || ''} onChange={e => setCupDraft({ ...cupDraft, measured: Number(e.target.value) })} /></label>
          <label className="field"><span>标定容量<small>mL</small></span><input type="number" value={cupDraft.nominal || ''} onChange={e => setCupDraft({ ...cupDraft, nominal: Number(e.target.value) })} /></label>
          <label className="field"><span>备注</span><input value={cupDraft.note} onChange={e => setCupDraft({ ...cupDraft, note: e.target.value })} /></label>
        </div>
        <div className="actions action-row"><Button primary onClick={runSaveCup}>保存烧后杯</Button><Button onClick={() => setCupDraft(null)}>取消</Button></div>
      </div>}
      <div className="table-scroll">
        <table aria-label="烧后杯清单">
          <thead><tr><th>杯号</th><th>实测 mL</th><th>标定 mL</th><th>偏差 mL</th><th>状态</th><th>占用</th><th>备注</th><th>操作</th></tr></thead>
          <tbody>{cups.map(cup => <tr key={cup.id}>
            <th scope="row">{cup.name}</th>
            <td>{numberLabel(cup.measured)}</td>
            <td>{numberLabel(cup.nominal)}</td>
            <td className={cup.measured - cup.nominal > 0 ? 'pos' : 'neg'}>{cup.measured - cup.nominal > 0 ? '+' : ''}{numberLabel(cup.measured - cup.nominal)}</td>
            <td>{cup.broken ? <StatusPill tone="warn">已报损</StatusPill> : <StatusPill tone="good">完好</StatusPill>}</td>
            <td>{cupInBox(cup.id) ? <StatusPill>在盒/留档</StatusPill> : '—'}</td>
            <td>{cup.note || '—'}</td>
            <td className="cell-actions"><Button className="small-button" onClick={() => { setCupDraft({ ...cup }); setError('') }}>编辑</Button>
              <Button className="small-button" onClick={async () => setError(await boxWorkspace.removeCup(cup.id))} disabled={cupInBox(cup.id)}>删除</Button></td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>

    <section className="panel">
      <div className="actions"><h2>礼盒订单</h2><Button primary onClick={() => { setOrderDraft(emptyOrder()); setError('') }}>新增订单</Button></div>
      <p className="muted">一盒两杯：两杯实测均须落在容量区间内，且杯间差不超过限值。</p>
      {orderDraft && <div className="editor-inline">
        <div className="form-grid compact">
          <label className="field"><span>订单号</span><input value={orderDraft.name} onChange={e => setOrderDraft({ ...orderDraft, name: e.target.value })} placeholder="如 订单 D" /></label>
          <label className="field"><span>容量下限<small>mL</small></span><input type="number" value={orderDraft.minMl || ''} onChange={e => setOrderDraft({ ...orderDraft, minMl: Number(e.target.value) })} /></label>
          <label className="field"><span>容量上限<small>mL</small></span><input type="number" value={orderDraft.maxMl || ''} onChange={e => setOrderDraft({ ...orderDraft, maxMl: Number(e.target.value) })} /></label>
          <label className="field"><span>杯间差限值<small>mL</small></span><input type="number" value={orderDraft.diffLimit || ''} onChange={e => setOrderDraft({ ...orderDraft, diffLimit: Number(e.target.value) })} /></label>
          <label className="field"><span>需要盒数</span><input type="number" min={1} step={1} value={orderDraft.boxesWanted || ''} onChange={e => setOrderDraft({ ...orderDraft, boxesWanted: Number(e.target.value) })} /></label>
          <label className="field"><span>备注</span><input value={orderDraft.note} onChange={e => setOrderDraft({ ...orderDraft, note: e.target.value })} /></label>
        </div>
        <div className="actions action-row"><Button primary onClick={runSaveOrder}>保存订单</Button><Button onClick={() => setOrderDraft(null)}>取消</Button></div>
      </div>}
      <div className="table-scroll">
        <table aria-label="礼盒订单清单">
          <thead><tr><th>订单</th><th>容量区间 mL</th><th>杯间差限值 mL</th><th>需要盒数</th><th>备注</th><th>操作</th></tr></thead>
          <tbody>{orders.map(order => {
            const made = boxes.filter(box => box.orderId === order.id && box.slots.every(slot => !slot.damaged)).length
            const done = made >= order.boxesWanted
            return <tr key={order.id}>
              <th scope="row">{order.name}{done && <StatusPill tone="good">已配齐</StatusPill>}</th>
              <td>{order.minMl} – {order.maxMl}</td>
              <td>{order.diffLimit}</td>
              <td>{made} / {order.boxesWanted}</td>
              <td>{order.note || '—'}</td>
              <td className="cell-actions"><Button className="small-button" onClick={() => { setOrderDraft({ ...order }); setError('') }}>编辑</Button>
                <Button className="small-button" onClick={async () => setError(await boxWorkspace.removeOrder(order.id))} disabled={boxes.some(box => box.orderId === order.id)}>删除</Button></td>
            </tr>
          })}</tbody>
        </table>
      </div>
    </section>
    {error && <p className="feedback" role="alert">{error}</p>}
  </div>
}
