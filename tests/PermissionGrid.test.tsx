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

  it("ticks single actions, a whole row, a whole column and a whole app", () => {
    render(<Harness />);
    openApp("Transactions");
    fireEvent.click(screen.getByLabelText("View Bank"));
    expect(selected()).toBe("transaction.view_bank");

    fireEvent.click(screen.getByLabelText("All actions on Bank"));
    expect(selected()).toBe("transaction.add_bank,transaction.change_bank,transaction.delete_bank,transaction.view_bank");
    fireEvent.click(screen.getByLabelText("All actions on Bank"));
    expect(selected()).toBe("");

    fireEvent.click(screen.getByLabelText("Delete on every Transactions resource"));
    expect(selected()).toBe("transaction.delete_bank");

    fireEvent.click(screen.getByLabelText("Select all in Finance audit"));
    expect(selected()).toContain("finance_audit.adjust_provider_wallet");
    expect(selected()).toContain("finance_audit.delete_walletadjustment");
  });

  it("shows partly selected rows and apps as indeterminate", () => {
    render(<Harness initial={["transaction.view_bank"]} />);
    openApp("Transactions");
    expect((screen.getByLabelText("All actions on Bank") as HTMLInputElement).indeterminate).toBe(true);
    expect((screen.getByLabelText("Select all in Transactions") as HTMLInputElement).indeterminate).toBe(true);
    expect(screen.getByText("1/4")).toBeInTheDocument();
  });

  it("lists special permissions as checkboxes, and has a read-only quick pick", () => {
    render(<Harness />);
    openApp("Finance audit");
    fireEvent.click(screen.getByLabelText("Can credit or debit customer wallets at 9PSB"));
    expect(selected()).toBe("finance_audit.adjust_provider_wallet");
    fireEvent.click(screen.getByLabelText("View everything"));
    expect(selected()).toBe("finance_audit.adjust_provider_wallet,finance_audit.view_walletadjustment,transaction.view_bank");
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(selected()).toBe("");
  });

  it("filters across apps and shows permissions granted by roles as locked ticks", () => {
    render(<Harness inherited={{ "finance_audit.view_financial_audit": ["Finance – read"] }} />);
    expect(screen.getByText("+1 via roles")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Filter permissions"), { target: { value: "financial audit" } });
    const section = screen.getByRole("button", { name: /^Finance audit/ }).closest("section")!;
    const box = within(section).getByLabelText("Can view financial audit reports") as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(box.disabled).toBe(true);
    expect(within(section).getByText(/granted by role: Finance – read/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Transactions/ })).not.toBeInTheDocument();
  });
});
