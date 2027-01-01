// mammoth ships no types for the zip and XML helpers its own reader uses.
declare module "mammoth/lib/zipfile.js" {
  interface DocxZip {
    exists(name: string): boolean;
    read(name: string, encoding: "utf-8"): Promise<string>;
    write(name: string, contents: string): void;
    toArrayBuffer(): Promise<ArrayBuffer>;
  }
  export function openArrayBuffer(
    bytes: ArrayBuffer | Uint8Array,
  ): Promise<DocxZip>;
}

declare module "mammoth/lib/xml/index.js" {
  export type XmlNode =
    | { type: "text"; value: string }
    | {
        type: "element";
        name: string;
        attributes: Record<string, string | undefined>;
        children: XmlNode[];
      };
  export function readString(
    xml: string,
    prefixByNamespace: Record<string, string>,
  ): Promise<XmlNode>;
}
