type Handlers = Record<string, (data: string) => void>;

/** Minimal Server-Sent Events reader using React Native's built-in XHR. */
export class SseConnection {
  private xhr: XMLHttpRequest;
  private handlers: Handlers = {};
  private offset = 0;
  private buffer = '';
  private closed = false;

  constructor(url: string, onOpen: () => void, onError: () => void) {
    this.xhr = new XMLHttpRequest();
    this.xhr.open('GET', url, true);
    this.xhr.onreadystatechange = () => {
      if (this.xhr.readyState >= 2 && this.xhr.status === 200) onOpen();
      if (this.xhr.readyState === 3 || this.xhr.readyState === 4) this.readAvailable();
      if (this.xhr.readyState === 4 && !this.closed) onError();
    };
    this.xhr.onerror = () => { if (!this.closed) onError(); };
    this.xhr.send();
  }

  addEventListener(name: string, handler: (event: { data: string }) => void) {
    this.handlers[name] = (data) => handler({ data });
  }

  close() {
    this.closed = true;
    this.xhr.abort();
  }

  private readAvailable() {
    const text = this.xhr.responseText || '';
    const chunk = text.slice(this.offset);
    this.offset = text.length;
    this.buffer += chunk;
    const blocks = this.buffer.split(/\r?\n\r?\n/);
    this.buffer = blocks.pop() || '';
    for (const block of blocks) {
      let eventName = 'message';
      const data: string[] = [];
      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
      }
      this.handlers[eventName]?.(data.join('\n'));
    }
  }
}
