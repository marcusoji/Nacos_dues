import { apiClient, type ApiClient } from '../api/client';
import { createAuthService, type AuthEndpoints } from './authService';
import { createStudentService, type StudentEndpoints } from './studentService';
import { createPaymentService, type PaymentEndpoints } from './paymentService';
import { createAdminService, type AdminEndpoints } from './adminService';
import { createReportService, type ReportEndpoints } from './reportService';
import { createDuesService, type DuesEndpoints } from './duesService';
import { createAuditService, type AuditEndpoints } from './auditService';

export type ServiceEndpointConfiguration = {
  auth?: Partial<AuthEndpoints>; students?: Partial<StudentEndpoints>; payments?: Partial<PaymentEndpoints>;
  admin?: Partial<AdminEndpoints>; reports?: Partial<ReportEndpoints>; dues?: Partial<DuesEndpoints>; audit?: Partial<AuditEndpoints>;
};

/** Endpoint maps stay empty until actual backend paths and HTTP methods are agreed. */
export function createServices(configuration: ServiceEndpointConfiguration = {}, client: ApiClient = apiClient) {
  return {
    auth: createAuthService(client, configuration.auth),
    students: createStudentService(client, configuration.students),
    payments: createPaymentService(client, configuration.payments),
    admin: createAdminService(client, configuration.admin),
    reports: createReportService(client, configuration.reports),
    dues: createDuesService(client, configuration.dues),
    audit: createAuditService(client, configuration.audit),
  };
}

export const services = createServices();
