const PAGE_HEADER_SIZE = 27;
const CAPTURE_PATTERN = 'OggS';

export class OggOpusDemuxer {
  constructor(onPacket) {
    this.onPacket = onPacket;
    this.buffer = Buffer.alloc(0);
    this.partialPacket = [];
  }

  push(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.readPage());
  }

  readPage() {
    if (this.buffer.length < PAGE_HEADER_SIZE) return false;
    if (this.buffer.toString('latin1', 0, 4) !== CAPTURE_PATTERN) {
      const next = this.buffer.indexOf(CAPTURE_PATTERN, 1, 'latin1');
      this.buffer = next === -1 ? Buffer.alloc(0) : this.buffer.subarray(next);
      return this.buffer.length >= PAGE_HEADER_SIZE;
    }

    const segmentCount = this.buffer[26];
    const headerSize = PAGE_HEADER_SIZE + segmentCount;
    if (this.buffer.length < headerSize) return false;

    const segmentSizes = this.buffer.subarray(PAGE_HEADER_SIZE, headerSize);
    const bodySize = segmentSizes.reduce((sum, size) => sum + size, 0);
    if (this.buffer.length < headerSize + bodySize) return false;

    let offset = headerSize;
    for (const size of segmentSizes) {
      this.partialPacket.push(this.buffer.subarray(offset, offset + size));
      offset += size;
      if (size < 255) this.finishPacket();
    }
    this.buffer = this.buffer.subarray(headerSize + bodySize);
    return true;
  }

  finishPacket() {
    const packet = Buffer.concat(this.partialPacket);
    this.partialPacket = [];
    const magic = packet.toString('latin1', 0, 8);
    if (magic === 'OpusHead' || magic === 'OpusTags') return;
    if (packet.length > 0) this.onPacket(packet);
  }
}
