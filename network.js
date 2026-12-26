/* IRONWRECK — Real PeerJS WebRTC Multiplayer Layer (6-Digit OTP Rooms) */
window.IRONWRECK = window.IRONWRECK || {};

(function (IW) {
  const ROOM_PREFIX = 'ironwreck-otp-';

  // Multi-region STUN ICE servers + TURN relay hook for strict NAT environments.
  // Replace or extend with your own TURN credentials (e.g. coturn / Metered / Twilio) if needed.
  const ICE_CONFIG = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' },
      // Optional TURN server example:
      // { urls: 'turn:your-turn-server.example.com:3478', username: 'user', credential: 'password' }
    ],
  };

  function generateOtp() {
    return String(Math.floor(100000 + Math.random() * 900000));
  }

  class NetworkManager {
    constructor() {
      this.peer = null;
      this.conn = null;
      this.isHost = false;
      this.roomCode = '';
      this.connected = false;
      this.pingMs = 0;
      this.pingTimer = null;
      this.reconnectAttempts = 0;
      this.maxReconnectAttempts = 3;
      this.destroyedManually = false;

      // Callbacks assigned by game.js
      this.onStatus = () => {};
      this.onPeerConnected = () => {};
      this.onMessage = () => {};
      this.onDisconnected = () => {};
      this.onError = () => {};
    }

    isLibraryReady() {
      return typeof window.Peer === 'function';
    }

    _makePeerOptions() {
      return {
        debug: 1,
        config: ICE_CONFIG,
      };
    }

    createRoom(onReady) {
      this.disconnect(true);
      this.destroyedManually = false;
      this.isHost = true;
      this.reconnectAttempts = 0;

      if (!this.isLibraryReady()) {
        this.onError('PeerJS library failed to load. Check internet connection.');
        return;
      }

      const tryCode = (attempt) => {
        if (attempt > 5) {
          this.onError('Could not allocate an open 6-digit room code. Try again.');
          return;
        }
        const otp = generateOtp();
        const peerId = ROOM_PREFIX + otp;
        this.onStatus('Allocating 6-digit room on PeerServer…');

        try {
          const peer = new window.Peer(peerId, this._makePeerOptions());
          this.peer = peer;

          peer.on('open', () => {
            this.roomCode = otp;
            this.onStatus('Waiting for opponent to enter code…');
            if (onReady) onReady(otp);
          });

          peer.on('connection', (incoming) => {
            // Reject duplicate connections when already paired
            if (this.conn && this.conn.open) {
              incoming.on('open', () => {
                incoming.send({ t: 'FULL', msg: 'Room already has 2 players.' });
                setTimeout(() => incoming.close(), 120);
              });
              return;
            }
            this._attachConnection(incoming);
          });

          peer.on('error', (err) => {
            if (err && err.type === 'unavailable-id') {
              peer.destroy();
              tryCode(attempt + 1);
              return;
            }
            this._handlePeerError(err);
          });

          peer.on('disconnected', () => {
            if (!this.destroyedManually && this.peer && !this.peer.destroyed) {
              try { this.peer.reconnect(); } catch (e) {}
            }
          });
        } catch (e) {
          this.onError('WebRTC initialization failed: ' + (e.message || e));
        }
      };

      tryCode(0);
    }

    joinRoom(otpInput) {
      const code = String(otpInput || '').replace(/\D/g, '').slice(0, 6);
      if (code.length !== 6) {
        this.onError('Please enter a valid 6-digit room code.');
        return false;
      }

      this.disconnect(true);
      this.destroyedManually = false;
      this.isHost = false;
      this.roomCode = code;
      this.reconnectAttempts = 0;

      if (!this.isLibraryReady()) {
        this.onError('PeerJS library failed to load. Check internet connection.');
        return false;
      }

      this.onStatus(`Connecting to room ${code}…`);

      try {
        const peer = new window.Peer(undefined, this._makePeerOptions());
        this.peer = peer;

        let connectTimeout = null;
        peer.on('open', () => {
          const targetId = ROOM_PREFIX + code;
          const conn = peer.connect(targetId, {
            reliable: true,
            serialization: 'json',
          });
          connectTimeout = setTimeout(() => {
            if (!this.connected && !this.destroyedManually) {
              this.onError('Connection timed out. Verify the 6-digit code or network NAT.');
              this.disconnect(true);
            }
          }, 14000);
          conn.on('open', () => {
            if (connectTimeout) clearTimeout(connectTimeout);
          });
          this._attachConnection(conn);
        });

        peer.on('error', (err) => {
          if (connectTimeout) clearTimeout(connectTimeout);
          this._handlePeerError(err);
        });
      } catch (e) {
        this.onError('Failed to connect: ' + (e.message || e));
      }
      return true;
    }

    attemptReconnect() {
      if (!this.roomCode) {
        this.onError('No previous room code available.');
        return;
      }
      this.reconnectAttempts++;
      if (this.isHost) {
        this.onStatus('Reopening room…');
        this.createRoom(() => {});
      } else {
        this.onStatus(`Reconnecting to ${this.roomCode} (attempt ${this.reconnectAttempts})…`);
        this.joinRoom(this.roomCode);
      }
    }

    _attachConnection(conn) {
      this.conn = conn;

      conn.on('open', () => {
        this.connected = true;
        this.reconnectAttempts = 0;
        this._startHeartbeat();
        this.onStatus('Connected!');
        this.onPeerConnected({ isHost: this.isHost, roomCode: this.roomCode });
      });

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.t === 'FULL') {
          this.onError(msg.msg || 'Room is full.');
          this.disconnect(true);
          return;
        }
        if (msg.t === 'PING') {
          this.send({ t: 'PONG', ts: msg.ts });
          return;
        }
        if (msg.t === 'PONG') {
          this.pingMs = Math.max(1, Math.round(performance.now() - msg.ts));
          return;
        }
        this.onMessage(msg);
      });

      conn.on('close', () => {
        const wasConnected = this.connected;
        this.connected = false;
        this._stopHeartbeat();
        if (!this.destroyedManually && wasConnected) {
          this.onDisconnected('Opponent disconnected from the arena.');
        }
      });

      conn.on('error', (err) => {
        if (!this.destroyedManually) {
          this.onError('Peer connection error: ' + (err.message || err.type || 'Unknown'));
        }
      });
    }

    _handlePeerError(err) {
      const type = (err && err.type) || '';
      if (type === 'peer-unavailable') {
        this.onError(`Room ${this.roomCode} not found. Check the 6-digit code.`);
      } else if (type === 'network' || type === 'server-error' || type === 'socket-error') {
        this.onError('Signaling server unreachable. Check internet connection.');
      } else if (type === 'webrtc') {
        this.onError('WebRTC ICE negotiation failed (strict NAT may need TURN).');
      } else {
        this.onError(err && err.message ? err.message : 'Connection error occurred.');
      }
    }

    _startHeartbeat() {
      this._stopHeartbeat();
      this.pingTimer = setInterval(() => {
        if (this.connected) {
          this.send({ t: 'PING', ts: performance.now() });
        }
      }, 2000);
    }

    _stopHeartbeat() {
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
    }

    send(data) {
      if (this.conn && this.conn.open) {
        try {
          this.conn.send(data);
        } catch (e) {}
      }
    }

    disconnect(silent) {
      this.destroyedManually = true;
      this.connected = false;
      this._stopHeartbeat();
      if (this.conn) {
        try { this.conn.close(); } catch (e) {}
        this.conn = null;
      }
      if (this.peer) {
        try { this.peer.destroy(); } catch (e) {}
        this.peer = null;
      }
      if (!silent) {
        this.roomCode = '';
        this.onStatus('Disconnected');
      }
    }
  }

  IW.net = new NetworkManager();
})(window.IRONWRECK);
