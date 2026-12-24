import { EventEmitter } from 'node:events';

export class VeiledVoiceConnection extends EventEmitter {
  constructor(options, { createSession } = {}) {
    super();
    this.options = options;
    this.createSession = createSession || (async (sessionOptions) => {
      const { VoiceSession } = await import('./VoiceSession.js');
      return new VoiceSession(sessionOptions);
    });
    this.state = 'idle';
    this.gatewayInterrupted = false;
    this.session = null;
    this.joinPromise = null;
    this.leavePromise = null;
  }

  async join() {
    if (this.state === 'connected') return this;
    if (this.joinPromise) return this.joinPromise;
    if (this.gatewayInterrupted) throw new Error('This connection was closed after a gateway interruption. Create a new voice connection after voice state cleanup completes.');
    if (this.state === 'leaving') throw new Error('The voice connection is leaving.');

    this.setState('connecting');
    this.joinPromise = (async () => {
      try {
        this.session = await this.createSession(this.options);
        this.session.onGatewayDisconnect = (reason) => this.handleGatewayDisconnect(reason);
        this.session.onClose = () => {
          if (this.state === 'leaving') this.setState('closed');
          else if (this.state !== 'failed' && this.state !== 'closed') this.setState('closed');
          this.emit('close');
        };
        if (this.state !== 'connecting') throw new Error('Voice join was cancelled before it started.');
        await this.session.join();
        if (this.state !== 'connecting') throw new Error('Voice gateway disconnected while joining.');
        this.setState('connected');
        return this;
      } catch (error) {
        if (this.state !== 'failed') this.setState('failed', error);
        await Promise.resolve(this.session?.leave?.()).catch(() => {});
        throw error;
      } finally {
        this.joinPromise = null;
      }
    })();
    return this.joinPromise;
  }

  get receiver() {
    return this.session?.receiver ?? null;
  }

  play(input, callbacks) {
    this.assertConnected();
    return this.session.play(input, callbacks);
  }

  pause() {
    this.assertConnected();
    return this.session.pausePlayback();
  }

  resume() {
    this.assertConnected();
    return this.session.resumePlayback();
  }

  stopPlayback() {
    return this.session?.stopPlayback();
  }

  async leave() {
    if (this.state === 'closed' || this.state === 'idle') {
      this.setState('closed');
      return;
    }
    if (this.leavePromise) return this.leavePromise;
    this.setState('leaving');
    this.leavePromise = (async () => {
      try {
        await this.session?.leave();
      } finally {
        this.setState('closed');
        this.leavePromise = null;
      }
    })();
    return this.leavePromise;
  }

  handleGatewayDisconnect(reason) {
    if (['leaving', 'closed', 'failed'].includes(this.state)) return;
    const error = new Error(`Voice gateway disconnected (${reason || 'unknown reason'}); the connection was closed safely. Create a new voice connection after voice state cleanup completes.`);
    this.gatewayInterrupted = true;
    this.session?.stopPlayback();
    this.setState('failed', error);
    this.emit('disconnect', reason);
    void this.session?.leave().catch(() => {});
  }

  assertConnected() {
    if (this.state !== 'connected' || !this.session) throw new Error('Voice connection is not connected. Join a new voice session first.');
  }

  setState(state, detail) {
    if (this.state === state) return;
    const previousState = this.state;
    this.state = state;
    this.emit('stateChange', state, previousState, detail);
  }
}
