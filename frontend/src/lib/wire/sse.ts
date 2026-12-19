/** Incremental parser for the `data: <json>\n\n` stream (keep-alive comments and [DONE] are skipped). */
export class SseParser {
  private buf = "";

  push(chunk: string): unknown[] {
    this.buf += chunk;
    const out: unknown[] = [];
    let i: number;
    while ((i = this.buf.indexOf("\n\n")) >= 0) {
      const block = this.buf.slice(0, i);
      this.buf = this.buf.slice(i + 2);
      for (const line of block.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          out.push(JSON.parse(payload));
        } catch {
          /* a malformed event is dropped, never fatal */
        }
      }
    }
    return out;
  }
}
