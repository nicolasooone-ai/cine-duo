// ============================================================================
// CinéDuo — Zero-Dependency Real-Time 2-Phone Sync Engine (MQTT 3.1.1 WSS + BC)
// Works through 4G/5G NATs & Wi-Fi on static GitHub Pages with Retained State
// ============================================================================

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOPIC_PREFIX = 'cineduo/v8/room';
const BROKER_URLS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt'
];

const te = new TextEncoder();
const td = new TextDecoder();

export function generateRoomCode(len = 4) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return out;
}

export function normalizeRoomCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function encodeMqttVarint(length) {
  const bytes = [];
  let x = Math.max(0, Math.floor(length));
  do {
    let encodedByte = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) encodedByte |= 0x80;
    bytes.push(encodedByte);
  } while (x > 0);
  return new Uint8Array(bytes);
}

export function decodeMqttVarint(u8, offset = 0) {
  let multiplier = 1;
  let value = 0;
  let pos = offset;
  let encodedByte = 0;
  let count = 0;
  do {
    if (pos >= u8.length) return null; // incomplete varint
    encodedByte = u8[pos++];
    value += (encodedByte & 0x7f) * multiplier;
    multiplier *= 128;
    count++;
    if (count > 4) throw new Error('Malformed MQTT remaining length');
  } while ((encodedByte & 0x80) !== 0);
  return { value, bytesRead: count };
}

function encodeMqttString(str) {
  const bytes = te.encode(String(str));
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function concatBytes(parts) {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

export function buildConnectPacket(clientId, keepAliveSec = 60) {
  const protoHeader = new Uint8Array([
    0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, // "MQTT"
    0x04,                               // Protocol Level 4 (MQTT 3.1.1)
    0x02,                               // Clean Session
    (keepAliveSec >> 8) & 0xff,
    keepAliveSec & 0xff
  ]);
  const clientPart = encodeMqttString(clientId);
  const remLen = encodeMqttVarint(protoHeader.length + clientPart.length);
  return concatBytes([new Uint8Array([0x10]), remLen, protoHeader, clientPart]);
}

export function buildSubscribePacket(packetId, topicFilter) {
  const pid = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const topicPart = encodeMqttString(topicFilter);
  const qos = new Uint8Array([0x00]);
  const remLen = encodeMqttVarint(pid.length + topicPart.length + qos.length);
  return concatBytes([new Uint8Array([0x82]), remLen, pid, topicPart, qos]);
}

export function buildPublishPacket(topic, payloadText, retain = false) {
  const topicPart = encodeMqttString(topic);
  const payloadBytes = te.encode(String(payloadText));
  const remLen = encodeMqttVarint(topicPart.length + payloadBytes.length);
  const firstByte = retain ? 0x31 : 0x30; // QoS 0 + optional Retain bit
  return concatBytes([new Uint8Array([firstByte]), remLen, topicPart, payloadBytes]);
}

export function parseMqttFrames(u8) {
  const frames = [];
  let offset = 0;

  while (offset < u8.length) {
    if (offset + 2 > u8.length) break;
    const header = u8[offset];
    const type = (header >> 4) & 0x0f;
    const flags = header & 0x0f;
    const varint = decodeMqttVarint(u8, offset + 1);
    if (!varint) break; // need more bytes

    const frameTotal = 1 + varint.bytesRead + varint.value;
    if (offset + frameTotal > u8.length) break; // incomplete packet

    const bodyStart = offset + 1 + varint.bytesRead;
    const bodyEnd = offset + frameTotal;

    if (type === 3) {
      // PUBLISH
      const qos = (flags >> 1) & 0x03;
      let cursor = bodyStart;
      if (cursor + 2 <= bodyEnd) {
        const topicLen = (u8[cursor] << 8) | u8[cursor + 1];
        cursor += 2;
        if (cursor + topicLen <= bodyEnd) {
          const topic = td.decode(u8.subarray(cursor, cursor + topicLen));
          cursor += topicLen;
          if (qos > 0) cursor += 2; // skip packet id if broker delivers QoS 1/2
          const payload = cursor <= bodyEnd ? td.decode(u8.subarray(cursor, bodyEnd)) : '';
          frames.push({ type, flags, topic, payload });
        }
      }
    } else {
      frames.push({ type, flags, body: u8.subarray(bodyStart, bodyEnd) });
    }

    offset += frameTotal;
  }

  return {
    frames,
    remaining: offset < u8.length ? u8.slice(offset) : new Uint8Array(0)
  };
}

/**
 * Creates a live simultaneous Duo room synced via dual WSS MQTT brokers + BroadcastChannel.
 */
export function createLiveDuoRoom({
  roomCode,
  role = 'host',
  playerName = 'Cassandre',
  initialDeckIds = [],
  onPartnerUpdate = () => {},
  onEvent = () => {},
  onConnectionChange = () => {}
}) {
  const code = normalizeRoomCode(roomCode) || generateRoomCode();
  const senderId = `${role}-${Math.random().toString(36).slice(2, 9)}`;
  const myTopic = `${TOPIC_PREFIX}/${code}/${role}`;
  const partnerRole = role === 'host' ? 'guest' : 'host';
  const partnerTopic = `${TOPIC_PREFIX}/${code}/${partnerRole}`;
  const evtTopic = `${TOPIC_PREFIX}/${code}/evt`;
  const subTopic = `${TOPIC_PREFIX}/${code}/+`;

  let destroyed = false;
  let rev = 0;
  let lastPartnerRev = -1;
  const seenEventIds = new Set();

  let myState = {
    roomCode: code,
    role,
    senderId,
    playerName,
    joined: true,
    deckIds: Array.isArray(initialDeckIds) ? [...initialDeckIds] : [],
    status: role === 'host' ? 'lobby' : 'playing',
    index: 0,
    total: Array.isArray(initialDeckIds) ? initialDeckIds.length : 0,
    votes: {},
    chosenMovieId: null,
    rev: 0,
    ts: Date.now()
  };

  let partnerState = null;

  // Local BroadcastChannel (instant same-device multi-tab sync even offline)
  let bc = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      bc = new BroadcastChannel(`cineduo_live_${code}`);
      bc.onmessage = (ev) => {
        if (!ev?.data) return;
        handleIncomingMessage(ev.data.topic, ev.data.payload);
      };
    } catch {
      bc = null;
    }
  }

  const sockets = new Map(); // url -> { ws, ready, buf, pingTimer, reconnectTimer }

  function updateConnectionStatus() {
    let anyReady = false;
    for (const s of sockets.values()) {
      if (s.ready) { anyReady = true; break; }
    }
    onConnectionChange(anyReady);
  }

  function handleIncomingMessage(topic, payloadText) {
    if (destroyed || !payloadText) return;
    let parsed;
    try {
      parsed = JSON.parse(payloadText);
    } catch {
      return;
    }
    if (!parsed || parsed.senderId === senderId) return;

    if (topic === partnerTopic) {
      const incomingRev = Number(parsed.rev) || 0;
      const incomingTs = Number(parsed.ts) || 0;
      if (partnerState && parsed.senderId === partnerState.senderId && incomingRev < lastPartnerRev) {
        return;
      }
      if (partnerState && parsed.senderId === partnerState.senderId && incomingRev === lastPartnerRev && incomingTs <= (partnerState.ts || 0)) {
        return;
      }
      lastPartnerRev = incomingRev;
      partnerState = parsed;
      onPartnerUpdate(partnerState);
    } else if (topic === evtTopic) {
      const eid = parsed.eventId;
      if (eid && seenEventIds.has(eid)) return;
      if (eid) seenEventIds.add(eid);
      if (parsed.type === 'hello' && bc) {
        // Re-broadcast current state on local BroadcastChannel so late tabs get retained equivalent
        bc.postMessage({ topic: myTopic, payload: JSON.stringify(myState) });
      }
      onEvent(parsed);
    }
  }

  function sendPacketToAll(topic, payloadText, retain = false) {
    if (bc) {
      try { bc.postMessage({ topic, payload: payloadText }); } catch { /* noop */ }
    }
    const pkt = buildPublishPacket(topic, payloadText, retain);
    for (const entry of sockets.values()) {
      if (entry.ready && entry.ws && entry.ws.readyState === 1) {
        try { entry.ws.send(pkt); } catch { /* noop */ }
      }
    }
  }

  function connectBroker(url) {
    if (destroyed || typeof WebSocket === 'undefined') return;
    const entry = {
      ws: null,
      ready: false,
      buf: new Uint8Array(0),
      pingTimer: null,
      reconnectTimer: null
    };
    sockets.set(url, entry);

    try {
      const ws = new WebSocket(url, 'mqtt');
      ws.binaryType = 'arraybuffer';
      entry.ws = ws;

      ws.onopen = () => {
        if (destroyed) { try { ws.close(); } catch { /* noop */ } return; }
        const cid = `cd8_${code}_${Math.random().toString(36).slice(2, 8)}`;
        ws.send(buildConnectPacket(cid, 60));
      };

      ws.onmessage = (ev) => {
        if (destroyed) return;
        const chunk = ev.data instanceof ArrayBuffer
          ? new Uint8Array(ev.data)
          : new Uint8Array(0);
        if (!chunk.length) return;

        entry.buf = concatBytes([entry.buf, chunk]);
        const { frames, remaining } = parseMqttFrames(entry.buf);
        entry.buf = remaining;

        for (const f of frames) {
          if (f.type === 2) {
            // CONNACK
            entry.ready = true;
            updateConnectionStatus();
            ws.send(buildSubscribePacket(1, subTopic));
            // Publish retained state immediately so partner receives latest state
            ws.send(buildPublishPacket(myTopic, JSON.stringify(myState), true));
            entry.pingTimer = setInterval(() => {
              if (ws.readyState === 1) {
                try { ws.send(new Uint8Array([0xc0, 0x00])); } catch { /* noop */ }
              }
            }, 25000);
          } else if (f.type === 3) {
            handleIncomingMessage(f.topic, f.payload);
          }
        }
      };

      const onDrop = () => {
        entry.ready = false;
        if (entry.pingTimer) { clearInterval(entry.pingTimer); entry.pingTimer = null; }
        updateConnectionStatus();
        if (!destroyed) {
          entry.reconnectTimer = setTimeout(() => connectBroker(url), 4000);
        }
      };

      ws.onclose = onDrop;
      ws.onerror = () => {
        try { ws.close(); } catch { /* noop */ }
      };
    } catch {
      entry.ready = false;
      updateConnectionStatus();
    }
  }

  BROKER_URLS.forEach(connectBroker);

  // Immediately announce presence locally for multi-tab testing
  if (bc) {
    setTimeout(() => {
      if (destroyed || !bc) return;
      bc.postMessage({ topic: myTopic, payload: JSON.stringify(myState) });
      bc.postMessage({ topic: evtTopic, payload: JSON.stringify({ type: 'hello', senderId, eventId: `hi-${senderId}` }) });
    }, 30);
  }

  return {
    roomCode: code,
    publishState(patch = {}) {
      rev += 1;
      myState = {
        ...myState,
        ...patch,
        rev,
        ts: Date.now()
      };
      sendPacketToAll(myTopic, JSON.stringify(myState), true);
      return myState;
    },
    publishEvent(evt = {}) {
      const payload = {
        ...evt,
        senderId,
        eventId: `${senderId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ts: Date.now()
      };
      sendPacketToAll(evtTopic, JSON.stringify(payload), false);
    },
    getMyState: () => myState,
    getPartnerState: () => partnerState,
    isConnected() {
      for (const s of sockets.values()) {
        if (s.ready) return true;
      }
      return Boolean(bc);
    },
    destroy() {
      destroyed = true;
      if (bc) {
        try { bc.close(); } catch { /* noop */ }
        bc = null;
      }
      for (const entry of sockets.values()) {
        if (entry.pingTimer) clearInterval(entry.pingTimer);
        if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer);
        if (entry.ws) {
          try { entry.ws.close(); } catch { /* noop */ }
        }
      }
      sockets.clear();
    }
  };
}
