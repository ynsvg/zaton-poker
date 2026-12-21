/* WebSocket-клиент Zaton Poker. Держит одно соединение и сообщает приложению о событиях. */

export class OnlineClient {
  constructor({ onMessage, onOpen, onClose } = {}) {
    this.onMessage = onMessage || (() => {});
    this.onOpen = onOpen || (() => {});
    this.onClose = onClose || (() => {});
    this.ws = null;
    this.connecting = null;
    this.manualClose = false;
    this.hasOpenedOnce = false;
  }

  isOpen() {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  connect() {
    if (this.isOpen()) return Promise.resolve();
    if (this.connecting) return this.connecting;
    this.manualClose = false;
    this.connecting = new Promise((resolve, reject) => {
      let settled = false;
      let ws;
      try {
        const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
        const url = `${proto}//${location.host}/ws`;
        ws = new WebSocket(url);
      } catch (err) {
        this.connecting = null;
        reject(new Error('Онлайн-режим недоступен. Запустите сервер командой npm start.'));
        return;
      }
      this.ws = ws;
      const failTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          ws.close();
        } catch {
          /* ignore */
        }
        this.connecting = null;
        reject(new Error('Сервер не отвечает. Проверьте соединение.'));
      }, 6000);

      ws.onopen = () => {
        if (settled) return;
        settled = true;
        clearTimeout(failTimer);
        this.connecting = null;
        this.hasOpenedOnce = true;
        this.onOpen();
        resolve();
      };
      ws.onmessage = (event) => {
        let data;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }
        if (data && typeof data.type === 'string') this.onMessage(data);
      };
      ws.onerror = () => {
        /* onclose обработает ошибку */
      };
      ws.onclose = () => {
        if (this.ws === ws) this.ws = null;
        if (!settled) {
          settled = true;
          clearTimeout(failTimer);
          this.connecting = null;
          reject(new Error('Не удалось подключиться к серверу. Запустите npm start и откройте http://localhost:3000'));
        } else if (!this.manualClose) {
          this.onClose();
        }
      };
    });
    return this.connecting;
  }

  send(payload) {
    if (!this.isOpen()) return false;
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  close() {
    this.manualClose = true;
    this.connecting = null;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
  }
}
