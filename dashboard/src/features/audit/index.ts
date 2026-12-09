export { exportAttendanceRegister } from "./export";
export { default as AttendanceExportPage } from "./export-page";
export { readAuditLog, type AuditEntry } from "./query";
export { default as AuditListPage, AuditList } from "./page";

export const auditNav = {
  href: "/audit",
  label: "Audit log",
};

export const attendanceExportNav = {
  href: "/audit/export",
  label: "Attendance export",
};
