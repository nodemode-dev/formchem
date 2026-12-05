export type SelectionListener = (changed: ReadonlySet<string>) => void;

export class DbSelection {
  private readonly picked = new Set<string>();
  private readonly listeners = new Set<SelectionListener>();
  private anchorUid: string | null = null;
  private focusUid: string | null = null;

  get size(): number { return this.picked.size; }
  get focus(): string | null { return this.focusUid; }
  get anchor(): string | null { return this.anchorUid; }

  has(uid: string): boolean { return this.picked.has(uid); }
  list(): string[] { return [...this.picked]; }

  onChange(fn: SelectionListener): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  only(uid: string): void {
    const changed = new Set(this.picked);
    this.picked.clear();
    this.picked.add(uid);
    changed.add(uid);
    this.anchorUid = uid;
    this.setFocus(uid, changed);
    this.emit(changed);
  }

  toggle(uid: string): void {
    if (this.picked.has(uid)) this.picked.delete(uid);
    else this.picked.add(uid);
    this.anchorUid = uid;
    const changed = new Set([uid]);
    this.setFocus(uid, changed);
    this.emit(changed);
  }

  range(uids: readonly string[], focus: string, additive = false): void {
    const changed = new Set<string>();
    if (!additive) for (const u of this.picked) changed.add(u);
    if (!additive) this.picked.clear();
    for (const u of uids) { this.picked.add(u); changed.add(u); }
    this.setFocus(focus, changed);
    this.emit(changed);
  }

  replace(uids: readonly string[], focus: string | null = null): void {
    const changed = new Set(this.picked);
    this.picked.clear();
    for (const u of uids) { this.picked.add(u); changed.add(u); }
    this.anchorUid = focus ?? uids[0] ?? null;
    this.setFocus(focus ?? uids[0] ?? null, changed);
    this.emit(changed);
  }

  moveFocus(uid: string): void {
    const changed = new Set<string>();
    this.setFocus(uid, changed);
    this.emit(changed);
  }

  forget(uids: Iterable<string>): void {
    const changed = new Set<string>();
    for (const u of uids) {
      if (this.picked.delete(u)) changed.add(u);
      if (this.focusUid === u) { this.focusUid = null; changed.add(u); }
      if (this.anchorUid === u) this.anchorUid = null;
    }
    if (changed.size) this.emit(changed);
  }

  clear(): void {
    if (!this.picked.size && !this.focusUid) return;
    const changed = new Set(this.picked);
    if (this.focusUid) changed.add(this.focusUid);
    this.picked.clear();
    this.anchorUid = null;
    this.focusUid = null;
    this.emit(changed);
  }

  private setFocus(uid: string | null, changed: Set<string>): void {
    if (this.focusUid === uid) return;
    if (this.focusUid) changed.add(this.focusUid);
    if (uid) changed.add(uid);
    this.focusUid = uid;
  }

  private emit(changed: ReadonlySet<string>): void {
    for (const fn of this.listeners) fn(changed);
  }
}
