import { randomUUID } from 'node:crypto';
import { io } from 'socket.io-client';
import { MediaStreamTrack, RTCPeerConnection, RtpHeader, RtpPacket } from 'werift';
import { AudioSource } from './audioSource.js';
import { fetchVeiledIceServers } from './iceServers.js';
import { TrackQueue } from './trackQueue.js';
import { waitForObservableState, waitForSocketConnect } from './voiceWait.js';
import { VoiceReceiver } from './VoiceReceiver.js';

const SAMPLES_PER_FRAME = 960;
const ICE_GATHER_TIMEOUT_MS = 1500;
const ICE_CONNECT_TIMEOUT_MS = 10_000;
const ACK_TIMEOUT_MS = 8000;
const PRODUCE_MAX_ATTEMPTS = 20;
const PRODUCE_RETRY_DELAY_MS = 250;

export class VoiceSession {
  constructor({ api, gatewayUrl, token, botUserId, lane, dependencies = {} }) {
    this.api = api;
    this.gatewayUrl = gatewayUrl;
    this.token = token;
    this.botUserId = botUserId;
    this.lane = lane;
    this.callType = lane.type === 'STAGE' ? 'STAGE' : 'ROOM';
    this.signalingSessionId = randomUUID();
    this.sequenceNumber = Math.floor(Math.random() * 0xffff);
    this.timestamp = Math.floor(Math.random() * 0xffffffff);
    this.ssrc = Math.floor(Math.random() * 0xffffffff);
    this.source = null;
    this.queue = new TrackQueue();
    this.left = false;
    this.socketFactory = dependencies.io ?? io;
    this.peerConnectionFactory = dependencies.createPeerConnection ?? ((config) => new RTCPeerConnection(config));
    this.createMediaStreamTrack = dependencies.createMediaStreamTrack ?? ((options) => new MediaStreamTrack(options));
    this.fetchIceServers = dependencies.fetchIceServers ?? fetchVeiledIceServers;
    this.fetcher = dependencies.fetch ?? globalThis.fetch;
    this.receiver = dependencies.receiver ?? new VoiceReceiver();
    this.producerByMid = new Map();
    this.consumeInFlight = new Map();
    this.consumeAgain = new Set();
    this.negotiationQueue = Promise.resolve();
  }

  async join() {
    if (this.left) throw new Error('This voice session has already been closed. Create a new session to join again.');
    this.socket = this.socketFactory(this.gatewayUrl, { auth: { token: `Bot ${this.token}` }, transports: ['websocket'] });
    try {
      await this.waitForConnect();
      this.voiceStateSessionId = this.socket.id;
      this.socket.on('voice:ice-candidate', (data) => this.pc?.addIceCandidate(data.candidate).catch(() => {}));
      this.socket.on('voice:sfu-migrated', () => console.warn('[voice] The SFU moved this call. Run !leave and !join again.'));
      this.socket.on('voice:new-producer', (producer) => {
        if (producer?.userId === this.botUserId || producer?.kind !== 'audio' || producer?.source !== 'audio') return;
        void this.consumeTrack(producer.userId).catch((error) => console.error('[voice] Could not subscribe to remote audio:', error.message));
      });
      this.socket.on('voice:producer-closed', (producer) => {
        if (producer?.producerId) this.receiver.detachProducer(producer.producerId);
        for (const [mid, mapped] of this.producerByMid) {
          if (mapped.producerId === producer?.producerId) this.producerByMid.delete(mid);
        }
      });
      this.socket.on('disconnect', (reason) => {
        if (this.left) return;
        this.gatewayDisconnectReason = reason;
        this.onGatewayDisconnect?.(reason);
        void this.leave();
      });

      await this.registerVoiceState();
      this.existingProducers = await this.negotiate();
      await this.publishAudio();
      await this.consumeExistingProducers(this.existingProducers);
    } catch (error) {
      await this.leave().catch(() => {});
      throw error;
    }
  }

  waitForConnect() {
    return waitForSocketConnect(this.socket, ACK_TIMEOUT_MS);
  }

  emitWithAck(event, payload) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${event} timed out.`)), ACK_TIMEOUT_MS);
      this.socket.emit(event, payload, (response) => {
        clearTimeout(timer);
        if (response?.error) reject(new Error(`${event}: ${response.error}`));
        else resolve(response);
      });
    });
  }

  async rest(path, body) {
    const res = await this.fetcher(`${this.api}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bot ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error || `HTTP ${res.status} on ${path}`);
    return data;
  }

  registerVoiceState() {
    return this.rest('/voice/join', { laneId: this.lane.id, sessionId: this.voiceStateSessionId, isMuted: false, isDeafened: false });
  }

  async negotiate() {
    const iceServers = await this.fetchIceServers({ api: this.api, token: this.token, laneId: this.lane.id });
    this.pc = this.peerConnectionFactory({
      iceServers,
    });
    this.pc.ontrack = (event) => this.handleRemoteTrack(event);
    this.track = this.createMediaStreamTrack({ kind: 'audio' });
    this.transceiver = this.pc.addTransceiver('audio', { direction: 'sendrecv' });
    this.transceiver.sender.registerTrack(this.track);

    await this.pc.setLocalDescription(await this.pc.createOffer());
    await this.waitForIceGathering();

    const response = await this.emitWithAck('voice:join-sfu', {
      callId: this.lane.id,
      userId: this.botUserId,
      offerSdp: this.pc.localDescription.sdp,
      callType: this.callType,
      sessionId: this.signalingSessionId,
    });
    if (!response.answerSdp) throw new Error('The SFU did not return an answer.');
    this.dbSessionId = response.sessionId;

    await this.pc.setRemoteDescription({ type: 'answer', sdp: response.answerSdp });
    await this.waitForIceConnected();
    this.socket.emit('voice:state-change', {
      sessionId: this.dbSessionId,
      signalingSessionId: this.signalingSessionId,
      state: 'CONNECTED',
    });
    return Array.isArray(response.existingProducers) ? response.existingProducers : [];
  }

  handleRemoteTrack(event) {
    const mid = event?.transceiver?.mid;
    const producer = typeof mid === 'string' ? this.producerByMid.get(mid) : null;
    if (!producer || event?.track?.kind !== 'audio') {
      console.warn('[voice] Ignoring a remote track without a verified audio producer mapping.');
      return;
    }
    try {
      this.receiver.attach({ mid, producer, track: event.track });
    } catch (error) {
      console.error('[voice] Could not attach the remote audio track:', error.message);
    }
  }

  async consumeExistingProducers(producers) {
    const userIds = [...new Set((Array.isArray(producers) ? producers : [])
      .filter((producer) => producer?.userId && producer.userId !== this.botUserId && producer.kind === 'audio' && producer.source === 'audio')
      .map((producer) => producer.userId))];
    for (const userId of userIds) await this.consumeTrack(userId);
  }

  consumeTrack(targetUserId) {
    if (this.left) return Promise.reject(new Error('Voice session is closed.'));
    if (typeof targetUserId !== 'string' || !targetUserId || targetUserId === this.botUserId) {
      return Promise.reject(new TypeError('A remote speaker ID is required.'));
    }
    const inFlight = this.consumeInFlight.get(targetUserId);
    if (inFlight) {
      this.consumeAgain.add(targetUserId);
      return inFlight;
    }
    const operation = (async () => {
      do {
        this.consumeAgain.delete(targetUserId);
        const next = this.negotiationQueue.then(() => this.consumeTrackNow(targetUserId));
        this.negotiationQueue = next.catch(() => {});
        await next;
      } while (this.consumeAgain.has(targetUserId) && !this.left);
    })();
    this.consumeInFlight.set(targetUserId, operation);
    return operation.finally(() => {
      if (this.consumeInFlight.get(targetUserId) === operation) this.consumeInFlight.delete(targetUserId);
    });
  }

  async consumeTrackNow(targetUserId) {
    if (this.left || !this.pc || !this.signalingSessionId) return;
    const offer = await this.emitWithAck('voice:consume', { callId: this.lane.id, targetUserId });
    if (offer.error === 'No changes to apply' || offer.error === 'No new tracks to consume') return;
    if (offer.error) throw new Error(`voice:consume: ${offer.error}`);
    if (!offer.offerSdp || !offer.negotiationId || !Number.isInteger(offer.revision) || !Array.isArray(offer.tracks) || offer.tracks.length === 0) {
      throw new Error('The SFU returned an incomplete audio consume offer.');
    }
    for (const consumed of offer.tracks) {
      const producer = consumed?.producer;
      if (typeof consumed?.consumerMid !== 'string' || !consumed.consumerMid
        || producer?.userId !== targetUserId || producer.kind !== 'audio' || producer.source !== 'audio'
        || typeof producer.producerId !== 'string' || !producer.producerId) {
        throw new Error('The SFU returned an unsupported or unverified remote producer.');
      }
      this.producerByMid.set(consumed.consumerMid, producer);
    }

    if (this.pc.signalingState && this.pc.signalingState !== 'stable') throw new Error(`Cannot consume audio while signaling is ${this.pc.signalingState}.`);
    await this.pc.setRemoteDescription({ type: 'offer', sdp: offer.offerSdp });
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    const acknowledgement = await this.emitWithAck('voice:consume-answer', {
      callId: this.lane.id,
      targetUserId,
      answerSdp: this.pc.localDescription?.sdp ?? answer.sdp,
      negotiationId: offer.negotiationId,
      revision: offer.revision,
      sessionId: this.signalingSessionId,
    });
    if (!acknowledgement.success) throw new Error(acknowledgement.error || 'The SFU rejected the remote audio answer.');
  }

  waitForIceGathering() {
    if (this.pc.iceGatheringState === 'complete') return Promise.resolve();
    return waitForObservableState(this.pc.iceGatheringStateChange, {
      isReady: (state) => state === 'complete' || this.pc.iceGatheringState === 'complete',
      isFailure: () => false,
      timeoutMs: ICE_GATHER_TIMEOUT_MS,
      timeoutMessage: 'ICE gathering timed out.',
      failureMessage: () => 'ICE gathering failed.',
    });
  }

  waitForIceConnected() {
    const isUp = () => ['connected', 'completed'].includes(this.pc.iceConnectionState);
    return waitForObservableState(this.pc.iceConnectionStateChange, {
      isReady: isUp,
      isFailure: (state) => state === 'failed' || state === 'closed',
      timeoutMs: ICE_CONNECT_TIMEOUT_MS,
      timeoutMessage: 'The media connection timed out.',
      failureMessage: (state) => `ICE ${state}.`,
    });
  }

  async publishAudio() {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.emitWithAck('voice:produce', {
          callId: this.lane.id,
          callType: this.callType,
          trackId: this.track.id,
          kind: 'audio',
          mid: this.transceiver.mid,
          source: 'audio',
        });
      } catch (error) {
        const retryable = error.message.includes('MID is not available');
        if (!retryable || attempt >= PRODUCE_MAX_ATTEMPTS) throw error;
        await new Promise((resolve) => setTimeout(resolve, PRODUCE_RETRY_DELAY_MS));
      }
    }
  }

  play(input, { onStart, onEnd, onError } = {}) {
    this.stopPlayback();
    const source = new AudioSource(input);
    this.source = source;
    let started = false;
    source.on('start', () => { if (this.source === source) onStart?.(); });
    source.on('packet', (payload) => {
      started = true;
      this.sendPacket(payload);
    });
    source.on('end', () => { if (this.source === source) { this.source = null; onEnd?.(); } });
    source.on('error', (error) => {
      if (this.source !== source) return;
      this.source = null;
      if (started) console.error('[voice] Audio error:', error.message);
      else onError?.(error);
    });
    source.start();
  }

  sendPacket(payload) {
    if (this.left) return;
    const header = new RtpHeader({
      version: 2,
      payloadType: 111,
      sequenceNumber: this.sequenceNumber,
      timestamp: this.timestamp,
      ssrc: this.ssrc,
    });
    this.sequenceNumber = (this.sequenceNumber + 1) & 0xffff;
    this.timestamp = (this.timestamp + SAMPLES_PER_FRAME) >>> 0;
    this.track.writeRtp(new RtpPacket(header, payload));
  }

  stopPlayback() {
    this.source?.stop();
    this.source = null;
  }

  pausePlayback() {
    if (!this.source) throw new Error('Nothing is playing.');
    this.source.pause();
  }

  resumePlayback() {
    if (!this.source) throw new Error('Nothing is playing.');
    this.source.resume();
  }

  get isPlaying() {
    return this.source !== null;
  }

  async leave() {
    if (this.left) return;
    this.left = true;
    this.stopPlayback();
    this.receiver.close();
    this.consumeAgain.clear();
    this.consumeInFlight.clear();
    this.socket?.emit('voice:leave-sfu', { callId: this.lane.id, callType: this.callType });
    await this.rest('/voice/leave', { laneId: this.lane.id, sessionId: this.voiceStateSessionId }).catch(() => {});
    await this.pc?.close().catch(() => {});
    this.socket?.disconnect();
    this.onClose?.();
  }
}
