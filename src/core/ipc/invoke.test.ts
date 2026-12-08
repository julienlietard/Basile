import { describe, expect, it } from "vitest";
import { mockIPC } from "@tauri-apps/api/mocks";
import { AppError, command, toAppError } from "./invoke";

describe("toAppError", () => {
  it("maps backend payloads to typed errors", () => {
    const err = toAppError({ code: "validation", message: "bad", field: "title" });
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe("validation");
    expect(err.field).toBe("title");
  });

  it("falls back to unknown for unexpected shapes", () => {
    expect(toAppError({ code: "weird", message: "x" }).code).toBe("unknown");
    expect(toAppError("boom").code).toBe("unknown");
    expect(toAppError(new Error("boom")).message).toBe("boom");
  });
});

describe("command", () => {
  it("refuses to run outside the desktop window", async () => {
    await expect(command("list_profiles")).rejects.toMatchObject({ code: "ipc_unavailable" });
  });

  it("forwards arguments and normalises backend errors", async () => {
    mockIPC((cmd, args) => {
      if (cmd === "delete_profile") throw { code: "not_found", message: "profile not found" };
      return args;
    });
    await expect(command("list_goals", { profileId: "p1" })).resolves.toMatchObject({
      profileId: "p1",
    });
    await expect(command("delete_profile", { id: "x" })).rejects.toMatchObject({
      code: "not_found",
    });
  });
});
