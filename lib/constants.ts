export const NAV_ITEMS = [
  { label: "Dashboard", icon: "dashboard", href: "/dashboard" },
  { label: "Transactions", icon: "receipt_long", href: "/transactions" },
  { label: "Disputes", icon: "report", href: "/transactions/disputes" },
  { label: "Bill Payments", icon: "payments", href: "/bill-payments" },
  { label: "Finance Audit", icon: "query_stats", href: "/finance" },
  { label: "Banks", icon: "account_balance", href: "/banks" },
  { label: "Configuration", icon: "tune", href: "/config" },
  { label: "Providers", icon: "hub", href: "/providers" },
  { label: "Admin Console", icon: "admin_panel_settings", href: "/admin" },
  { label: "Users", icon: "group", href: "/users" },
  { label: "Email Hub", icon: "mail", href: "/emails" },
  { label: "Notifications", icon: "notifications", href: "/notifications" },
  { label: "Compliance", icon: "gavel", href: "/kyc" },
  { label: "Webhooks", icon: "webhook", href: "/webhooks" },
  { label: "Support", icon: "help_center", href: "#" },
] as const;

export const BOTTOM_NAV_ITEMS = [
  { label: "Settings", icon: "settings", href: "#" },
  { label: "Logout", icon: "logout", href: "#" },
] as const;
