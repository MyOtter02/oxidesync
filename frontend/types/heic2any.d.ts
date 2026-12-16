declare module "heic2any" {
  type Heic2AnyOptions = {
    blob: Blob;
    toType?: string;
    quality?: number;
    multiple?: boolean;
    /** Seconds between GIF frames when toType is image/gif. */
    gifInterval?: number;
  };

  function heic2any(options: Heic2AnyOptions): Promise<Blob | Blob[]>;

  export default heic2any;
}
