import { Tag } from "@/components/ui/kit";
import type { AdminUser } from "@/lib/staffApi";

export function adminName(u: Pick<AdminUser, "first_name" | "last_name" | "email">) {
  return `${u.first_name ?? ""} ${u.last_name ?? ""}`.trim() || u.email;
}

/** The single most relevant status for an admin user. */
export function AdminStatusTag({ user }: { user: AdminUser }) {
  if (user.is_superuser) return <Tag value="superadmin" />;
  if (!user.is_active || user.profile?.is_active === false) return <Tag value="inactive" />;
  if (user.profile?.is_suspended) return <Tag value="suspended" />;
  if (user.invitation_pending) return <Tag value="invited">Invite pending</Tag>;
  if (user.profile?.is_on_leave) return <Tag value="on_leave" />;
  if (!user.profile) return <Tag tone="red">No profile</Tag>;
  return <Tag value="active" />;
}
