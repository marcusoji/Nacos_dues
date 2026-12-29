import type { ApiClient, ApiEndpoint } from '../api/client';
import { endpointOperation } from './endpoint';
export type PaymentEndpoints={initiate:ApiEndpoint;getStatus:ApiEndpoint;listHistory:ApiEndpoint;verify:ApiEndpoint;listBankTickets:ApiEndpoint;submitBankTicket:ApiEndpoint;getReceipt:ApiEndpoint;verifyReceipt:ApiEndpoint};
export function createPaymentService(client:ApiClient,endpoints:Partial<PaymentEndpoints>={}){return {
  initiatePayment:endpointOperation(client,endpoints.initiate,'payment initiation'),
  getPaymentStatus:endpointOperation(client,endpoints.getStatus,'payment status retrieval'),
  listPaymentHistory:endpointOperation(client,endpoints.listHistory,'payment history'),
  verifyPayment:endpointOperation(client,endpoints.verify,'payment verification'),
  listBankTickets:endpointOperation(client,endpoints.listBankTickets,'bank ticket list'),
  submitBankTicket:endpointOperation(client,endpoints.submitBankTicket,'bank ticket submission'),
  getReceipt:endpointOperation(client,endpoints.getReceipt,'receipt retrieval'),
  verifyReceipt:endpointOperation(client,endpoints.verifyReceipt,'receipt verification'),
};}
