import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { PermissionGrid } from "@/components/admin/PermissionGrid";
import type { Permission } from "@/lib/staffApi";

let nextId = 1;
const perm = (app_label: string, model: string, codename: string, name: string): Permission => ({
  id: nextId++,
  permission: `${app_label}.${codename}`,
  name,
  codename,
  app_label,
  model,
});
const crud = (app: string, model: string, verbose: string) =>
  (["view", "add", "change", "delete"] as const).map((a) => perm(app, model, `${a}_${model}`, `Can ${a} ${verbose}`));

const CATALOGUE: Permission[] = [
  ...crud("transaction", "bank", "bank"),
  ...crud("finance_audit", "walletadjustment", "wallet adjustment"),
  perm("finance_audit", "movemententry", "view_financial_audit", "Can view financial audit reports"),
  perm("finance_audit", "movemententry", "adjust_provider_wallet", "Can credit or debit customer wallets at 9PSB"),
  ...crud("sessions", "session", "session"),
];

function Harness({ initial = [] as string[], inherited = {} as Record<string, string[]> }) {
  const [selected, setSelected] = useState<string[]>(initial);
  return (
    <>
      <PermissionGrid permissions={CATALOGUE} selected={selected} onChange={setSelected} inherited={inherited} />
      <output data-testid="selected">{[...selected].sort().join(",")}</output>
    </>
  );
}

const selected = () => screen.getByTestId("selected").textContent;
const openApp = (label: string) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${label}`) }));

describe("PermissionGrid", () => {
  afterEach(cleanup);

  it("groups by app with friendly names, business apps first, framework internals hidden", () => {
    render(<Harness />);
    const headers = screen.getAllByRole("button", { expanded: false }).map((b) => b.textContent);
    expect(headers[0]).toMatch(/Finance audit/);
    expect(headers[1]).toMatch(/Transactions/);
    expect(screen.queryByText(/^Sessions/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Show framework internals/ }));
    expect(screen.getByRole("button", { name: /^Sessions/ })).toBeInTheDocument();
  });

  it("sets a resource's access level like a GitHub token permission", () => {
    render(<Harness />);
    openApp("Transactions");
    const access = screen.getByLabelText("Access to Bank");
    fireEvent.change(access, { target: { value: "read" } });
    expect(selected()).toBe("transaction.view_bank");
    fireEvent.change(access, { target: { value: "write" } });
    expect(selected()).toBe("transaction.add_bank,transaction.change_bank,transaction.view_bank");
    fireEvent.change(access, { target: { value: "full" } });
    expect(selected()).toContain("transaction.delete_bank");
    fireEvent.change(access, { target: { value: "none" } });
    expect(selected()).toBe("");
  });

  it("lets Custom pick individual actions", () => {
    render(<Harness />);
    openApp("Transactions");
    fireEvent.change(screen.getByLabelText("Access to Bank"), { target: { value: "custom" } });
    fireEvent.click(screen.getByLabelText("Delete"));
    expect(selected()).toBe("transaction.delete_bank");
    expect(screen.getByLabelText("Access to Bank")).toHaveValue("custom");
  });

  it("lists special permissions as their own rows", () => {
    render(<Harness />);
    openApp("Finance audit");
    const row = screen.getByLabelText("Can credit or debit customer wallets at 9PSB");
    fireEvent.change(row, { target: { value: "on" } });
    expect(selected()).toBe("finance_audit.adjust_provider_wallet");
    expect(screen.getByText(/1 selected/)).toBeInTheDocument();
  });

  it("filters across apps and shows permissions granted by roles", () => {
    render(<Harness inherited={{ "finance_audit.view_financial_audit": ["Finance – read"] }} />);
    expect(screen.getByText("+1 via roles")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/Filter permissions/), { target: { value: "financial audit" } });
    const section = screen.getByRole("button", { name: /^Finance audit/ }).closest("section")!;
    expect(within(section).getByText("Already granted by role: Finance – read")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Transactions/ })).not.toBeInTheDocument();
  });
});
