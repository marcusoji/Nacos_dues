/** Existing frontend-facing contracts. They are not backend database schemas. */
export type AdminOverview={metrics:Array<{label:string;value:string;icon:string;pending?:boolean}>};
export type AdminStudent = { name: string; level: string; status: string; department: string; matric: string };
export type AdminReport = { session: string; payments: Array<{label:string;value:string}>; departments:Array<[string,string,string,string,string]>; students:Array<[string,string,string,string]> };
export type AdminOperations = {
  sessions: Array<{label:string;current:boolean}>; dues: Array<{name:string;amount:string;active:boolean}>;
  audits: Array<{action:string;actor:string;entity:string;reason:string;ip:string;date:string}>;
  security: {event:string;severity:string;ip:string;date:string};
  administrators: Array<{email:string;lastActive:string;status:string;role:string}>;
  profileRequest: {name:string;matric:string;date:string;former:string;current:string};
};
export type AdminResource = {title:string;description:string;columns:string[];rows:string[][];metrics?:Array<{label:string;value:string}>;filterLabel?:string;actionLabel?:string};
