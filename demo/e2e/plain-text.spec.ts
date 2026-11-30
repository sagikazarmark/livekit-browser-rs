import { expect, test, type Browser, type Page } from "@playwright/test";
import { openRoomParticipant } from "./helpers/room-participant";

/**
 * A participant that uses `livekit-client` directly, with no wrapper: the page loads the demo
 * only for its UMD bundle and token endpoint, then joins with its own `Room`. It registers a
 * plain `lk.chat` handler and records what arrives, as LiveKit's chat components would.
 */
async function openRawParticipant(browser: Browser, baseURL: string | undefined, room: string, identity: string) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto("/");
  await page.waitForFunction(() => typeof globalThis.LivekitClient?.Room === "function");
  await page.evaluate(
    async ({ room, identity }) => {
      const response = await fetch("/api/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ room, identity }),
      });
      const { participantToken, serverUrl } = await response.json();
      const url =
        serverUrl ?? `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}`;
      const sdk = globalThis.LivekitClient;
      const raw = new sdk.Room();
      const received: unknown[] = [];
      raw.registerTextStreamHandler("lk.chat", async (reader, participant) => {
        const text = await reader.readAll();
        received.push({
          id: reader.info.id,
          text,
          sender: participant.identity,
          attributes: reader.info.attributes ?? {},
        });
      });
      await raw.connect(url, participantToken);
      Object.assign(globalThis, { __raw: raw, __rawReceived: received });
    },
    { room, identity },
  );
  return { context, page };
}

function rawReceived(page: Page) {
  return page.evaluate(() => (globalThis as any).__rawReceived as Array<Record<string, any>>);
}

test("plain lk.chat text streams interoperate with a raw livekit-client participant", async ({
  browser,
  browserName,
  baseURL,
}) => {
  const room = `plain-text-${browserName}-${Date.now()}`;
  const crate = await openRoomParticipant({
    browser,
    browserName,
    baseURL,
    room,
    identity: "plain-crate",
  });
  const raw = await openRawParticipant(browser, baseURL, room, "plain-raw");

  try {
    const messages = crate.page.locator("#plain-text-messages");
    await expect(crate.page.locator("#participant-count")).toHaveText("2");
    await expect(messages).toHaveAttribute("data-observing", "true");
    await expect(messages).toHaveAttribute("data-registration-error", "");

    // Crate → raw: three plain texts, in order, each with its attribute.
    await crate.page.locator("#send-plain-text").dispatchEvent("click");
    await expect(messages).toHaveAttribute("data-sent-count", "3");
    await expect(messages).toHaveAttribute("data-send-error", "");
    await expect.poll(async () => (await rawReceived(raw.page)).length).toBe(3);
    const atRaw = await rawReceived(raw.page);
    expect(atRaw.map((text) => text.text)).toEqual(["first plain λ", "second plain", "third plain"]);
    expect(atRaw.map((text) => text.sender)).toEqual(["plain-crate", "plain-crate", "plain-crate"]);
    expect(atRaw.map((text) => text.attributes.n)).toEqual(["0", "1", "2"]);

    // The sender's own texts are not delivered back to it.
    await crate.page.waitForTimeout(500);
    await expect(messages).toHaveAttribute("data-count", "0");

    // Raw → crate: what LiveKit's chat components send (`sendText` on lk.chat), and a streamed
    // text written in several chunks.
    await raw.page.evaluate(async () => {
      const raw = (globalThis as any).__raw;
      await raw.localParticipant.sendText("raw hello λ", {
        topic: "lk.chat",
        attributes: { origin: "raw" },
      });
      const writer = await raw.localParticipant.streamText({ topic: "lk.chat" });
      await writer.write("streamed ");
      await writer.write("in ");
      await writer.write("parts");
      await writer.close();
    });
    await expect(messages).toHaveAttribute("data-count", "2");
    await expect(messages).toHaveAttribute("data-contents", "raw hello λ|streamed in parts");
    await expect(messages).toHaveAttribute("data-senders", "plain-raw|plain-raw");
    await expect(messages).toHaveAttribute("data-attributes", "origin=raw|");
    await expect(messages).toHaveAttribute("data-failures", "|");
    await expect(messages).toHaveAttribute("data-dropped", "0");
    const ids = (await messages.getAttribute("data-ids"))!.split("|");
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(2);

    // Leaving ends the plain text stream.
    await crate.page.getByRole("button", { name: "Leave room" }).click();
    await expect(messages).toHaveAttribute("data-closed", "true");
  } finally {
    await raw.page.evaluate(() => (globalThis as any).__raw?.disconnect()).catch(() => {});
    await Promise.all([crate.context.close(), raw.context.close()]);
  }
});
