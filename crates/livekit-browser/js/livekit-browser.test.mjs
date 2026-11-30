import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const adapterSource = await readFile(
  new URL("./livekit-browser.js", import.meta.url),
  "utf8",
);
const adapter = await import(
  `data:text/javascript;base64,${Buffer.from(adapterSource).toString("base64")}`
);
const require = createRequire(import.meta.url);
const pinnedSdk = require(
  resolve(
    process.env.LIVEKIT_CLIENT_UMD ||
      fileURLToPath(
        new URL("./node_modules/livekit-client/dist/livekit-client.umd.js", import.meta.url),
      ),
  ),
);

const EXPECTED_EXPORTS = [
  "activateRoom", "attachLocalAudioTrack", "attachLocalVideoTrack", "attachRemoteAudioTrack",
  "attachRemoteVideoTrack", "closeAudioAnalyser", "completeOutgoingDataStream",
  "completeParticipantRpcInvocation", "connectRoom", "createCameraVideoTrack",
  "createLocalAudioAnalyser", "createLocalClipMediaStream", "createLocalClipObjectUrl",
  "createMicrophoneAudioTrack", "createRemoteAudioAnalyser", "createRoom", "createScreenCapture",
  "detachLocalAudioTrack", "detachLocalVideoTrack", "detachRemoteAudioTrack",
  "detachRemoteVideoTrack", "dropAudioAnalyser", "dropDataStreamHandler", "dropIncomingDataStream",
  "dropPlainTextHandler",
  "dropIncomingDataStreamDescriptor", "dropLocalAudioTrack", "dropLocalAudioTrackAttachment",
  "dropLocalClipRecording", "dropLocalVideoTrack", "dropLocalVideoTrackAttachment",
  "dropOutgoingDataStream", "dropOutgoingDataStreamDescriptor", "dropParticipantRpcInvocation",
  "dropParticipantRpcInvocationDescriptor", "dropParticipantRpcMethod",
  "dropRemoteAudioTrackAttachment", "dropRemoteMediaTrack", "dropRemoteMediaTrackDescriptor",
  "dropRemoteVideoTrackAttachment", "dropRoom", "enumerateMediaDevices", "finishIncomingDataStream",
  "inspectBrowserRuntime", "installLogExtension", "invokeParticipantRpc", "leaveRoom",
  "localAudioSenderStatistics", "localAudioTrackDeviceId", "localClipRecordingSupported",
  "localVideoSenderStatistics", "localVideoTrackDeviceId", "observeLocalAudioTrackEnded",
  "observeLocalVideoTrackEnded", "openByteStream", "openTextStream", "pauseLocalClipRecording",
  "publishLocalAudioTrack", "publishLocalVideoTrack", "rawLocalMediaTrack",
  "rawLocalMediaTrackProcessor", "rawLocalParticipant", "rawLocalPublication",
  "rawLocalRtcStatsReport", "rawRemoteMediaTrack", "rawRemoteParticipant", "rawRemotePublication",
  "rawRemoteRtcStatsReport", "rawRoom", "readAudioAnalyser", "readByteStream", "readTextStream",
  "registerByteStreamHandler", "registerParticipantRpcMethod", "registerPlainTextHandler",
  "registerTextStreamHandler",
  "remoteAudioReceiverStatistics", "remoteVideoReceiverStatistics", "resolveRemoteMediaTrack",
  "restartLocalAudioTrack", "restartLocalAudioTrackWithOptions", "restartLocalVideoTrack",
  "restartLocalVideoTrackWithOptions", "resumeLocalClipRecording", "revokeLocalClipObjectUrl",
  "selectLocalClipMimeType", "sendChatMessage", "sendDataPacket", "sendPlainText", "setLocalAudioTrackMuted",
  "setLocalMediaTrackProcessor", "setLocalParticipantMetadata", "setLocalVideoTrackMuted",
  "setRemoteTrackSubscription", "setTrackSubscriptionPermissions", "startLocalClipRecording",
  "startRoomAudio", "stopLocalAudioTrack", "stopLocalClipRecording", "stopLocalMediaTrackProcessor",
  "stopLocalVideoTrack", "switchLocalAudioTrackDevice", "switchLocalVideoTrackDevice",
  "unpublishLocalAudioTrack", "unpublishLocalVideoTrack", "updateLocalParticipantAttributes",
  "writeByteStream", "writeTextStream",
];

test("generated adapter preserves the Rust-facing export contract", () => {
  assert.deepEqual(Object.keys(adapter).sort(), EXPECTED_EXPORTS.sort());
});

const REQUIRED_ROOM_EVENTS = [
  "ConnectionStateChanged",
  "ParticipantMetadataChanged",
  "ParticipantAttributesChanged",
  "ParticipantPermissionsChanged",
  "ConnectionQualityChanged",
  "ActiveSpeakersChanged",
  "LocalTrackPublished",
  "LocalTrackUnpublished",
  "TrackMuted",
  "TrackUnmuted",
  "ParticipantConnected",
  "ParticipantDisconnected",
  "TrackPublished",
  "TrackUnpublished",
  "TrackSubscribed",
  "TrackUnsubscribed",
  "TrackSubscriptionFailed",
  "TrackSubscriptionStatusChanged",
  "DataTrackPublished",
  "DataTrackUnpublished",
  "DataReceived",
  "ChatMessage",
  "RoomMetadataChanged",
  "AudioPlaybackStatusChanged",
];

function contractClass(methods, staticMethods = []) {
  class Contract {}
  for (const method of methods) Contract.prototype[method] = () => {};
  for (const method of staticMethods) Contract[method] = () => {};
  return Contract;
}

// Methods livekit-client 2.24+ copies onto each instance from its room extensions, rather
// than defining on the prototype. The mock installs them the same way; a test removes one by
// deleting it from the class's `instance` table.
const ROOM_INSTANCE_METHODS = [
  "registerTextStreamHandler",
  "unregisterTextStreamHandler",
  "registerByteStreamHandler",
  "unregisterByteStreamHandler",
  "registerRpcMethod",
  "unregisterRpcMethod",
];
const LOCAL_PARTICIPANT_INSTANCE_METHODS = [
  "sendChatMessage",
  "sendText",
  "streamText",
  "streamBytes",
  "performRpc",
];

function contractSdk() {
  const LocalParticipant = contractClass([
    "publishTrack",
    "unpublishTrack",
    "setTrackSubscriptionPermissions",
    "setMetadata",
    "setAttributes",
    "publishData",
  ]);
  LocalParticipant.instance = Object.fromEntries(
    LOCAL_PARTICIPANT_INSTANCE_METHODS.map((method) => [method, () => {}]),
  );
  class Room {
    constructor() {
      Object.assign(this, Room.instance);
      this.localParticipant = Object.assign(new LocalParticipant(), LocalParticipant.instance);
      Room.constructed += 1;
    }
  }
  for (const method of ["on", "off", "removeAllListeners", "getSid"]) {
    Room.prototype[method] = () => {};
  }
  Room.getLocalDevices = () => {};
  Room.constructed = 0;
  Room.instance = Object.fromEntries(ROOM_INSTANCE_METHODS.map((method) => [method, () => {}]));
  const localTrackMethods = [
    "on",
    "off",
    "attach",
    "detach",
    "stop",
    "getDeviceId",
    "restartTrack",
    "mute",
    "unmute",
    "getSenderStats",
  ];
  const remoteTrackMethods = ["on", "off", "attach", "detach", "getReceiverStats"];
  return {
    version: "2.25.0",
    Room,
    LocalParticipant,
    LocalAudioTrack: contractClass(localTrackMethods),
    LocalVideoTrack: contractClass(localTrackMethods),
    LocalTrackPublication: class LocalTrackPublication {},
    RemoteParticipant: class RemoteParticipant {},
    RemoteAudioTrack: contractClass(remoteTrackMethods),
    RemoteDataTrack: class RemoteDataTrack {},
    RemoteVideoTrack: contractClass(remoteTrackMethods),
    RemoteTrackPublication: contractClass(["setSubscribed"]),
    RpcError: class RpcError {},
    isBrowserSupported: () => true,
    setLogExtension() {},
    createLocalAudioTrack() {},
    createLocalVideoTrack() {},
    createLocalScreenTracks() {},
    TrackEvent: { Ended: "ended" },
    RoomEvent: Object.fromEntries(REQUIRED_ROOM_EVENTS.map((event) => [event, event])),
    DataPacket_Kind: { RELIABLE: 0, LOSSY: 1 },
  };
}

function deletePath(target, path) {
  const parts = path.split(".");
  const property = parts.pop();
  let owner = target;
  for (const part of parts) owner = owner[part];
  delete owner[property];
}

test("preflights and preserves raw identity against the pinned LiveKit UMD", () => {
  globalThis.LivekitClient = pinnedSdk;

  assert.equal(pinnedSdk.version, "2.25.0");
  assert.doesNotThrow(() => adapter.inspectBrowserRuntime("2.25.0"));

  const roomId = adapter.createRoom({});
  const room = adapter.rawRoom(roomId);
  assert.equal(room instanceof pinnedSdk.Room, true);
  assert.equal(adapter.rawLocalParticipant(roomId), room.localParticipant);
  adapter.dropRoom(roomId);
});

test("preflights every inspectable LiveKit SDK contract before mutation", () => {
  globalThis.LivekitClient = contractSdk();
  assert.equal(adapter.inspectBrowserRuntime("2.25.0").status, "ready");

  const constructors = [
    "Room",
    "LocalParticipant",
    "LocalAudioTrack",
    "LocalVideoTrack",
    "LocalTrackPublication",
    "RemoteParticipant",
    "RemoteAudioTrack",
    "RemoteDataTrack",
    "RemoteVideoTrack",
    "RemoteTrackPublication",
    "RpcError",
  ];
  const methodPaths = [
    "isBrowserSupported",
    "setLogExtension",
    "createLocalAudioTrack",
    "createLocalVideoTrack",
    "createLocalScreenTracks",
    "Room.getLocalDevices",
    ...["on", "off", "removeAllListeners", "getSid"].map((method) => `Room.prototype.${method}`),
    ...[
      "publishTrack",
      "unpublishTrack",
      "setTrackSubscriptionPermissions",
      "setMetadata",
      "setAttributes",
      "publishData",
    ].map((method) => `LocalParticipant.prototype.${method}`),
    ...["LocalAudioTrack", "LocalVideoTrack"].flatMap((track) =>
      [
        "on",
        "off",
        "attach",
        "detach",
        "stop",
        "getDeviceId",
        "restartTrack",
        "mute",
        "unmute",
        "getSenderStats",
      ].map((method) => `${track}.prototype.${method}`),
    ),
    ...["RemoteAudioTrack", "RemoteVideoTrack"].flatMap((track) =>
      ["on", "off", "attach", "detach", "getReceiverStats"].map(
        (method) => `${track}.prototype.${method}`,
      ),
    ),
    "RemoteTrackPublication.prototype.setSubscribed",
  ];

  for (const constructor of constructors) {
    const sdk = contractSdk();
    delete sdk[constructor];
    globalThis.LivekitClient = sdk;
    assert.throws(
      () => adapter.inspectBrowserRuntime("2.25.0"),
      new RegExp(`LivekitClient\\.${constructor} is not a constructor`),
      constructor,
    );
  }
  for (const path of methodPaths) {
    const sdk = contractSdk();
    deletePath(sdk, path);
    globalThis.LivekitClient = sdk;
    const displayPath = path.replace(".prototype", "");
    assert.throws(
      () => adapter.inspectBrowserRuntime("2.25.0"),
      new RegExp(`LivekitClient\\.${displayPath.replaceAll(".", "\\.")} is not a function`),
      path,
    );
  }
  for (const event of REQUIRED_ROOM_EVENTS) {
    const sdk = contractSdk();
    delete sdk.RoomEvent[event];
    globalThis.LivekitClient = sdk;
    assert.throws(
      () => adapter.inspectBrowserRuntime("2.25.0"),
      new RegExp(`LivekitClient\\.RoomEvent\\.${event} is not a string`),
      event,
    );
  }

  const optionalTranscription = contractSdk();
  globalThis.LivekitClient = optionalTranscription;
  const inspected = adapter.inspectBrowserRuntime("2.25.0");
  assert.equal(inspected.status, "ready");
  assert.equal(inspected.capabilities.transcription, false);
  assert.equal(optionalTranscription.Room.constructed, 0, "preflight constructs no Room");

  // Methods installed per instance cannot be seen without a Room; createRoom checks them.
  for (const [owner, methods] of [
    ["Room", ROOM_INSTANCE_METHODS],
    ["LocalParticipant", LOCAL_PARTICIPANT_INSTANCE_METHODS],
  ]) {
    for (const method of methods) {
      const sdk = contractSdk();
      delete sdk[owner].instance[method];
      globalThis.LivekitClient = sdk;
      assert.equal(adapter.inspectBrowserRuntime("2.25.0").status, "ready", method);
      assert.equal(sdk.Room.constructed, 0, method);
    }
  }
});

test("room events discard the initial burst, batch updates, and cancel delivery on disposal", async () => {
  const roomEvents = Object.fromEntries(REQUIRED_ROOM_EVENTS.map((event) => [event, event]));
  roomEvents.TranscriptionReceived = "TranscriptionReceived";
  const localParticipant = {
    identity: "local",
    sid: "PA_local",
    connectionQuality: "excellent",
    metadata: undefined,
    attributes: {},
    permissions: {
      canSubscribe: true,
      canPublish: true,
      canPublishData: true,
      canPublishSources: [],
      canUpdateMetadata: true,
    },
    trackPublications: new Map(),
    publishTrack: async () => {},
    unpublishTrack: async () => {},
    setTrackSubscriptionPermissions() {},
    setMetadata: async () => {},
    setAttributes: async () => {},
    publishData: async () => {},
    sendChatMessage: async () => {},
    sendText: async () => ({ id: "TS_1", timestamp: 1 }),
    streamText: async () => {},
    streamBytes: async () => {},
    performRpc: async () => {},
  };

  class Room {
    constructor() {
      this.localParticipant = localParticipant;
      this.remoteParticipants = new Map();
      this.activeSpeakers = [];
      this.state = "disconnected";
      this.canPlaybackAudio = true;
      this.listeners = new Map();
      Room.instance = this;
    }
    on(event, listener) {
      const listeners = this.listeners.get(event) || [];
      listeners.push(listener);
      this.listeners.set(event, listeners);
    }
    off(event, listener) {
      const listeners = this.listeners.get(event) || [];
      this.listeners.set(event, listeners.filter((candidate) => candidate !== listener));
    }
    emit(event, ...args) {
      for (const listener of this.listeners.get(event) || []) listener(...args);
    }
    async connect() {
      this.state = "connected";
      this.emit(roomEvents.ConnectionStateChanged, "connecting");
      this.emit(roomEvents.RoomMetadataChanged);
    }
    async disconnect() {}
    async startAudio() {}
    async getSid() { return "RM_events"; }
    registerTextStreamHandler() {}
    unregisterTextStreamHandler() {}
    registerByteStreamHandler() {}
    unregisterByteStreamHandler() {}
    registerRpcMethod() {}
    unregisterRpcMethod() {}
    removeAllListeners() { this.listeners.clear(); }
  }

  globalThis.LivekitClient = {
    Room,
    RoomEvent: roomEvents,
    DataPacket_Kind: { RELIABLE: 0, LOSSY: 1 },
  };

  const roomId = adapter.createRoom({});
  const directPackets = [];
  Room.instance.emit(roomEvents.DataReceived, new Uint8Array([1]), undefined, 1, "topic");
  const joined = await adapter.connectRoom(roomId, "ws://example.test", "token", true, {});
  assert.equal(joined.snapshot.revision, 1);

  const updates = [];
  const chatMessages = [];
  const transcriptionSegments = [];
  adapter.activateRoom(
    roomId,
    (update) => updates.push(update),
    (...packet) => directPackets.push(packet),
    (message) => chatMessages.push(message),
    (segment) => transcriptionSegments.push(segment),
  );
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(updates, []);
  assert.deepEqual(directPackets, []);

  Room.instance.emit(roomEvents.ConnectionStateChanged, "connected");
  Room.instance.emit(roomEvents.RoomMetadataChanged);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(updates.length, 1);
  assert.equal(updates[0].snapshot.revision, 2);
  assert.deepEqual(updates[0].events, [
    { type: "connectionStateChanged", state: "connected" },
    { type: "roomMetadataChanged" },
  ]);
  Room.instance.emit(roomEvents.DataReceived, new Uint8Array([2]), undefined, 0, "topic");
  assert.deepEqual(directPackets, [[new Uint8Array([2]), null, true]]);

  Room.instance.emit(
    roomEvents.ChatMessage,
    { id: "chat-1", message: "hello", timestamp: 1_000, editTimestamp: 1_500 },
    localParticipant,
  );
  Room.instance.emit(
    roomEvents.TranscriptionReceived,
    [{
      id: "segment-1",
      text: "hello",
      language: "en",
      final: true,
      startTime: 10,
      endTime: 20,
      firstReceivedTime: 1_000,
      lastReceivedTime: 1_100,
    }],
    localParticipant,
    undefined,
  );
  assert.deepEqual(chatMessages, [{
    id: "chat-1",
    message: "hello",
    sender_identity: "local",
    timestamp_millis: 1_000,
    edit_timestamp_millis: 1_500,
  }]);
  assert.deepEqual(transcriptionSegments, [{
    id: "segment-1",
    participant_identity: "local",
    track_publication_sid: null,
    text: "hello",
    start_time: 10,
    end_time: 20,
    language: "en",
    is_final: true,
    first_received_at_millis: 1_000,
    last_received_at_millis: 1_100,
  }]);

  Room.instance.emit(roomEvents.AudioPlaybackStatusChanged);
  adapter.dropRoom(roomId);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(updates.length, 1);
  assert.equal([...Room.instance.listeners.values()].flat().length, 0);
  adapter.dropRoom(roomId);
});

test("normalizes media device DTOs", async () => {
  globalThis.LivekitClient = {
    Room: {
      getLocalDevices: async () => [
        { deviceId: "camera-1", groupId: "group-1", label: "Front", kind: "videoinput" },
        { deviceId: "microphone-1", groupId: "", label: "", kind: "audioinput" },
      ],
    },
  };

  assert.deepEqual(await adapter.enumerateMediaDevices("videoinput", false), [
    { device_id: "camera-1", group_id: "group-1", label: "Front", kind: "camera" },
    { device_id: "microphone-1", group_id: "", label: "", kind: "microphone" },
  ]);
});

test("normalizes LiveKit log levels and structured context for one extension", () => {
  let extension;
  globalThis.LivekitClient = {
    setLogExtension(callback) {
      assert.equal(extension, undefined);
      extension = callback;
    },
  };

  const records = [];
  adapter.installLogExtension((level, message, context) => {
    records.push({ level, message, context });
  });

  const context = { room: "RM_test", attempt: 2, nested: { active: true } };
  context.self = context;
  for (const level of [0, 1, 2, 3, 4]) extension(level, `level-${level}`, context);
  extension(5, "silent", { ignored: true });

  assert.deepEqual(
    records,
    [0, 1, 2, 3, 4].map((level) => ({
      level,
      message: `level-${level}`,
      context: {
        attempt: 2,
        nested: { active: true },
        room: "RM_test",
        self: "[Circular]",
      },
    })),
  );
});

test("raw camera options are additive while typed values retain precedence", async () => {
  let receivedOptions;
  let receivedAudioOptions;
  let receivedScreenOptions;
  const track = {
    attach() {},
    detach() {},
    getDeviceId: async () => "camera",
    getSenderStats: async () => [],
    getProcessor: () => track.processor,
    getRTCStatsReport: async () => new Map([["codec", { mimeType: "video/VP8" }]]),
    on() {},
    off() {},
    restartTrack: async () => {},
    mute: async () => {},
    unmute: async () => {},
    setProcessor: async (processor) => {
      track.processor = processor;
    },
    stop() {},
    stopProcessor: async () => {
      track.processor = undefined;
    },
  };
  const screenTrack = { ...track, kind: "video" };
  globalThis.LivekitClient = {
    TrackEvent: { Ended: "ended" },
    createLocalAudioTrack: async (options) => {
      receivedAudioOptions = options;
      return {
        attach() {},
        detach() {},
        getDeviceId: async () => "microphone",
        getSenderStats: async () => [],
        on() {},
        off() {},
        restartTrack: async () => {},
        mute: async () => {},
        unmute: async () => {},
        stop() {},
      };
    },
    createLocalVideoTrack: async (options) => {
      receivedOptions = options;
      return track;
    },
    createLocalScreenTracks: async (options) => {
      receivedScreenOptions = options;
      return [screenTrack];
    },
  };

  const trackId = await new Promise((resolve, reject) => {
    adapter.createCameraVideoTrack(
      { frameRate: 30 },
      { contentHint: "motion", frameRate: 1 },
      (success, value) => (success ? resolve(value) : reject(value)),
    );
  });

  assert.deepEqual(receivedOptions, { contentHint: "motion", frameRate: 30 });
  assert.equal(adapter.rawLocalMediaTrack(trackId, "video"), track);

  const processor = { name: "background-blur" };
  await adapter.setLocalMediaTrackProcessor(trackId, "video", processor, false);
  assert.equal(adapter.rawLocalMediaTrackProcessor(trackId, "video"), processor);
  await adapter.stopLocalMediaTrackProcessor(trackId, "video");
  assert.equal(adapter.rawLocalMediaTrackProcessor(trackId, "video"), null);

  await new Promise((resolve, reject) => {
    adapter.createMicrophoneAudioTrack(
      { echoCancellation: false, sampleRate: 48_000 },
      { noiseSuppression: true, sampleRate: 8_000 },
      (success, value) => (success ? resolve(value) : reject(value)),
    );
  });
  assert.deepEqual(receivedAudioOptions, {
    echoCancellation: false,
    noiseSuppression: true,
    sampleRate: 48_000,
  });

  const screenCapture = await new Promise((resolve, reject) => {
    adapter.createScreenCapture(
      { audio: false },
      { audio: true, systemAudio: "include", contentHint: "detail" },
      (success, value) => (success ? resolve(value) : reject(value)),
    );
  });
  assert.deepEqual(receivedScreenOptions, {
    audio: false,
    systemAudio: "exclude",
    contentHint: "detail",
  });
  assert.deepEqual(screenCapture, {
    video_track_id: 2,
    audio_track_id: null,
  });
});

test("raw room, participant, publication, media, and statistics handles preserve identity", async () => {
  let roomConstructorOptions;
  let connectOptions;
  let publishOptions;
  let audioPublishOptions;
  let participantAttributes;
  let subscriptionPermissions;
  let rpcHandler;
  const replacements = [];

  const remoteStats = new Map([["remote", { packetsReceived: 7 }]]);
  const remoteReceiverStats = { timestamp: 100, packetsReceived: 7, framesDecoded: 6 };
  const remoteTrack = {
    kind: "video",
    mediaStreamTrack: {},
    getRTCStatsReport: async () => remoteStats,
    getReceiverStats: async () => remoteReceiverStats,
    on() {},
    off() {},
  };
  const remotePublication = {
    trackSid: "TR_remote",
    trackName: "camera",
    source: "camera",
    kind: "video",
    isMuted: false,
    isSubscribed: true,
    track: remoteTrack,
  };
  const unsupportedDataPublication = {
    trackSid: "TR_unsupported_data",
    trackName: "legacy-data-publication",
    source: "unknown",
    kind: "data",
    isMuted: false,
    isSubscribed: false,
    track: null,
  };
  const remoteDataTrack = {
    info: { sid: "DT_remote", name: "reactions", usesE2ee: true },
    publisherIdentity: "student",
  };
  const remoteParticipant = {
    identity: "student",
    sid: "PA_student",
    connectionQuality: "good",
    metadata: undefined,
    attributes: {},
    trackPublications: new Map([
      [remotePublication.trackSid, remotePublication],
      [unsupportedDataPublication.trackSid, unsupportedDataPublication],
    ]),
    dataTracks: new Map([[remoteDataTrack.info.name, remoteDataTrack]]),
  };
  const localParticipant = {
    identity: "teacher",
    sid: "PA_teacher",
    connectionQuality: "excellent",
    metadata: undefined,
    attributes: {},
    permissions: {
      canSubscribe: true,
      canPublish: true,
      canPublishData: true,
      canPublishSources: [],
      canUpdateMetadata: true,
    },
    trackPublications: new Map(),
    publishTrack: async (_track, options) => {
      if (_track.kind === "audio") audioPublishOptions = options;
      else publishOptions = options;
      const publication = {
        trackSid: "TR_local",
        trackName: options.name,
        source: options.source,
        kind: _track.kind,
        track: _track,
      };
      localParticipant.trackPublications.set(publication.trackSid, publication);
      return publication;
    },
    unpublishTrack: async () => {},
    setTrackSubscriptionPermissions(allParticipantsAllowed, participantPermissions) {
      subscriptionPermissions = { allParticipantsAllowed, participantPermissions };
    },
    setMetadata: async () => {},
    setAttributes: async (attributes) => {
      participantAttributes = attributes;
    },
    publishData: async () => {},
    sendChatMessage: async () => {},
    sendText: async () => ({ id: "TS_1", timestamp: 1 }),
    streamText: async () => {},
    streamBytes: async () => {},
    performRpc: async () => {},
  };

  class Room {
    constructor(options) {
      roomConstructorOptions = options;
      this.localParticipant = localParticipant;
      this.remoteParticipants = new Map([[remoteParticipant.identity, remoteParticipant]]);
      this.state = "connected";
      this.name = "diagnostics";
      this.metadata = undefined;
      this.canPlaybackAudio = true;
      this.activeSpeakers = [remoteParticipant, localParticipant, remoteParticipant];
      this.listeners = new Map();
    }

    on(event, listener) {
      if (typeof event === "string") this.listeners.set(event, listener);
    }
    off(event, listener) {
      if (this.listeners.get(event) === listener) this.listeners.delete(event);
    }
    emit(event, ...args) {
      this.listeners.get(event)?.(...args);
    }
    async connect(_url, _token, options) {
      connectOptions = options;
    }
    async disconnect() {}
    async startAudio() {}
    async getSid() {
      return "RM_diagnostics";
    }
    registerTextStreamHandler() {}
    unregisterTextStreamHandler() {}
    registerByteStreamHandler() {}
    unregisterByteStreamHandler() {}
    registerRpcMethod(_method, handler) {
      rpcHandler = handler;
    }
    unregisterRpcMethod() {}
    removeAllListeners() {
      this.listeners.clear();
    }
  }

  const localStats = new Map([["local", { packetsSent: 5 }]]);
  const localTrack = {
    attach() {},
    detach() {},
    getDeviceId: async () => "camera",
    getSenderStats: async () => [{ timestamp: 200, packetsSent: 8, framesSent: 5 }],
    kind: "video",
    getRTCStatsReport: async () => localStats,
    on() {},
    off() {},
    restartTrack: async () => {},
    mute: async () => {},
    unmute: async () => {},
    stop() {},
  };
  const localAudioTrack = {
    ...localTrack,
    kind: "audio",
    getDeviceId: async () => "microphone",
  };
  globalThis.LivekitClient = {
    Room,
    RoomEvent: {
      ConnectionQualityChanged: "connectionQualityChanged",
      LocalTrackPublished: "localTrackPublished",
      LocalTrackUnpublished: "localTrackUnpublished",
    },
    TrackEvent: { Ended: "ended" },
    DataPacket_Kind: { RELIABLE: 0, LOSSY: 1 },
    createLocalAudioTrack: async () => localAudioTrack,
    createLocalVideoTrack: async () => localTrack,
  };

  const roomId = adapter.createRoom({ adaptiveStream: true });
  assert.deepEqual(roomConstructorOptions, { adaptiveStream: true });
  const joined = await adapter.connectRoom(
    roomId,
    "ws://example.test",
    "token",
    true,
    { autoSubscribe: false, websocketTimeout: 123 },
  );
  assert.deepEqual(connectOptions, { autoSubscribe: true, websocketTimeout: 123 });
  assert.deepEqual(joined.snapshot.active_speakers, ["student", "teacher"]);
  assert.equal(Object.getPrototypeOf(joined.snapshot.remote_participants), null);
  assert.equal(adapter.rawRoom(roomId) instanceof Room, true);
  assert.equal(adapter.rawLocalParticipant(roomId), localParticipant);
  adapter.setTrackSubscriptionPermissions(roomId, {
    allParticipantsAllowed: false,
    participantIdentities: ["student"],
  });
  assert.deepEqual(subscriptionPermissions, {
    allParticipantsAllowed: false,
    participantPermissions: [{ participantIdentity: "student", allowAll: true }],
  });
  await adapter.updateLocalParticipantAttributes(roomId, {
    role: "teacher",
    cohort: "blue",
  });
  assert.deepEqual(participantAttributes, { role: "teacher", cohort: "blue" });

  const participantSnapshot = joined.snapshot.remote_participants.student;
  const participantLocator = {
    identity: participantSnapshot.identity,
    sid: participantSnapshot.sid,
    generation: participantSnapshot.generation,
  };
  assert.equal(adapter.rawRemoteParticipant(roomId, participantLocator), remoteParticipant);
  const publicationSnapshot = participantSnapshot.track_publications.TR_remote;
  const publicationLocator = {
    participant: participantLocator,
    sid: publicationSnapshot.sid,
    generation: publicationSnapshot.generation,
  };
  assert.equal(
    adapter.rawRemotePublication(roomId, publicationLocator),
    remotePublication,
  );
  assert.deepEqual(participantSnapshot.data_tracks, {
    DT_remote: { sid: "DT_remote", name: "reactions", uses_e2ee: true },
  });
  assert.equal(participantSnapshot.track_publications.TR_unsupported_data.kind, "unknown");
  assert.equal(participantSnapshot.track_publications.DT_remote, undefined);
  assert.throws(() =>
    adapter.rawRemotePublication(roomId, {
      participant: participantLocator,
      sid: "DT_remote",
      generation: publicationSnapshot.generation,
    }),
  );

  const qualityUpdate = new Promise((resolve) => {
    adapter.activateRoom(roomId, resolve, () => {}, () => {}, () => {});
  });
  const sdkRoom = adapter.rawRoom(roomId);
  sdkRoom.emit(
    globalThis.LivekitClient.RoomEvent.ConnectionQualityChanged,
    "poor",
    remoteParticipant,
  );
  sdkRoom.remoteParticipants.set(remoteParticipant.identity, { ...remoteParticipant });
  assert.deepEqual((await qualityUpdate).events, []);
  sdkRoom.remoteParticipants.set(remoteParticipant.identity, remoteParticipant);

  const remoteDescriptor = adapter.resolveRemoteMediaTrack(
    roomId,
    publicationLocator,
    publicationSnapshot.media_generation,
    () => {},
  );
  assert.deepEqual(remoteDescriptor, {
    id: 1,
    kind: "video",
    generation: publicationSnapshot.media_generation,
  });
  assert.equal(adapter.rawRemoteMediaTrack(remoteDescriptor.id), remoteTrack);
  assert.equal(await adapter.rawRemoteRtcStatsReport(remoteDescriptor.id), remoteStats);
  assert.deepEqual(await adapter.remoteVideoReceiverStatistics(remoteDescriptor.id), {
    timestamp: 100,
    jitter_buffer_delay: null,
    packets_lost: null,
    packets_received: 7,
    bytes_received: null,
    stream_id: null,
    jitter: null,
    frames_decoded: 6,
    frames_dropped: null,
    frames_received: null,
    frame_width: null,
    frame_height: null,
    fir_count: null,
    pli_count: null,
    nack_count: null,
    decoder_implementation: null,
    mime_type: null,
  });

  const localTrackId = await new Promise((resolve, reject) => {
    adapter.createCameraVideoTrack({}, {}, (success, value) =>
      success ? resolve(value) : reject(value),
    );
  });
  await adapter.publishLocalVideoTrack(
    roomId,
    localTrackId,
    1,
    { name: "typed-camera", videoCodec: "vp8" },
    { source: "screen_share", degradationPreference: "maintain-framerate" },
    (previousId, sid, muted) => {
      replacements.push({ previousId, sid, muted });
      return previousId + 1;
    },
    () => {},
  );
  assert.deepEqual(publishOptions, {
    degradationPreference: "maintain-framerate",
    name: "typed-camera",
    source: "camera",
    videoCodec: "vp8",
  });
  assert.equal(adapter.rawLocalPublication(localTrackId, 1, "video").trackSid, "TR_local");
  assert.equal(await adapter.rawLocalRtcStatsReport(localTrackId, 1, "video"), localStats);
  assert.deepEqual(await adapter.localVideoSenderStatistics(localTrackId, 1), [{
    timestamp: 200,
    packets_sent: 8,
    bytes_sent: null,
    jitter: null,
    packets_lost: null,
    round_trip_time: null,
    stream_id: null,
    fir_count: null,
    pli_count: null,
    nack_count: null,
    rid: null,
    frame_width: null,
    frame_height: null,
    frames_per_second: null,
    frames_sent: 5,
    quality_limitation_reason: null,
    quality_limitation_durations: null,
    quality_limitation_resolution_changes: null,
    retransmitted_packets_sent: null,
    target_bitrate: null,
  }]);

  const previousPublication = localParticipant.trackPublications.get("TR_local");
  sdkRoom.emit(globalThis.LivekitClient.RoomEvent.LocalTrackUnpublished, previousPublication);
  localParticipant.trackPublications.delete("TR_local");
  const replacementPublication = {
    ...previousPublication,
    trackSid: "TR_reconnected",
    isMuted: true,
  };
  localParticipant.trackPublications.set("TR_reconnected", replacementPublication);
  sdkRoom.emit(globalThis.LivekitClient.RoomEvent.LocalTrackPublished, replacementPublication);
  assert.deepEqual(replacements, [
    { previousId: 1, sid: null, muted: false },
    { previousId: 1, sid: "TR_reconnected", muted: true },
  ]);
  assert.throws(() => adapter.rawLocalPublication(localTrackId, 1, "video"));
  assert.equal(adapter.rawLocalPublication(localTrackId, 2, "video"), replacementPublication);

  const directReplacement = {
    ...replacementPublication,
    trackSid: "TR_direct_replacement",
    isMuted: false,
  };
  localParticipant.trackPublications.clear();
  localParticipant.trackPublications.set(directReplacement.trackSid, directReplacement);
  sdkRoom.emit(globalThis.LivekitClient.RoomEvent.LocalTrackPublished, directReplacement);
  assert.deepEqual(replacements.slice(-2), [
    { previousId: 2, sid: null, muted: false },
    { previousId: 2, sid: "TR_direct_replacement", muted: false },
  ]);
  assert.throws(() => adapter.rawLocalPublication(localTrackId, 2, "video"));
  assert.equal(adapter.rawLocalPublication(localTrackId, 3, "video"), directReplacement);

  const localAudioTrackId = await new Promise((resolve, reject) => {
    adapter.createMicrophoneAudioTrack({}, {}, (success, value) =>
      success ? resolve(value) : reject(value),
    );
  });
  await adapter.publishLocalAudioTrack(
    roomId,
    localAudioTrackId,
    1,
    { audioCodec: "opus", name: "typed-microphone", dtx: true, red: false },
    { source: "screen_share_audio", name: "raw-microphone", dtx: false, red: true },
    (previousId) => previousId + 1,
    () => {},
  );
  assert.deepEqual(audioPublishOptions, {
    source: "microphone",
    name: "typed-microphone",
    dtx: true,
    red: false,
  });

  const rpcCause = Object.assign(new Error("transport exploded"), { name: "NetworkSdkError" });
  localParticipant.performRpc = async () => {
    throw rpcCause;
  };
  const rpcFailure = await new Promise((resolve, reject) => {
    adapter.invokeParticipantRpc(
      roomId,
      {
        destinationIdentity: "student",
        method: "diagnose",
        payload: "request",
        responseTimeoutMs: 8_000,
      },
      (success, value) => (success ? reject(new Error("RPC unexpectedly succeeded")) : resolve(value)),
    );
  });
  assert.equal(rpcFailure.message, "transport exploded");
  assert.equal(rpcFailure.cause, rpcCause);
  const { cause: _rpcCause, ...rpcFailureContract } = rpcFailure;
  assert.deepEqual(rpcFailureContract, {
    terminal: false,
    permission_denied: false,
    code: null,
    message: "transport exploded",
    data: null,
  });

  let rpcInvocation;
  adapter.registerParticipantRpcMethod(roomId, "echo", (invocation) => {
    rpcInvocation = invocation;
  });
  const rpcResponse = rpcHandler({
    requestId: "request-1",
    callerIdentity: "student",
    payload: "hello",
    responseTimeout: 2_500,
  });
  assert.deepEqual(rpcInvocation, {
    id: 1,
    request_id: "request-1",
    caller_identity: "student",
    payload: "hello",
    response_timeout_ms: 2_500,
  });
  adapter.completeParticipantRpcInvocation(rpcInvocation.id, {
    success: true,
    payload: "world",
    code: null,
    message: null,
    data: null,
  });
  assert.equal(await rpcResponse, "world");

  localTrack.restartTrack = () => new Promise(() => {});
  adapter.restartLocalVideoTrack(localTrackId, () => {});
  await Promise.resolve();
  await adapter.leaveRoom(roomId, () => {});
  assert.throws(() => adapter.rawLocalPublication(localTrackId, 3, "video"));
});

test("validates constructor-installed Room methods before registering Room state", () => {
  class Room {
    constructor() {
      this.connect = async () => {};
      this.disconnect = async () => {};
    }
  }
  globalThis.LivekitClient = { Room };
  assert.throws(
    () => adapter.createRoom({}),
    /LivekitClient\.Room\.startAudio is not a function/,
  );
});

test("createRoom rejects a room whose extensions did not install a method", () => {
  // livekit-client 2.24+ copies extension methods onto each instance; a room missing one
  // (here `streamText`) is rejected before any Room state is registered.
  const sdk = contractSdk();
  delete sdk.LocalParticipant.instance.streamText;
  const Room = sdk.Room;
  sdk.Room = class extends Room {
    constructor(...args) {
      super(...args);
      this.connect = async () => {};
      this.disconnect = async () => {};
      this.startAudio = async () => {};
    }
  };
  globalThis.LivekitClient = sdk;
  assert.throws(
    () => adapter.createRoom({}),
    /LivekitClient\.LocalParticipant instance\.streamText is not a function/,
  );
});

test("concurrent leave shares completion while local media is reusable", async () => {
  let releaseDisconnect;
  const disconnectStalled = new Promise((resolve) => { releaseDisconnect = resolve; });
  const rooms = [];
  let nextPublication = 1;

  class Room {
    constructor() {
      this.listeners = new Map();
      this.localParticipant = {
        identity: "local",
        permissions: { canPublish: true },
        trackPublications: new Map(),
        publishTrack: async (track) => {
          const publication = { track, trackSid: `TR_${nextPublication++}`, isMuted: false };
          this.localParticipant.trackPublications.set(publication.trackSid, publication);
          return publication;
        },
        unpublishTrack: async (track) => {
          for (const [sid, publication] of this.localParticipant.trackPublications) {
            if (publication.track === track) this.localParticipant.trackPublications.delete(sid);
          }
        },
        setTrackSubscriptionPermissions() {},
        setMetadata: async () => {},
        setAttributes: async () => {},
        publishData: async () => {},
        sendChatMessage: async () => {},
        sendText: async () => ({ id: "TS_1", timestamp: 1 }),
        streamText() {},
        streamBytes() {},
        performRpc: async () => {},
      };
      rooms.push(this);
    }
    on(event, listener) {
      const listeners = this.listeners.get(event) || [];
      listeners.push(listener);
      this.listeners.set(event, listeners);
    }
    off(event, listener) {
      const listeners = this.listeners.get(event) || [];
      this.listeners.set(event, listeners.filter((candidate) => candidate !== listener));
    }
    connect = async () => {};
    disconnect = () => this === rooms[0] ? disconnectStalled : Promise.resolve();
    startAudio = async () => {};
    getSid = async () => "RM_cleanup";
    registerTextStreamHandler() {}
    unregisterTextStreamHandler() {}
    registerByteStreamHandler() {}
    unregisterByteStreamHandler() {}
    registerRpcMethod() {}
    unregisterRpcMethod() {}
    removeAllListeners() { this.listeners.clear(); }
  }

  const localTrack = {
    kind: "video",
    on() {},
    off() {},
    attach() {},
    detach() {},
    stop() {},
    getDeviceId: async () => "camera",
    restartTrack: async () => {},
    mute: async () => {},
    unmute: async () => {},
    getSenderStats: async () => [],
  };
  globalThis.LivekitClient = {
    Room,
    RoomEvent: Object.fromEntries(REQUIRED_ROOM_EVENTS.map((event) => [event, event])),
    TrackEvent: { Ended: "ended" },
    DataPacket_Kind: { RELIABLE: 0, LOSSY: 1 },
    createLocalVideoTrack: async () => localTrack,
  };

  const oldRoomId = adapter.createRoom({});
  const newRoomId = adapter.createRoom({});
  const trackId = await new Promise((resolve, reject) => {
    adapter.createCameraVideoTrack({}, {}, (success, value) =>
      success ? resolve(value) : reject(value),
    );
  });
  await adapter.publishLocalVideoTrack(
    oldRoomId, trackId, 1, {}, {}, () => 2, () => {},
  );

  let secondLeaveCompleted = false;
  const firstLeave = adapter.leaveRoom(oldRoomId, () => {});
  const secondLeave = adapter.leaveRoom(oldRoomId, () => { secondLeaveCompleted = true; });
  await Promise.resolve();

  let reuseFailure = null;
  try {
    await adapter.publishLocalVideoTrack(
      newRoomId, trackId, 2, {}, {}, () => 3, () => {},
    );
  } catch (error) {
    reuseFailure = error;
  }

  const secondLeaveCompletedBeforeDisconnect = secondLeaveCompleted;
  releaseDisconnect();
  await Promise.all([firstLeave, secondLeave]);
  adapter.dropRoom(newRoomId);

  assert.equal(
    secondLeaveCompletedBeforeDisconnect,
    false,
    "a concurrent leave must wait for disconnect",
  );
  assert.equal(reuseFailure, null, "local media must be reusable before disconnect completes");
});

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function installReleaseTestSdk(overrides = {}) {
  const rooms = [];
  let nextPublication = 1;
  const track = {
    kind: "video",
    on() {},
    off() {},
    attach() {},
    detach() {},
    stop() {},
    getDeviceId: async () => "camera",
    restartTrack: async () => {},
    mute: async () => {},
    unmute: async () => {},
    getSenderStats: async () => [],
  };

  class Room {
    constructor() {
      this.listeners = new Map();
      this.remoteParticipants = new Map([["remote", { identity: "remote" }]]);
      this.localParticipant = {
        identity: "local",
        permissions: { canPublish: true, canPublishData: true },
        trackPublications: new Map(),
        publishTrack: async (mediaTrack) => {
          if (overrides.publishTrack) return overrides.publishTrack.call(this, mediaTrack);
          const publication = {
            track: mediaTrack,
            trackSid: `TR_${nextPublication++}`,
            isMuted: false,
          };
          this.localParticipant.trackPublications.set(publication.trackSid, publication);
          return publication;
        },
        unpublishTrack: async (mediaTrack) => {
          for (const [sid, publication] of this.localParticipant.trackPublications) {
            if (publication.track === mediaTrack) this.localParticipant.trackPublications.delete(sid);
          }
        },
        setTrackSubscriptionPermissions() {},
        setMetadata: async () => {},
        setAttributes: async () => {},
        publishData: async () => {},
        sendChatMessage: async () => {},
        sendText: (...args) => overrides.sendText?.call(this, ...args),
        streamText: (...args) => overrides.streamText?.call(this, ...args),
        streamBytes: (...args) => overrides.streamBytes?.call(this, ...args),
        performRpc: (...args) => overrides.performRpc?.call(this, ...args),
      };
      rooms.push(this);
    }
    on(event, listener) {
      const listeners = this.listeners.get(event) || [];
      listeners.push(listener);
      this.listeners.set(event, listeners);
    }
    off(event, listener) {
      const listeners = this.listeners.get(event) || [];
      this.listeners.set(event, listeners.filter((candidate) => candidate !== listener));
    }
    emit(event, ...args) {
      for (const listener of this.listeners.get(event) || []) listener(...args);
    }
    connect(...args) { return overrides.connect?.call(this, ...args) ?? Promise.resolve(); }
    disconnect(...args) { return overrides.disconnect?.call(this, ...args) ?? Promise.resolve(); }
    startAudio = async () => {};
    getSid(...args) { return overrides.getSid?.call(this, ...args) ?? Promise.resolve("RM_release"); }
    registerTextStreamHandler(...args) { return overrides.registerTextStreamHandler?.call(this, ...args); }
    unregisterTextStreamHandler(...args) { return overrides.unregisterTextStreamHandler?.call(this, ...args); }
    registerByteStreamHandler() {}
    unregisterByteStreamHandler(...args) { return overrides.unregisterByteStreamHandler?.call(this, ...args); }
    registerRpcMethod() {}
    unregisterRpcMethod(...args) { return overrides.unregisterRpcMethod?.call(this, ...args); }
    removeAllListeners() { this.listeners.clear(); }
  }

  globalThis.LivekitClient = {
    Room,
    RoomEvent: Object.fromEntries(REQUIRED_ROOM_EVENTS.map((event) => [event, event])),
    TrackEvent: { Ended: "ended" },
    DataPacket_Kind: { RELIABLE: 0, LOSSY: 1 },
    RpcError: class RpcError extends Error {},
    createLocalVideoTrack: async () => track,
  };
  return { rooms, track };
}

test("local media remains reusable after old room disconnect rejects", async () => {
  const disconnectCause = new Error("old room disconnect failed");
  let environment;
  environment = installReleaseTestSdk({
    disconnect() {
      return this === environment.rooms[0]
        ? Promise.reject(disconnectCause)
        : Promise.resolve();
    },
  });
  const oldRoomId = adapter.createRoom({});
  const newRoomId = adapter.createRoom({});
  const trackId = await new Promise((resolve, reject) => {
    adapter.createCameraVideoTrack({}, {}, (success, value) =>
      success ? resolve(value) : reject(value),
    );
  });

  await adapter.publishLocalVideoTrack(
    oldRoomId, trackId, 1, {}, {}, () => 2, () => {},
  );
  await assert.rejects(adapter.leaveRoom(oldRoomId, () => {}), (error) => {
    assert.equal(error, disconnectCause);
    return true;
  });

  await assert.doesNotReject(() => adapter.publishLocalVideoTrack(
    newRoomId, trackId, 2, {}, {}, () => 3, () => {},
  ));
  assert.throws(() => adapter.rawLocalPublication(trackId, 1, "video"));
  assert.equal(
    adapter.rawLocalPublication(trackId, 2, "video"),
    environment.rooms[1].localParticipant.trackPublications.values().next().value,
  );

  adapter.dropRoom(newRoomId);
});

test("reentrant room drop during local publication replacement leaves the track reusable", async () => {
  const { rooms, track } = installReleaseTestSdk();
  const oldRoomId = adapter.createRoom({});
  const newRoomId = adapter.createRoom({});
  const trackId = await new Promise((resolve, reject) => {
    adapter.createCameraVideoTrack({}, {}, (success, value) =>
      success ? resolve(value) : reject(value),
    );
  });

  await adapter.publishLocalVideoTrack(
    oldRoomId,
    trackId,
    1,
    {},
    {},
    (publicationId, sid) => {
      if (sid === null) adapter.dropRoom(oldRoomId);
      return publicationId + 1;
    },
    () => {},
  );
  const replacement = { track, trackSid: "TR_replacement", isMuted: false };

  assert.doesNotThrow(() => rooms[0].emit("LocalTrackPublished", replacement));
  await assert.doesNotReject(() => adapter.publishLocalVideoTrack(
    newRoomId, trackId, 2, {}, {}, () => 3, () => {},
  ));

  adapter.dropRoom(newRoomId);
});

test("reentrant room leave during local unpublication leaves the track reusable", async () => {
  const { rooms } = installReleaseTestSdk();
  const oldRoomId = adapter.createRoom({});
  const newRoomId = adapter.createRoom({});
  const trackId = await new Promise((resolve, reject) => {
    adapter.createCameraVideoTrack({}, {}, (success, value) =>
      success ? resolve(value) : reject(value),
    );
  });
  let leave;

  await adapter.publishLocalVideoTrack(
    oldRoomId,
    trackId,
    1,
    {},
    {},
    (publicationId, sid) => {
      if (sid === null) leave = adapter.leaveRoom(oldRoomId, () => {});
      return publicationId + 1;
    },
    () => {},
  );
  const publication = rooms[0].localParticipant.trackPublications.values().next().value;

  assert.doesNotThrow(() => rooms[0].emit("LocalTrackUnpublished", publication));
  await leave;
  await assert.doesNotReject(() => adapter.publishLocalVideoTrack(
    newRoomId, trackId, 2, {}, {}, () => 3, () => {},
  ));

  adapter.dropRoom(newRoomId);
});

test("connectRoom becomes terminal when room release starts across either join await", async () => {
  for (const pendingStage of ["connect", "getSid"]) {
    const pending = deferred();
    const reachedGetSid = deferred();
    installReleaseTestSdk({
      connect: () => pendingStage === "connect" ? pending.promise : Promise.resolve(),
      getSid: () => {
        reachedGetSid.resolve();
        return pendingStage === "getSid" ? pending.promise : Promise.resolve("RM_joined");
      },
    });
    const roomId = adapter.createRoom({});
    const joining = adapter.connectRoom(roomId, "ws://example.test", "token", true, {});
    let leaving;

    if (pendingStage === "getSid") await reachedGetSid.promise;
    if (pendingStage === "connect") adapter.dropRoom(roomId);
    else leaving = adapter.leaveRoom(roomId, () => {});
    pending.resolve(pendingStage === "getSid" ? "RM_late" : undefined);

    await assert.rejects(joining, /Room Session is no longer available/, pendingStage);
    if (leaving) await leaving;
    assert.throws(() => adapter.rawRoom(roomId), /Room Session is no longer available/);
  }
});

test("room release settles every pending data stream open when one callback throws", async () => {
  const nativeOpen = deferred();
  installReleaseTestSdk({ streamText: () => nativeOpen.promise });
  const roomId = adapter.createRoom({});
  const firstFailure = new Error("first data stream release callback failed");
  const settled = [];

  adapter.openTextStream(
    roomId,
    { destinationIdentity: "remote", topic: "first" },
    (success) => {
      settled.push(["first", success]);
      throw firstFailure;
    },
  );
  adapter.openTextStream(
    roomId,
    { destinationIdentity: "remote", topic: "second" },
    (success) => settled.push(["second", success]),
  );
  await Promise.resolve();

  const releaseFailure = await adapter.leaveRoom(roomId, () => {}).then(
    () => null,
    (error) => error,
  );
  const settledDuringRelease = [...settled];
  nativeOpen.resolve({ info: { id: "native-late" }, write: async () => {}, close: async () => {} });
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(releaseFailure, firstFailure);
  assert.deepEqual(settledDuringRelease, [
    ["first", false],
    ["second", false],
  ]);
});

test("room release settles every pending participant RPC when one callback throws", async () => {
  const nativeCalls = [deferred(), deferred()];
  installReleaseTestSdk({ performRpc: () => nativeCalls.shift().promise });
  const roomId = adapter.createRoom({});
  const firstFailure = new Error("first participant RPC release callback failed");
  const settled = [];
  const options = {
    destinationIdentity: "remote",
    method: "pending",
    payload: "request",
    responseTimeoutMs: 1_000,
  };

  adapter.invokeParticipantRpc(roomId, options, (success) => {
    settled.push(["first", success]);
    throw firstFailure;
  });
  adapter.invokeParticipantRpc(roomId, options, (success) => {
    settled.push(["second", success]);
  });

  const releaseFailure = await adapter.leaveRoom(roomId, () => {}).then(
    () => null,
    (error) => error,
  );

  assert.equal(releaseFailure, firstFailure);
  assert.deepEqual(settled, [
    ["first", false],
    ["second", false],
  ]);
});

test("late old publication cannot replace a newer pending association or bypass serialization", async () => {
  const oldNativePublish = deferred();
  const newNativePublish = deferred();
  const oldPublishStarted = deferred();
  const newPublishStarted = deferred();
  const oldDisconnect = deferred();
  let environment;
  environment = installReleaseTestSdk({
    publishTrack(mediaTrack) {
      if (this === environment.rooms[0]) {
        oldPublishStarted.resolve();
        return oldNativePublish.promise;
      }
      newPublishStarted.resolve();
      return newNativePublish.promise;
    },
    disconnect() {
      return this === environment.rooms[0] ? oldDisconnect.promise : Promise.resolve();
    },
  });
  const oldRoomId = adapter.createRoom({});
  const newRoomId = adapter.createRoom({});
  const thirdRoomId = adapter.createRoom({});
  const trackId = await new Promise((resolve, reject) => {
    adapter.createCameraVideoTrack({}, {}, (success, value) =>
      success ? resolve(value) : reject(value),
    );
  });

  const oldPublishing = adapter.publishLocalVideoTrack(
    oldRoomId, trackId, 1, {}, {}, () => 2, () => {},
  );
  const oldOutcome = assert.rejects(oldPublishing, /Room Session is no longer available/);
  await oldPublishStarted.promise;
  const leaving = adapter.leaveRoom(oldRoomId, () => {});
  const newPublishing = adapter.publishLocalVideoTrack(
    newRoomId, trackId, 2, {}, {}, () => 3, () => {},
  );
  let newStarted = false;
  void newPublishStarted.promise.then(() => { newStarted = true; });
  await Promise.resolve();
  assert.equal(newStarted, false, "the newer publish must remain serialized behind the old publish");

  const oldPublication = { track: environment.track, trackSid: "TR_old_late", isMuted: false };
  environment.rooms[0].emit("LocalTrackPublished", oldPublication);
  oldNativePublish.resolve(oldPublication);
  await oldOutcome;
  await newPublishStarted.promise;
  await assert.rejects(
    adapter.publishLocalVideoTrack(thirdRoomId, trackId, 3, {}, {}, () => 4, () => {}),
    /already has a pending publication/,
  );

  const newPublication = { track: environment.track, trackSid: "TR_new", isMuted: false };
  newNativePublish.resolve(newPublication);
  await newPublishing;
  assert.equal(adapter.rawLocalPublication(trackId, 2, "video"), newPublication);

  oldDisconnect.resolve();
  await leaving;
  adapter.dropRoom(newRoomId);
  adapter.dropRoom(thirdRoomId);
});

function plainTextReader(info, chunks, failure = null) {
  return {
    info,
    [Symbol.asyncIterator]() {
      let index = 0;
      return {
        next: async () => {
          if (index < chunks.length) return { done: false, value: chunks[index++] };
          if (failure) throw failure;
          return { done: true, value: undefined };
        },
        return: async () => {
          globalThis.__plainTextReaderReturned = (globalThis.__plainTextReaderReturned ?? 0) + 1;
          return { done: true, value: undefined };
        },
      };
    },
  };
}

test("plain text sends through sendText with topic, attributes and destinations", async () => {
  const sent = [];
  installReleaseTestSdk({
    sendText(text, options) {
      sent.push([text, options]);
      return Promise.resolve({ id: "TS_sent", timestamp: 1_700_000_000_123 });
    },
  });
  const roomId = adapter.createRoom({});

  const result = await adapter.sendPlainText(roomId, "hello λ", {
    topic: "lk.chat",
    attributes: { kind: "chat" },
    destinationIdentities: [],
  });
  await adapter.sendPlainText(roomId, "to one", {
    topic: "lk.chat",
    attributes: {},
    destinationIdentities: ["remote"],
  });

  assert.deepEqual(result, { id: "TS_sent", timestamp_millis: 1_700_000_000_123 });
  assert.deepEqual(sent, [
    ["hello λ", { topic: "lk.chat", attributes: { kind: "chat" }, destinationIdentities: undefined }],
    ["to one", { topic: "lk.chat", attributes: {}, destinationIdentities: ["remote"] }],
  ]);
  for (const topic of ["", "~livekit-browser/flow/v1/text"]) {
    assert.throws(
      () => adapter.sendPlainText(roomId, "x", { topic, attributes: {}, destinationIdentities: [] }),
      { name: "InvalidTopicError" },
    );
  }
  assert.throws(
    () => adapter.sendPlainText(roomId, "x".repeat((1 << 20) + 1), {
      topic: "lk.chat",
      attributes: {},
      destinationIdentities: [],
    }),
    RangeError,
  );
  await adapter.leaveRoom(roomId, () => {});
});

test("plain text send requires the canPublishData grant", async () => {
  let called = false;
  const { rooms } = installReleaseTestSdk({ sendText: async () => { called = true; } });
  const roomId = adapter.createRoom({});
  rooms[0].localParticipant.permissions = { canPublish: false, canPublishData: false };
  assert.throws(
    () => adapter.sendPlainText(roomId, "x", { topic: "lk.chat", attributes: {}, destinationIdentities: [] }),
    { name: "PermissionDeniedError" },
  );
  assert.equal(called, false);
  await adapter.leaveRoom(roomId, () => {});
});

test("plain text handlers read whole texts and report failures", async () => {
  const handlers = new Map();
  installReleaseTestSdk({
    registerTextStreamHandler(topic, handler) {
      if (handlers.has(topic)) {
        const error = new Error(`A text stream handler for topic "${topic}" has already been set.`);
        error.name = "DataStreamError";
        error.reasonName = "HandlerAlreadyRegistered";
        throw error;
      }
      handlers.set(topic, handler);
    },
    unregisterTextStreamHandler(topic) {
      handlers.delete(topic);
    },
  });
  const roomId = adapter.createRoom({});
  const received = [];
  const registration = adapter.registerPlainTextHandler(roomId, "lk.chat", (text) => received.push(text));

  assert.throws(() => adapter.registerPlainTextHandler(roomId, "lk.chat", () => {}), {
    reasonName: "HandlerAlreadyRegistered",
  });
  assert.throws(() => adapter.registerPlainTextHandler(roomId, "~livekit-browser/x", () => {}), {
    name: "InvalidTopicError",
  });

  const handler = handlers.get("lk.chat");
  const info = (id, extra = {}) => ({ id, topic: "lk.chat", timestamp: 42, attributes: { a: "1" }, ...extra });
  handler(plainTextReader(info("TS_whole"), ["hel", "lo ", "λ"]), { identity: "remote" });
  handler(plainTextReader(info("TS_declared", { size: (1 << 20) + 1 }), ["x"]), { identity: "remote" });
  handler(plainTextReader(info("TS_long"), ["x".repeat(1 << 19), "x".repeat(1 << 19), "x"]), { identity: "remote" });
  const ended = new Error("Room disconnected in the middle of receiving data");
  ended.reasonName = "AbnormalEnd";
  handler(plainTextReader(info("TS_cut"), ["par"], ended), { identity: "remote" });
  await new Promise((resolve) => setTimeout(resolve, 0));

  const byId = Object.fromEntries(received.map((text) => [text.id, text]));
  assert.deepEqual(byId.TS_whole, {
    id: "TS_whole",
    topic: "lk.chat",
    sender_identity: "remote",
    attributes: { a: "1" },
    timestamp_millis: 42,
    text: "hello λ",
    failure: null,
  });
  assert.equal(byId.TS_declared.failure, "TooLarge");
  assert.equal(byId.TS_declared.text, null);
  assert.equal(byId.TS_long.failure, "TooLarge");
  assert.equal(byId.TS_cut.failure, "AbnormalEnd");
  assert.equal(received.length, 4);

  // Unregistering frees the SDK topic and stops later deliveries.
  adapter.dropPlainTextHandler(registration);
  assert.equal(handlers.has("lk.chat"), false);
  handler(plainTextReader(info("TS_late"), ["late"]), { identity: "remote" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(received.length, 4);

  // The topic can be registered again, and room release unregisters it.
  adapter.registerPlainTextHandler(roomId, "lk.chat", () => {});
  assert.equal(handlers.has("lk.chat"), true);
  await adapter.leaveRoom(roomId, () => {});
  assert.equal(handlers.has("lk.chat"), false);
});
