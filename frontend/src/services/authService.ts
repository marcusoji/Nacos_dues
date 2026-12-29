import type { ApiClient, ApiEndpoint } from '../api/client';
import { endpointOperation } from './endpoint';
export type AuthEndpoints = { studentLogin:ApiEndpoint; adminLogin:ApiEndpoint; registerStudent:ApiEndpoint; requestPasswordRecovery:ApiEndpoint; logout:ApiEndpoint };
export function createAuthService(client:ApiClient,endpoints:Partial<AuthEndpoints>={}){return {
  studentLogin:endpointOperation(client,endpoints.studentLogin,'student login'),
  adminLogin:endpointOperation(client,endpoints.adminLogin,'administrator login'),
  registerStudent:endpointOperation(client,endpoints.registerStudent,'student registration'),
  requestPasswordRecovery:endpointOperation(client,endpoints.requestPasswordRecovery,'password recovery'),
  logout:endpointOperation(client,endpoints.logout,'logout'),
};}
