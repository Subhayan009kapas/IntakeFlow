import { Outlet } from "react-router-dom";
import AppShell from "./AppShell";

const links = [
  { to: "/staff", label: "Dashboard", end: true },
  { to: "/staff/clients", label: "Clients" },
  { to: "/staff/templates", label: "Templates" },
  { to: "/staff/requests", label: "Requests" },
  { to: "/staff/activity", label: "Activity" },
  { to: "/staff/team", label: "Team" },
  { to: "/staff/settings", label: "Settings" },
];

export default function StaffLayout() {
  return (
    <AppShell navLabel="Staff" links={links}>
      <Outlet />
    </AppShell>
  );
}
