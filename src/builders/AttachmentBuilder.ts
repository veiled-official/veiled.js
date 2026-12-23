export type AttachmentSource = string | Uint8Array | Blob | NodeJS.ReadableStream;

export class AttachmentBuilder {
  attachment: AttachmentSource;
  name: string | null;
  description: string | null;

  constructor(attachment: AttachmentSource, data: { name?: string; description?: string } = {}) {
    this.attachment = attachment;
    this.name = data.name ?? null;
    this.description = data.description ?? null;
  }

  setFile(attachment: AttachmentSource): this {
    this.attachment = attachment;
    return this;
  }

  setName(name: string): this {
    this.name = name;
    return this;
  }

  setDescription(description: string): this {
    this.description = description;
    return this;
  }
}
