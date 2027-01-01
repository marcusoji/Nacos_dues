import { Suspense } from 'react';
import { Guard } from './lib/Guard';
import { lazyWithRetry } from './lib/lazyWithRetry';
import './lib/print.css';
import './styles/controls.css';
import { Link, Route, Routes } from 'react-router-dom';
import { PublicLayout } from './layouts/PublicLayout/PublicLayout';
import { AuthLayout } from './layouts/AuthLayout/AuthLayout';
import { LandingPage } from './features/public/landing/LandingPage';
import { ReceiptVerificationPage } from './features/public/receipt-verification/ReceiptVerificationPage';
const StudentLoginRoute=lazyWithRetry(()=>import('./features/auth/student-login/StudentLoginRoute').then(m=>({default:m.StudentLoginRoute})));
const AuthPagesRoute=lazyWithRetry(()=>import('./features/auth/AuthPagesRoute').then(m=>({default:m.AuthPagesRoute})));
const StudentRoutePages=lazyWithRetry(()=>import('./features/student/StudentRoutePages').then(m=>({default:m.StudentRoutePages})));
const AdminRoutePages=lazyWithRetry(()=>import('./features/admin/AdminRoutePages').then(m=>({default:m.AdminRoutePages})));
function Waiting({children}:{children:React.ReactNode}){return <Suspense fallback={<div aria-busy="true"/>}>{children}</Suspense>}
function NotFound(){return <PublicLayout><main style={{minHeight:'60vh',padding:'4rem 1rem',textAlign:'center'}}><h1>Page not found</h1><p>The page you requested does not exist.</p><Link to="/">Return home</Link></main></PublicLayout>}
export default function App(){return <Guard><Routes>
<Route path="/" element={<AuthLayout><LandingPage/></AuthLayout>}/>
<Route path="/log-in" element={<Waiting><StudentLoginRoute/></Waiting>}/>
<Route path="/admin-login" element={<Waiting><AuthPagesRoute/></Waiting>}/><Route path="/create-account" element={<Waiting><AuthPagesRoute/></Waiting>}/><Route path="/forgot-password" element={<Waiting><AuthPagesRoute/></Waiting>}/>
<Route path="/reset-password" element={<Waiting><AuthPagesRoute/></Waiting>}/>
<Route path="/receipt-verification" element={<ReceiptVerificationPage/>}/><Route path="/v/:code" element={<ReceiptVerificationPage/>}/>
<Route path="/student/dashboard" element={<Waiting><StudentRoutePages/></Waiting>}/><Route path="/student/bank-payments" element={<Waiting><StudentRoutePages/></Waiting>}/><Route path="/student/edit-profile" element={<Waiting><StudentRoutePages/></Waiting>}/><Route path="/student/receipt" element={<Waiting><StudentRoutePages/></Waiting>}/><Route path="/student/log-out" element={<Waiting><StudentRoutePages/></Waiting>}/>
<Route path="/admin/dashboard" element={<Waiting><AdminRoutePages/></Waiting>}/><Route path="/admin/students" element={<Waiting><AdminRoutePages/></Waiting>}/><Route path="/admin/dues-and-sessions" element={<Waiting><AdminRoutePages/></Waiting>}/><Route path="/admin/transactions" element={<Waiting><AdminRoutePages/></Waiting>}/><Route path="/admin/bank-payments" element={<Waiting><AdminRoutePages/></Waiting>}/><Route path="/admin/reconciliation" element={<Waiting><AdminRoutePages/></Waiting>}/><Route path="/admin/report" element={<Waiting><AdminRoutePages/></Waiting>}/><Route path="/admin/audit-logs" element={<Waiting><AdminRoutePages/></Waiting>}/><Route path="/admin/security" element={<Waiting><AdminRoutePages/></Waiting>}/><Route path="/admin/administrators" element={<Waiting><AdminRoutePages/></Waiting>}/><Route path="/admin/settings" element={<Waiting><AdminRoutePages/></Waiting>}/><Route path="/admin/verify-receipt" element={<Waiting><AdminRoutePages/></Waiting>}/><Route path="/admin/log-out" element={<Waiting><AdminRoutePages/></Waiting>}/>
<Route path="*" element={<NotFound/>}/></Routes></Guard>}
