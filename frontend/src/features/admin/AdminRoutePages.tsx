import { useLocation } from 'react-router-dom';
import { AdminLayout } from '../../layouts/AdminLayout/AdminLayout';
import { AdminPage } from './AdminPage';
import { AdminLogoutPage } from './AdminLogoutPage';
export function AdminRoutePages(){const isLogout=useLocation().pathname==='/admin/log-out';return <AdminLayout>{isLogout?<AdminLogoutPage/>:<AdminPage/>}</AdminLayout>}
