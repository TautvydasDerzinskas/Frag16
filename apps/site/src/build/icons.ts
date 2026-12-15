import sharp from "sharp";
import mark from "../../public/favicon.svg?raw";

// Render the site's mark from the vector source at each size, including the small browser fallback.
export async function iconPng(size: number) {
  return sharp(Buffer.from(mark), { density: 288 }).resize(size, size).png().toBuffer();
}

export async function faviconIco() {
  const size = 48;
  const png = await iconPng(size);
  // ICO header (6 bytes) followed by one directory entry (16 bytes) pointing to the PNG.
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2); // icon
  header.writeUInt16LE(1, 4); // image count
  header[6] = size;
  header[7] = size;
  header.writeUInt16LE(1, 10); // planes
  header.writeUInt16LE(32, 12); // bits per pixel
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(header.length, 18);
  return Buffer.concat([header, png]);
}
