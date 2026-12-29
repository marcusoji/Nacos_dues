import { useLocation } from 'react-router-dom';
import { StudentLayout } from '../../layouts/StudentLayout/StudentLayout';
import { StudentDashboardPage } from './dashboard/StudentDashboardPage';
import { StudentReceiptPage } from './receipt/StudentReceiptPage';
import { StudentBankPaymentsPage } from './bank-payments/StudentBankPaymentsPage';
import { EditProfilePage } from './edit-profile/EditProfilePage';
import { StudentLogoutPage } from './logout/StudentLogoutPage';
export function StudentRoutePages(){const path=useLocation().pathname; const page=path.endsWith('/bank-payments')?<StudentBankPaymentsPage/>:path.endsWith('/edit-profile')?<EditProfilePage/>:path.endsWith('/receipt')?<StudentReceiptPage/>:path.endsWith('/log-out')?<StudentLogoutPage/>:<StudentDashboardPage/>;return <StudentLayout>{page}</StudentLayout>}
