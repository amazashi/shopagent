import { Outlet } from 'react-router-dom';

/** 公开页容器：仅渲染子路由 */
export function PublicLayout() {
  return <Outlet />;
}
