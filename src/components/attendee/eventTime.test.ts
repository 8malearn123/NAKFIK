import { describe, expect, it } from "vitest";
import { eventEndsAt, hasEventEnded, hasEventStarted } from "./eventTime";
import { isEntryValid, registrationStatusKey } from "./registrationStatus";

const at = (iso: string) => new Date(iso);

describe("eventTime", () => {
  const withEnd = { start_date: "2026-12-01T16:00:00Z", end_date: "2026-12-01T20:00:00Z" };
  const noEnd = { start_date: "2026-12-01T16:00:00Z", end_date: null };

  it("uses end_date when present", () => {
    expect(eventEndsAt(withEnd).toISOString()).toBe("2026-12-01T20:00:00.000Z");
  });

  it("falls back to 12 hours after the start", () => {
    expect(eventEndsAt(noEnd).toISOString()).toBe("2026-12-02T04:00:00.000Z");
    expect(eventEndsAt({ start_date: noEnd.start_date }).toISOString()).toBe("2026-12-02T04:00:00.000Z");
  });

  it("ignores an end_date that is before the start", () => {
    const broken = { start_date: "2026-12-01T16:00:00Z", end_date: "2026-11-30T16:00:00Z" };
    expect(eventEndsAt(broken).toISOString()).toBe("2026-12-02T04:00:00.000Z");
  });

  it("keeps the ticket usable from the start until the end", () => {
    // دقيقة بعد البداية: بدأت ولم تنتهِ، فرمز الدخول يبقى ظاهراً
    const justStarted = at("2026-12-01T16:01:00Z");
    expect(hasEventStarted(withEnd, justStarted)).toBe(true);
    expect(hasEventEnded(withEnd, justStarted)).toBe(false);
    expect(hasEventEnded(noEnd, at("2026-12-02T03:59:00Z"))).toBe(false);
  });

  it("ends only after the end time", () => {
    expect(hasEventEnded(withEnd, at("2026-12-01T20:00:00Z"))).toBe(false);
    expect(hasEventEnded(withEnd, at("2026-12-01T20:00:01Z"))).toBe(true);
    expect(hasEventEnded(noEnd, at("2026-12-02T04:00:01Z"))).toBe(true);
  });

  it("is not started before the start time", () => {
    expect(hasEventStarted(withEnd, at("2026-12-01T15:59:59Z"))).toBe(false);
  });
});

describe("registrationStatus", () => {
  it("maps each registration to the status the attendee sees", () => {
    expect(registrationStatusKey({ status: "confirmed" })).toBe("confirmed");
    expect(registrationStatusKey({ status: "checked_in" })).toBe("checkedIn");
    expect(registrationStatusKey({ status: "confirmed", checked_in_at: "2026-12-01T16:05:00Z" })).toBe("checkedIn");
    expect(registrationStatusKey({ status: "pending" })).toBe("pending");
    expect(registrationStatusKey({ status: "cancelled", checked_in_at: "2026-12-01T16:05:00Z" })).toBe("cancelled");
    expect(registrationStatusKey({ status: "something_new" })).toBeNull();
  });

  it("gives no entry code to cancelled or pending registrations", () => {
    expect(isEntryValid({ status: "confirmed" })).toBe(true);
    expect(isEntryValid({ status: "checked_in" })).toBe(true);
    expect(isEntryValid({ status: "pending" })).toBe(false);
    expect(isEntryValid({ status: "cancelled" })).toBe(false);
  });
});
