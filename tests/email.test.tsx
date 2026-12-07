import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PreviewPane, SendBroadcastModal, TestEmailModal, fillTimeline, formatBytes, formatDuration, parseTestEmails } from "@/components/email/parts";
import { getBroadcastTimeline, listBroadcastRecipients, sendQuickBroadcast, sendQuickBroadcastTest } from "@/lib/staffApi";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("email helpers", () => {
  it("fills quiet minutes with zeros", () => {
    const points = fillTimeline(
      [
        { at: "2026-12-04T09:00:00.000Z", sent: 596, opened: 12, clicked: 1 },
        { at: "2026-12-04T09:03:00.000Z", sent: 600, opened: 40, clicked: 5 },
      ],
      "minute",
    );
    expect(points.map((p) => p.sent)).toEqual([596, 0, 0, 600]);
  });

  it("formats durations and sizes", () => {
    expect(formatDuration(905)).toBe("15m 5s");
    expect(formatDuration(3720)).toBe("1h 2m");
    expect(formatDuration(null)).toBe("—");
    expect(formatBytes(48211)).toBe("47.1 KB");
  });
});

describe("email components", () => {
  const fetchMock = vi.fn();
  afterEach(() => {
    cleanup();
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("shows the preview in a sandbox with no permissions, plus the server's warnings", () => {
    render(
      <PreviewPane
        preview={{
          subject: "December offers",
          html: "<p>Hi Ada</p>",
          text: "Hi Ada",
          size_bytes: 120 * 1024,
          warnings: ["Removed content email clients don't allow: <script>."],
          placeholders: ["{{name}}"],
        }}
      />,
    );
    const frame = screen.getByTitle("Email preview");
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(screen.getByText(/over Gmail's 102 KB limit/)).toBeTruthy();
    expect(screen.getByText(/<script>/)).toBeTruthy();
  });

  it("only sends once the subject is typed exactly", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(json(202, { message: "Broadcast is being sent", data: { id: 7, status: "sending" } }));
    const onSent = vi.fn();
    render(<SendBroadcastModal broadcast={{ id: 7, subject: "December offers" }} audience={18190} onClose={() => {}} onSent={onSent} />);

    const send = screen.getByRole("button", { name: /Send now/ }) as HTMLButtonElement;
    const box = screen.getByLabelText(/^Type the subject to confirm/);
    fireEvent.change(box, { target: { value: "december offers" } });
    expect(send.disabled).toBe(true);
    fireEvent.change(box, { target: { value: "December offers" } });
    expect(send.disabled).toBe(false);

    await act(async () => fireEvent.click(send));
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/staff\/broadcasts\/7\/send\/$/);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ confirm_subject: "December offers" });
    expect(onSent).toHaveBeenCalled();
  });

  it("shows the per-address reasons when no test email could be sent (502)", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(
      json(502, { message: "No test email could be sent", errors: { results: [{ email: "ada@eldoradosp.com", sent: false, error: "SES throttled" }] } }),
    );
    render(<TestEmailModal id={7} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText(/^Send to/), { target: { value: "ada@eldoradosp.com" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Send test/ })));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ emails: ["ada@eldoradosp.com"] });
    expect(screen.getByText(/SES throttled/)).toBeTruthy();
  });

  it("rejects more than 5 test addresses before sending", () => {
    render(<TestEmailModal id={7} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText(/^Send to/), { target: { value: "a@x.co,b@x.co,c@x.co,d@x.co,e@x.co,f@x.co" } });
    expect((screen.getByRole("button", { name: /Send test/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("At most 5 addresses")).toBeTruthy();
  });

  it("builds the recipients and timeline queries", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async () => json(200, { message: "ok", data: {} }));
    await listBroadcastRecipients(7, { status: "sent", delivery: "opened", search: "ada", page: 2 });
    await getBroadcastTimeline(7);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/broadcasts\/7\/recipients\/\?status=sent&delivery=opened&search=ada&page=2$/);
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/broadcasts\/7\/timeline\/$/);
  });
});

describe("quick broadcast (§4.13)", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    localStorage.setItem("access_token", "staff-token");
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("posts to /misc/send-broadcast-mails, outside /staff", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ message: "Broadcast is being sent", data: { broadcast_id: 57, status: "sending" } }), { status: 202 }),
    );
    const res = await sendQuickBroadcast({ subject: "Maintenance", message: "Down on Sunday" });
    expect(res.data.broadcast_id).toBe(57);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/misc\/send-broadcast-mails$/);
    expect(String(url)).not.toMatch(/\/staff\//);
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ subject: "Maintenance", message: "Down on Sunday" });
  });

  it("a test sends test_emails, and an empty list means your own address", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ message: "Test email sent", data: { results: [] } }), { status: 200 }));
    await sendQuickBroadcastTest({ subject: "S", message: "M", test_emails: [] });
    expect(JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body))).toEqual({ subject: "S", message: "M", test_emails: [] });
  });

  it("test addresses are lower-cased and de-duplicated", () => {
    expect(parseTestEmails("Ada@Eldoradosp.com, ada@eldoradosp.com; bo@x.ng")).toEqual(["ada@eldoradosp.com", "bo@x.ng"]);
  });
});
