import type { ApiClient, ApiEndpoint } from '../api/client';
import { endpointOperation } from './endpoint';
export type DuesEndpoints={listSessions:ApiEndpoint;updateSession:ApiEndpoint;listDues:ApiEndpoint;createDue:ApiEndpoint;updateDue:ApiEndpoint};
export function createDuesService(client:ApiClient,endpoints:Partial<DuesEndpoints>={}){return {
  listSessions:endpointOperation(client,endpoints.listSessions,'academic session list'),
  updateSession:endpointOperation(client,endpoints.updateSession,'academic session update'),
  listDues:endpointOperation(client,endpoints.listDues,'dues list'),
  createDue:endpointOperation(client,endpoints.createDue,'due creation'),
  updateDue:endpointOperation(client,endpoints.updateDue,'due update'),
};}
