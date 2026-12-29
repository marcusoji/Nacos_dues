import { Link, useNavigate } from 'react-router-dom';
import { apiClient } from '../../../api/client';
import styles from './StudentLogout.module.css';
export function StudentLogoutPage(){const navigate=useNavigate(); const out=()=>apiClient.request('auth/logout',{method:'POST'}).then(()=>navigate('/log-in')); return <main className={styles.page}><section className={styles.card}><h1>Log Out</h1><p>Do you want to log out?</p><div className={styles.actions}><button type="button" className={styles.secondary} onClick={()=>void out()}>Log Out</button><Link to="/student/dashboard" className={styles.secondary}>Back to dashboard</Link></div></section></main>}

