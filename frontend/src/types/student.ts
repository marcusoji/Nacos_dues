/** Existing frontend-facing data contracts. These are not backend database schemas. */
export type StudentProfile={fullName:string;matric:string;department:string;level:string;email:string;phone:string;password:string};
export type StudentTicket={name:string;matric:string;amount:string;status:'Approved'|'Pending';id:string;date:string;receipt:boolean};
export type DashboardData = {
  studentName: string; greetingName: string; matric: string;
  dues: Array<{ label: string; status: string; since?: string; action: string; href?: string }>;
  history: Array<{ label: string; verified: string; paid: string; action: string }>;
  receipt: import('./receipt').DashboardReceipt;
};
