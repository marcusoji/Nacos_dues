import type { ApiClient, ApiEndpoint } from '../api/client';
import { endpointOperation } from './endpoint';
export type ReportEndpoints={getOverview:ApiEndpoint;getReport:ApiEndpoint;generateReport:ApiEndpoint};
export function createReportService(client:ApiClient,endpoints:Partial<ReportEndpoints>={}){return {
  getOverview:endpointOperation(client,endpoints.getOverview,'admin overview'),
  getReport:endpointOperation(client,endpoints.getReport,'report retrieval'),
  generateReport:endpointOperation(client,endpoints.generateReport,'report generation'),
};}
