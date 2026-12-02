declare module 'fakegato-history' {
  const fakegatoHistory: (homebridge: any) => new (
    type: string,
    accessory: any,
    options?: Record<string, unknown>,
  ) => { addEntry(entry: Record<string, number>): void; log?: any };
  export = fakegatoHistory;
}
