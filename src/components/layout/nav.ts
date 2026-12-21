import {
  ArrowLeftRight,
  BarChart3,
  Landmark,
  LayoutDashboard,
  PiggyBank,
  ReceiptText,
  Scale,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Shown in the mobile bottom bar; the rest live under "More". */
  primary?: boolean;
}

export const navItems: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, primary: true },
  { to: "/transactions", label: "Transactions", icon: ArrowLeftRight, primary: true },
  { to: "/accounts", label: "Accounts", icon: Landmark },
  { to: "/budgets", label: "Budgets", icon: PiggyBank },
  { to: "/receipts", label: "Receipts", icon: ReceiptText, primary: true },
  { to: "/reports", label: "Reports", icon: BarChart3, primary: true },
  { to: "/tax", label: "Tax", icon: Scale },
  { to: "/settings", label: "Settings", icon: Settings },
];
