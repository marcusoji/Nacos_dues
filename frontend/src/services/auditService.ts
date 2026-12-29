import type { ApiClient, ApiEndpoint } from '../api/client';
import { endpointOperation } from './endpoint';
export type AuditEndpoints={listAuditLogs:ApiEndpoint;listSecurityEvents:ApiEndpoint;resolveSecurityEvent:ApiEndpoint};
export function createAuditService(client:ApiClient,endpoints:Partial<AuditEndpoints>={}){return {
  listAuditLogs:endpointOperation(client,endpoints.listAuditLogs,'audit log list'),
  listSecurityEvents:endpointOperation(client,endpoints.listSecurityEvents,'security event list'),
  resolveSecurityEvent:endpointOperation(client,endpoints.resolveSecurityEvent,'security event resolution'),
};}
