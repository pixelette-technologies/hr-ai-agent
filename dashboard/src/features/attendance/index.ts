export { readAttendanceRegister, readEmployeeAttendance } from "./query";
export type {
  AttendanceBreak,
  AttendanceRegister,
  AttendanceRegisterRow,
  AttendanceSummary,
  EmployeeAttendanceRow,
} from "./query";
export { AttendanceScreen, default, dynamic } from "./screen";
export { AttendanceRegisterView } from "./view";

export const attendanceNav = {
  href: "/attendance",
  label: "Attendance",
};
