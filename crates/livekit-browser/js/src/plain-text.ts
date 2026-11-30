import type { LocalParticipant, Room } from "livekit-client";

import type {
  AdapterPlainText,
  AdapterSentPlainText,
  PlainTextOptions,
} from "./generated/adapter-contracts";

// Plain text: LiveKit's own text streams (`sendText`, `registerTextStreamHandler`) with no
// wrapper protocol, so any LiveKit client can read and write them. The wrapper's Data Streams
// (data-streams.ts) ride on the reserved `~livekit-browser/` topics and are unaffected.

export interface PlainTextRoomRecord {
  id: number;
  room: Room;
  released: boolean;
}

interface Dependencies {
  getRoom(roomId: number): PlainTextRoomRecord | undefined;
  requireDataPublishing(participant: LocalParticipant): void;
  enqueueBoundedReliableMutation(
    room: PlainTextRoomRecord,
    mutation: () => unknown | PromiseLike<unknown>,
    timeoutMessage: string,
  ): Promise<unknown>;
}

interface NativeTextReader {
  info: {
    id?: unknown;
    topic?: unknown;
    timestamp?: unknown;
    size?: unknown;
    attributes?: Record<string, string>;
  };
  [Symbol.asyncIterator](): AsyncIterator<string>;
}

interface Registration {
  id: number;
  roomId: number;
  topic: string;
  active: boolean;
  callback(text: AdapterPlainText): void;
}

export const RESERVED_TOPIC_PREFIX = "~livekit-browser/";
export const MAX_PLAIN_TEXT_BYTES = 1 << 20;

function invalidTopicError(topic: string) {
  const error = new TypeError(
    topic.length === 0
      ? "Plain text topic cannot be empty"
      : `Plain text topic ${topic} is reserved for the wrapper's Data Stream protocol`,
  );
  error.name = "InvalidTopicError";
  return error;
}

function checkTopic(topic: string) {
  if (typeof topic !== "string" || topic.length === 0 || topic.startsWith(RESERVED_TOPIC_PREFIX)) {
    throw invalidTopicError(String(topic ?? ""));
  }
}

function timestampMillis(value: unknown) {
  const timestamp = Number(value);
  return Number.isSafeInteger(timestamp) && timestamp >= 0 ? timestamp : Date.now();
}

function stringAttributes(attributes: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (attributes && typeof attributes === "object") {
    for (const [key, value] of Object.entries(attributes)) {
      if (typeof value === "string") result[key] = value;
    }
  }
  return result;
}

function failureName(error: unknown) {
  const reasonName = (error as { reasonName?: unknown } | null)?.reasonName;
  return reasonName === "AbnormalEnd" ? "AbnormalEnd" : "ReadFailed";
}

export function createPlainTextSubsystem(dependencies: Dependencies) {
  let nextRegistrationId = 1;
  const registrations = new Map<number, Registration>();
  const encoder = new TextEncoder();

  function roomFor(roomId: number) {
    const room = dependencies.getRoom(roomId);
    if (!room || room.released) throw new Error("Room Session is no longer available");
    return room;
  }

  function sendPlainText(
    roomId: number,
    text: string,
    options: PlainTextOptions,
  ): Promise<AdapterSentPlainText> {
    const room = roomFor(roomId);
    checkTopic(options?.topic);
    if (encoder.encode(text).length > MAX_PLAIN_TEXT_BYTES) {
      throw new RangeError("Plain text is longer than MAX_PLAIN_TEXT_BYTES");
    }
    const participant = room.room.localParticipant;
    dependencies.requireDataPublishing(participant);
    const destinationIdentities = options.destinationIdentities ?? [];
    return dependencies.enqueueBoundedReliableMutation(
      room,
      async () => {
        const info = await participant.sendText(text, {
          topic: options.topic,
          attributes: stringAttributes(options.attributes),
          destinationIdentities: destinationIdentities.length > 0 ? destinationIdentities : undefined,
        });
        return {
          id: String(info.id),
          timestamp_millis: timestampMillis(info.timestamp),
        } satisfies AdapterSentPlainText;
      },
      "LiveKit did not send the plain text",
    ) as Promise<AdapterSentPlainText>;
  }

  async function readWhole(
    registration: Registration,
    reader: NativeTextReader,
    senderIdentity: string | null,
  ) {
    const base = {
      id: String(reader.info?.id ?? ""),
      topic: registration.topic,
      sender_identity: senderIdentity,
      attributes: stringAttributes(reader.info?.attributes),
      timestamp_millis: timestampMillis(reader.info?.timestamp),
    };
    const deliver = (text: string | null, failure: string | null) => {
      if (registration.active) registration.callback({ ...base, text, failure });
    };
    const iterator = reader[Symbol.asyncIterator]();
    const declared = Number(reader.info?.size);
    if (Number.isFinite(declared) && declared > MAX_PLAIN_TEXT_BYTES) {
      void iterator.return?.();
      deliver(null, "TooLarge");
      return;
    }
    let text = "";
    let bytes = 0;
    try {
      for (;;) {
        const chunk = await iterator.next();
        if (chunk.done) break;
        if (!registration.active) {
          void iterator.return?.();
          return;
        }
        const value = typeof chunk.value === "string" ? chunk.value : "";
        bytes += encoder.encode(value).length;
        if (bytes > MAX_PLAIN_TEXT_BYTES) {
          void iterator.return?.();
          deliver(null, "TooLarge");
          return;
        }
        text += value;
      }
    } catch (error: unknown) {
      deliver(null, failureName(error));
      return;
    }
    deliver(text, null);
  }

  function registerPlainTextHandler(
    roomId: number,
    topic: string,
    callback: (text: AdapterPlainText) => void,
  ) {
    const room = roomFor(roomId);
    checkTopic(topic);
    const registration: Registration = {
      id: nextRegistrationId++,
      roomId,
      topic,
      active: true,
      callback,
    };
    // The SDK throws its own HandlerAlreadyRegistered DataStreamError for a second handler.
    room.room.registerTextStreamHandler(topic, (reader, participantInfo) => {
      void readWhole(
        registration,
        reader as unknown as NativeTextReader,
        typeof participantInfo?.identity === "string" ? participantInfo.identity : null,
      );
    });
    registrations.set(registration.id, registration);
    return registration.id;
  }

  function dropPlainTextHandler(registrationId: number) {
    const registration = registrations.get(registrationId);
    if (!registration) return;
    registrations.delete(registrationId);
    registration.active = false;
    const room = dependencies.getRoom(registration.roomId);
    room?.room.unregisterTextStreamHandler(registration.topic);
  }

  function releaseRoom(room: PlainTextRoomRecord) {
    let failure: unknown;
    let failed = false;
    for (const registration of [...registrations.values()]) {
      if (registration.roomId !== room.id) continue;
      try {
        dropPlainTextHandler(registration.id);
      } catch (error: unknown) {
        if (!failed) failure = error;
        failed = true;
      }
    }
    if (failed) throw failure;
  }

  return {
    sendPlainText,
    registerPlainTextHandler,
    dropPlainTextHandler,
    releaseRoom,
  };
}
