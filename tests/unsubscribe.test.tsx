import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const TOKEN = "eyJ1IjoxMjMsImIiOjd9:1vR3xY:Qm9+/=";
let search = `token=${encodeURIComponent(TOKEN)}`;
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search) }));

import UnsubscribePage from "@/app/unsubscribe/page";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("public unsubscribe page", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    search = `token=${encodeURIComponent(TOKEN)}`;
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("reads the state without unsubscribing, then unsubscribes only on click", async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { message: "Subscription", data: { email: "a***@example.com", subscribed: true, unsubscribed_at: null } }))
      .mockResolvedValueOnce(
        json(200, { message: "You're unsubscribed", data: { email: "a***@example.com", subscribed: false, unsubscribed_at: "2026-12-05T09:14:02+01:00" } }),
      );
    await act(async () => render(<UnsubscribePage />));

    const [getUrl, getInit] = fetchMock.mock.calls[0];
    expect(getUrl).toMatch(/\/misc\/email\/unsubscribe\/\?token=/);
    expect(decodeURIComponent(getUrl.split("token=")[1])).toBe(TOKEN);
    expect(getInit.method).toBe("GET");
    expect(getInit.headers?.Authorization).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/a\*\*\*@example\.com/)).toBeTruthy();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Unsubscribe" })));
    const [postUrl, postInit] = fetchMock.mock.calls[1];
    expect(postUrl).toMatch(/\/misc\/email\/unsubscribe\/$/);
    expect(postInit.method).toBe("POST");
    expect(JSON.parse(postInit.body)).toEqual({ token: TOKEN });
    expect(screen.getByText("You're unsubscribed")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Subscribe again" })).toBeTruthy();
  });

  it("subscribes again with DELETE", async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { message: "Subscription", data: { email: "a***@example.com", subscribed: false, unsubscribed_at: null } }))
      .mockResolvedValueOnce(json(200, { message: "You're subscribed again", data: { email: "a***@example.com", subscribed: true, unsubscribed_at: null } }));
    await act(async () => render(<UnsubscribePage />));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Subscribe again" })));
    expect(fetchMock.mock.calls[1][1].method).toBe("DELETE");
    expect(screen.getByText("You're subscribed again")).toBeTruthy();
  });

  it("shows the server's message for a bad token, and needs no request without one", async () => {
    fetchMock.mockResolvedValueOnce(
      json(404, { message: "This unsubscribe link isn't valid. Use the link in the latest email we sent you.", errors: "Bad request" }),
    );
    await act(async () => render(<UnsubscribePage />));
    expect(screen.getByText(/Use the link in the latest email/)).toBeTruthy();
    cleanup();

    search = "";
    fetchMock.mockReset();
    await act(async () => render(<UnsubscribePage />));
    expect(screen.getByText("This link isn't valid")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
