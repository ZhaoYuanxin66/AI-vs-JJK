// WebSocket 联机通信封装
export class NetworkClient {
  constructor() {
    this.ws = null;
    this.handlers = new Map();
    this.connected = false;
  }

  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type).push(fn);
  }

  emitLocal(type, payload) {
    const list = this.handlers.get(type) || [];
    for (const fn of list) fn(payload);
  }

  connect() {
    return new Promise((resolve, reject) => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        resolve();
        return;
      }
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${location.host}`;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.addEventListener('open', () => {
        this.connected = true;
        resolve();
      });

      ws.addEventListener('message', (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        this.emitLocal(msg.type, msg);
      });

      ws.addEventListener('close', () => {
        this.connected = false;
        this.emitLocal('disconnect', {});
      });

      ws.addEventListener('error', (err) => {
        reject(err);
      });
    });
  }

  send(msg) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }
}
