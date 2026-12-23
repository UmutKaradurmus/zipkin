/** LEB128 integers for recordings: small, and with exactly one way to write a number. */
export class ByteWriter {
  readonly bytes: number[] = [];
  uint(n: number): void {
    while (n > 127) { this.bytes.push((n & 127) | 128); n >>>= 7; }
    this.bytes.push(n);
  }
  finish(): Uint8Array { return Uint8Array.from(this.bytes); }
}

export class ByteReader {
  private at = 0;
  constructor(private readonly data: Uint8Array) {}
  get done(): boolean { return this.at >= this.data.length; }
  /** null when the data ends or the number is padded or too long. */
  uint(): number | null {
    let n = 0;
    for (let shift = 0; shift <= 28; shift += 7) {
      if (this.done) return null;
      const b = this.data[this.at++]!;
      if (shift === 28 && b > 15) return null;
      n |= (b & 127) << shift;
      if (b < 128) return b === 0 && shift > 0 ? null : n >>> 0;
    }
    return null;
  }
}
