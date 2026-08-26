import { PERMISSIONS } from "../constants/permissions";

export const PROTO_KEY = "nacos-proto-role";
export const PROTO_EVENT = "nacos-proto-change";

export type ProtoRole = "STUDENT" | "SUPER_ADMIN";

interface ProtoUser {
  id: string;
  email: string;
  mfaEnabled: boolean;
  student?: { id: string; fullName: string; matricNumber: string } | null;
}

export function getPrototypeRole(): ProtoRole | null {
  const v = localStorage.getItem(PROTO_KEY);
  return v === "STUDENT" || v === "SUPER_ADMIN" ? v : null;
}

export function setPrototypeRole(role: ProtoRole | null) {
  if (role) localStorage.setItem(PROTO_KEY, role);
  else localStorage.removeItem(PROTO_KEY);
  window.dispatchEvent(new Event(PROTO_EVENT));
}

const ALL_PERMISSIONS = Object.values(PERMISSIONS);

export interface PrototypeSession {
  user: ProtoUser;
  roles: string[];
  permissions: string[];
}

export function getPrototypeSession(role: ProtoRole): PrototypeSession {
  if (role === "STUDENT") {
    return {
      user: {
        id: "proto-student",
        email: "ada.okafor@students.delsu.edu.ng",
        mfaEnabled: false,
        student: { id: "proto-student", fullName: "Ada Okafor", matricNumber: "DCS/22/0417" },
      },
      roles: ["STUDENT"],
      permissions: ALL_PERMISSIONS,
    };
  }
  return {
    user: { id: "proto-admin", email: "admin@nacos.delsu.edu.ng", mfaEnabled: false, student: null },
    roles: ["SUPER_ADMIN"],
    permissions: ALL_PERMISSIONS,
  };
}
