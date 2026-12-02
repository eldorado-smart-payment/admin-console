import type { ConfigSetting } from "@/lib/staffApi";

export const SOURCE_LABEL: Record<ConfigSetting["source"], string> = {
  database: "Set here",
  environment: "From .env",
  default: "Default",
};
