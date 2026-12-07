declare module "omggif" {
  export class GifWriter {
    constructor(
      buf: Uint8Array | Buffer,
      width: number,
      height: number,
      options?: { loop?: number; palette?: number[] }
    );
    addFrame(
      x: number,
      y: number,
      width: number,
      height: number,
      indexedPixels: Uint8Array | number[],
      options?: {
        palette?: number[];
        delay?: number;
        disposal?: number;
        transparent?: number;
      }
    ): number;
    end(): number;
  }
}

