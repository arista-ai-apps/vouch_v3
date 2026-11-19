import DashboardLayout from "@/components/DashboardLayout";

// One shell for every workspace page, so the sidebar and top bar persist across navigation.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <DashboardLayout>{children}</DashboardLayout>;
}
