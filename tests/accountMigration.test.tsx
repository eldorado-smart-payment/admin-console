import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MigrationActions } from "@/components/migrations/actions";
import { parseUserIds } from "@/components/migrations/NewRun";
import { StepTracker, migrationFromError, needsSweep } from "@/components/migrations/parts";
import { ApiError } from "@/lib/api";
import {
  downloadMigratedCsv, dryRunMigration, getMigrationSummary, listMigratedCustomers, listMigrationCustomers, migrationRunAction, previewMigrationRun, resolveMigration,
  rollbackMigration, runMigration, startMigrationRun, updateMigrationSettings, type Migration, type MigrationCustomerDetail,
} from "@/lib/staffApi";

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  localStorage.setItem("access_token", "staff-token");
  fetchMock.mockImplementation(async () => jsonResponse(200, { message: "ok", data: {} }));
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const url = (i = 0) => String(fetchMock.mock.calls[i][0]);
const init = (i = 0) => fetchMock.mock.calls[i][1] as RequestInit;
const body = (i = 0) => JSON.parse(String(init(i).body));

const migration = (over: Partial<Migration> = {}): Migration => ({
  status: "in_progress", step: "virtual_account", trigger: "staff", run_id: null,
  legacy_account_number: "1100005012", virtual_account_number: "9900005012", had_virtual_account: false,
  wallet_balance_before: "5000.00", ledger_balance_before: "5000.00", moved_amount: null, wallet_suspended: false,
  attempts: 1, last_error: "", started_at: null, completed_at: null, notified_at: null, updated_at: null, ...over,
});

const customer = (over: Partial<MigrationCustomerDetail> = {}): MigrationCustomerDetail => ({
  user_id: 5012, name: "Ada Obi", email: "ada@example.com", phone_number: "", app: "v2", account_type: "wallet",
  account_number: "1100005012", bank_name: "9PSB", wallet_status: "ACTIVE", outbound_locked: true, lock_reason: null,
  migrated: false, date_migrated: null, migration: migration(), ...over,
});

describe("account migration endpoints", () => {
  it("reads the summary and lists customers with filters", async () => {
    await getMigrationSummary();
    await listMigrationCustomers({ state: "needs_review", app: "v1", search: "ada", page: 2 });
    expect(url(0)).toMatch(/\/staff\/account-migrations\/summary\/$/);
    expect(url(1)).toMatch(/\/staff\/account-migrations\/\?state=needs_review&app=v1&search=ada&page=2$/);
  });

  it("dry run, migrate with confirm and stop_after, resolve, rollback", async () => {
    await dryRunMigration(5012);
    await runMigration(5012, "1100005012", "move_funds");
    await runMigration(5012, "1100005012");
    await resolveMigration(5012, "retry", "");
    await resolveMigration(5012, "release", "Customer asked");
    await rollbackMigration(5012, "Wrong customer");
    expect(url(0)).toMatch(/\/account-migrations\/5012\/migrate\/$/);
    expect(body(0)).toEqual({ dry_run: true });
    expect(body(1)).toEqual({ confirm: "1100005012", stop_after: "move_funds" });
    expect(body(2)).toEqual({ confirm: "1100005012" });
    expect(url(3)).toMatch(/\/account-migrations\/5012\/resolve\/$/);
    expect(body(3)).toEqual({ action: "retry" });
    expect(body(4)).toEqual({ action: "release", note: "Customer asked" });
    expect(url(5)).toMatch(/\/account-migrations\/5012\/rollback\/$/);
    expect(body(5)).toEqual({ confirm: "ROLLBACK", note: "Wrong customer" });
  });

  it("switches, run preview, start and controls", async () => {
    await updateMigrationSettings({ enabled: true });
    await previewMigrationRun({ scope: "v2_active", limit: 20, per_minute: 30 });
    await startMigrationRun({ scope: "user_ids", user_ids: [1, 2], per_minute: 30, confirm: "MIGRATE 2" });
    await migrationRunAction(3, "retry-failed");
    expect(init(0).method).toBe("PATCH");
    expect(url(0)).toMatch(/\/account-migrations\/settings\/$/);
    expect(body(0)).toEqual({ enabled: true });
    expect(url(1)).toMatch(/\/account-migrations\/runs\/preview\/$/);
    expect(body(2)).toEqual({ scope: "user_ids", user_ids: [1, 2], per_minute: 30, confirm: "MIGRATE 2" });
    expect(url(3)).toMatch(/\/account-migrations\/runs\/3\/retry-failed\/$/);
  });
});

describe("migrated customers (GET /migrated/)", () => {
  it("lists with how, search and dates", async () => {
    await listMigratedCustomers({ how: "old_endpoint", search: "1100005012", from: "2026-12-01", to: "2026-12-07", page: 1 });
    expect(url(0)).toMatch(/\/staff\/account-migrations\/migrated\/\?how=old_endpoint&search=1100005012&from=2026-12-01&to=2026-12-07&page=1$/);
  });

  it("downloads the CSV with format=csv and without paging", async () => {
    fetchMock.mockResolvedValue(new Response("a,b\n", { status: 200, headers: { "Content-Type": "text/csv" } }));
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    await downloadMigratedCsv({ how: "migration", page: 3, page_size: 25 });
    expect(url(0)).toMatch(/\/staff\/account-migrations\/migrated\/\?how=migration&format=csv$/);
  });
});

describe("helpers", () => {
  it("parseUserIds splits on commas/spaces, de-duplicates and reports junk", () => {
    expect(parseUserIds("12, 15 40\n12")).toEqual({ ids: [12, 15, 40], invalid: [] });
    expect(parseUserIds("12, ada@x.com").invalid).toEqual(["ada@x.com"]);
  });

  it("needsSweep: migrated without a migration, or completed with the wallet not suspended", () => {
    expect(needsSweep({ migrated: true, migration: null })).toBe(true);
    expect(needsSweep({ migrated: true, migration: migration({ status: "completed", wallet_suspended: false }) })).toBe(true);
    expect(needsSweep({ migrated: true, migration: migration({ status: "completed", wallet_suspended: true }) })).toBe(false);
    expect(needsSweep({ migrated: false, migration: null })).toBe(false);
  });

  it("migrationFromError reads errors.migration from a 422", () => {
    const m = migration({ status: "needs_review" });
    expect(migrationFromError(new ApiError("Balances differ", 422, { message: "Balances differ", errors: { migration: m } }))).toEqual(m);
    expect(migrationFromError(new ApiError("Bad", 400, { message: "Bad", errors: "Bad request" }))).toBeNull();
  });

  it("StepTracker marks finished steps and where a failure stopped", () => {
    render(<StepTracker migration={migration({ status: "failed", step: "balance_check", last_error: "9PSB timeout" })} />);
    expect(screen.getByText("9PSB timeout")).toBeTruthy();
    // The failed step is the one after the last finished step.
    expect(screen.getByText("Create virtual account").parentElement?.textContent).toContain("9PSB timeout");
  });
});

describe("MigrationActions", () => {
  it("only enables what fits the state, and Migrate needs the exact account number", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { message: "Stopped after move_funds", data: customer() }));
    const onUpdated = vi.fn();
    const onOutcome = vi.fn();
    render(<MigrationActions customer={customer()} onUpdated={onUpdated} onOutcome={onOutcome} />);
    expect((screen.getByText("Sweep old wallet").closest("button") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByText("Roll back").closest("button") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByText("Release").closest("button") as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByText("Continue migration"));
    const go = screen.getByRole("button", { name: /Run to the end/ }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    fireEvent.change(screen.getAllByRole("textbox").at(-1)!, { target: { value: "1100005012" } });
    expect(go.disabled).toBe(false);
    fireEvent.click(go);
    await waitFor(() => expect(onUpdated).toHaveBeenCalled());
    expect(body(0)).toEqual({ confirm: "1100005012" });
    expect(onOutcome.mock.calls[0][0].tone).toBe("success");
  });

  it("can't sweep a customer who only ever had a virtual account", () => {
    render(
      <MigrationActions
        customer={customer({ migrated: true, migration: null, legacy_account_number: null, outbound_locked: false })}
        onUpdated={() => {}}
        onOutcome={() => {}}
      />,
    );
    expect((screen.getByText("Sweep old wallet").closest("button") as HTMLButtonElement).disabled).toBe(true);
  });

  it("can sweep an old-endpoint customer whose wallet wasn't emptied", () => {
    render(<MigrationActions customer={customer({ migrated: true, migration: null, legacy_account_number: "1100005012" })} onUpdated={() => {}} onOutcome={() => {}} />);
    expect((screen.getByText("Sweep old wallet").closest("button") as HTMLButtonElement).disabled).toBe(false);
  });

  it("a 422 shows why it stopped and passes back the migration", async () => {
    const stopped = migration({ status: "needs_review" });
    fetchMock.mockResolvedValue(jsonResponse(422, { message: "Wallet and ledger differ by ₦40.00", errors: { migration: stopped } }));
    const onUpdated = vi.fn();
    const onOutcome = vi.fn();
    render(<MigrationActions customer={customer()} onUpdated={onUpdated} onOutcome={onOutcome} />);
    fireEvent.click(screen.getByText("Continue migration"));
    fireEvent.change(screen.getAllByRole("textbox").at(-1)!, { target: { value: "1100005012" } });
    fireEvent.click(screen.getByRole("button", { name: /Run to the end/ }));
    await waitFor(() => expect(onOutcome).toHaveBeenCalled());
    expect(onUpdated).toHaveBeenCalledWith({ migration: stopped });
    expect(onOutcome.mock.calls[0][0]).toEqual({ tone: "warning", text: "Stopped: Wallet and ledger differ by ₦40.00" });
  });
});
