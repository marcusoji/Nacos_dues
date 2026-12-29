import type { ApiClient, ApiEndpoint } from '../api/client';
import { endpointOperation } from './endpoint';
export type AdminEndpoints={listStudents:ApiEndpoint;listTransactions:ApiEndpoint;listBankPayments:ApiEndpoint;reviewBankPayment:ApiEndpoint;listAdministrators:ApiEndpoint;createAdministrator:ApiEndpoint;updateAdministrator:ApiEndpoint;reconcile:ApiEndpoint;};
export function createAdminService(client:ApiClient,endpoints:Partial<AdminEndpoints>={}){return {
  listStudents:endpointOperation(client,endpoints.listStudents,'student administration list'),
  listTransactions:endpointOperation(client,endpoints.listTransactions,'transaction list'),
  listBankPayments:endpointOperation(client,endpoints.listBankPayments,'bank payment review list'),
  reviewBankPayment:endpointOperation(client,endpoints.reviewBankPayment,'bank payment review'),
  listAdministrators:endpointOperation(client,endpoints.listAdministrators,'administrator list'),
  createAdministrator:endpointOperation(client,endpoints.createAdministrator,'administrator creation'),
  updateAdministrator:endpointOperation(client,endpoints.updateAdministrator,'administrator update'),
  reconcile:endpointOperation(client,endpoints.reconcile,'payment reconciliation'),

};}
