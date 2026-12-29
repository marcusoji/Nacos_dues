import { AuthLayout } from '../../../layouts/AuthLayout/AuthLayout';
import { StudentLoginPage } from './StudentLoginPage';

export function StudentLoginRoute() {
  return <AuthLayout><StudentLoginPage /></AuthLayout>;
}
