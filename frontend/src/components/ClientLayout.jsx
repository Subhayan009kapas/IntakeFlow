import { Outlet } from "react-router-dom";
import AppShell from "./AppShell";

const links = [
  { to: "/client", label: "My requests", end: true },
  { to: "/client/settings", label: "Settings" },
];

export default function ClientLayout() {
  return (
    <AppShell navLabel="Client" links={links} roleLabel="Client">
      <Outlet />
    </AppShell>
  );
}
