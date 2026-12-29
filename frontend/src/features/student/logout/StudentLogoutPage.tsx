import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../../api/client';
import { LogoutAlert } from '../../../components/LogoutAlert/LogoutAlert';
export function StudentLogoutPage(){
  const navigate=useNavigate(); const [pending,setPending]=useState(false);
  const out=async()=>{setPending(true); try{await apiClient.request('auth/logout',{method:'POST'}); navigate('/log-in');} finally{setPending(false);}};
  return <LogoutAlert cancelTo="/student/dashboard" pending={pending} onLogout={()=>void out()}/>;
}

