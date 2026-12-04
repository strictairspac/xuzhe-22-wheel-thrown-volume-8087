import { useState } from 'react'
import { boxWorkspace, useBoxWorkspace } from '../../boxStore'
import { Button, StatusPill } from '../../library'

export default function FailureProbe() {
  const { failNextSave, ledger } = useBoxWorkspace()
  const [busy, setBusy] = useState(false)
  return <section className="panel failure-probe">
    <div className="actions">
      <h2>并发与故障演练</h2>
      {failNextSave ? <StatusPill tone="warn">已布防：下一次保存将失败</StatusPill> : <StatusPill tone="good">保存通道正常</StatusPill>}
    </div>
    <div className="probe-grid">
      <div>
        <p>开启后，下一次装盒/补杯在写入前失败（业务数据与台账均不落库、不占杯）；用原请求号点重试即可成功，同一请求号在台账里只会出现一次。</p>
        <div className="actions">
          <Button primary disabled={busy} onClick={async () => { setBusy(true); await boxWorkspace.setFailureArmed(!failNextSave); setBusy(false) }}>
            {failNextSave ? '解除故障布防' : '让下一次保存失败'}
          </Button>
        </div>
      </div>
      <div>
        <p>两个标签页同时提交时，所有写操作通过同一把 Web Lock 串行化，且锁内重读最新存储：后到的提交会看到已被占用的杯并拦下，同一只杯不会被占用两次。</p>
        <p className="muted">验证方法：再开一个标签页打开本页面，两边同时点「按方案装盒」；本标签页台账当前 {ledger.length} 条，两边实时同步。</p>
      </div>
    </div>
  </section>
}
