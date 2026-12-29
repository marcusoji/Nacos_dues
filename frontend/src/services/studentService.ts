import type { ApiClient, ApiEndpoint } from '../api/client';
import { endpointOperation } from './endpoint';
export type StudentEndpoints={getCurrentStudent:ApiEndpoint;getProfile:ApiEndpoint;updateProfile:ApiEndpoint;listDepartments:ApiEndpoint;listFaculties:ApiEndpoint};
export function createStudentService(client:ApiClient,endpoints:Partial<StudentEndpoints>={}){return {
  getCurrentStudent:endpointOperation(client,endpoints.getCurrentStudent,'current student retrieval'),
  getProfile:endpointOperation(client,endpoints.getProfile,'student profile retrieval'),
  updateProfile:endpointOperation(client,endpoints.updateProfile,'student profile update'),
  listDepartments:endpointOperation(client,endpoints.listDepartments,'department list'),
  listFaculties:endpointOperation(client,endpoints.listFaculties,'faculty list'),
};}
