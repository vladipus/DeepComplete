export class SensitiveOverrideStore {
  private readonly allowedDocuments = new Set<string>();

  public isAllowed(documentKey: string): boolean {
    return this.allowedDocuments.has(documentKey);
  }

  public allow(documentKey: string): void {
    this.allowedDocuments.add(documentKey);
  }

  public revoke(documentKey: string): boolean {
    return this.allowedDocuments.delete(documentKey);
  }

  public clear(): void {
    this.allowedDocuments.clear();
  }
}
