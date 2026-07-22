import { useEffect, useState } from 'react';
import { opsApi } from '@/api';

export function AuditLogsPage() {
  const [data, setData] = useState<{
    items: Array<{
      id: string;
      adminUserId: string;
      module: string;
      action: string;
      reason: string | null;
      createdAt: string;
    }>;
    total: number;
  } | null>(null);

  useEffect(() => {
    void opsApi.auditLogs({ pageSize: 50 }).then(setData);
  }, []);

  return (
    <div className="page">
      <header className="page-header">
        <h1>审计日志</h1>
      </header>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>时间</th>
              <th>管理员</th>
              <th>模块</th>
              <th>动作</th>
              <th>备注</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((row) => (
              <tr key={row.id}>
                <td>{new Date(row.createdAt).toLocaleString()}</td>
                <td>{row.adminUserId}</td>
                <td>{row.module}</td>
                <td>{row.action}</td>
                <td>{row.reason ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">共 {data?.total ?? 0} 条</p>
    </div>
  );
}
