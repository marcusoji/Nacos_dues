declare module "json2csv" {
  export class Parser<T = Record<string, unknown>> {
    constructor(options?: { fields?: string[]; [key: string]: unknown });
    parse(data: T[]): string;
  }
}
