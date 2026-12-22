export const NAV_ITEMS = [
  { label: "Dashboard", icon: "dashboard", href: "/dashboard" },
  { label: "Transactions", icon: "receipt_long", href: "/transactions" },
  { label: "Disputes", icon: "report", href: "/transactions/disputes" },
  { label: "Bill Hub", icon: "payments", href: "/bill-payments" },
  { label: "Finance Audit", icon: "query_stats", href: "/finance" },
  { label: "Hubs", icon: "hub", href: "/hubs" },
  { label: "Growth Hub", icon: "trending_up", href: "/growth" },
  { label: "Virtual Cards", icon: "credit_card", href: "/cards" },
  { label: "Payment Links & Invoices", icon: "link", href: "/business" },
  { label: "Banks", icon: "account_balance", href: "/banks" },
  { label: "Configuration", icon: "tune", href: "/config" },
  { label: "Providers", icon: "lan", href: "/providers" },
  { label: "Admin Console", icon: "admin_panel_settings", href: "/admin" },
  { label: "Users", icon: "group", href: "/users" },
  { label: "Account Migration", icon: "move_up", href: "/migrations" },
  { label: "Notifications", icon: "notifications", href: "/notifications" },
  { label: "Ads Banners", icon: "view_carousel", href: "/ads" },
  { label: "Compliance", icon: "gavel", href: "/kyc" },
  { label: "Account Tiers", icon: "workspace_premium", href: "/tiers" },
  { label: "Webhooks", icon: "webhook", href: "/webhooks" },
  { label: "Support", icon: "help_center", href: "/support" },
] as const;

export const BOTTOM_NAV_ITEMS = [
  { label: "Settings", icon: "settings", href: "#" },
  { label: "Logout", icon: "logout", href: "#" },
] as const;
