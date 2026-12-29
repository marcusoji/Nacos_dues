import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useData } from '../../lib/useData';
import styles from './StudentLayout.module.css';

export function StudentLayout({ children }: { children: ReactNode }) {
  const pathname = useLocation().pathname;
  const me = useData<{ user: { full_name: string; matric: string | null } }>('auth/me');
  const isDashboard = pathname === '/student/dashboard';
  const isBankPayments = pathname === '/student/bank-payments';
  const isEditProfile = pathname === '/student/edit-profile';
  const isReceipt = pathname === '/student/receipt';
  return <div className={styles.studentLayout}>
    <header>
      <nav className={isReceipt ? styles.receiptNav : undefined}>
        <Link to="/student/dashboard" className="nav-logos"><div className="logos"><div><img src="/assets/logos/NACOS-logo.svg" alt="NACOS Logo" /></div><div><img src="/assets/logos/DELSU-logo.svg" alt="DELSU Logo" /></div></div><p>NACOS DUES</p></Link>
        <div className="nav-center"><Link to="/student/dashboard" className={isDashboard ? 'active' : ''} aria-current={isDashboard ? 'page' : undefined}><div><img src="/assets/icons/dashboard-student-nav.svg" alt="" /></div><span>Dashboard</span></Link><Link to="/student/bank-payments" className={isBankPayments ? 'active' : ''} aria-current={isBankPayments ? 'page' : undefined}><div><img src="/assets/icons/bank-payments-student-nav.svg" alt="" /></div><span>Bank Payments</span></Link></div>
        <div className="nav-right">{me.data?.user ? <div className="header-user"><strong>{me.data.user.full_name}</strong><span>{me.data.user.matric ?? 'Matric not added'}</span></div> : null}<Link to="/student/edit-profile" className={`mobile-profile-edit ${isEditProfile ? 'active' : ''}`} aria-current={isEditProfile ? 'page' : undefined} title="Edit Profile" aria-label="Edit Profile"><div className="student-profile-edit-svg"><img src="/assets/icons/profile-edit.svg" alt="" /></div></Link><Link to="/student/log-out" className="student-logout" title="Log Out"><div className="student-logout-svg"><img src="/assets/icons/student-back.svg" alt="Log Out" /></div></Link></div>
      </nav>
    </header>
    {children}
  </div>;
}

