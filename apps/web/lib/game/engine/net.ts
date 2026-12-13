// Network layer between the engine and our transport (the dev bridge now, the host's WebRTC bridge later).
// Extends the engine package's Net to fix how it reports "no packet waiting".
import { Net, type Packet, type SendtoSender } from "xash3d-fwgs";

/** The engine treats EWOULDBLOCK as "nothing to read"; any other errno is printed as an error each frame. */
const EWOULDBLOCK = 6;

/** The generated typings leave Module as {}; ccall is there at run time. */
type EngineModule = { ccall: (name: string, ret: "number", argTypes: [], args: []) => number };

export class GameNet extends Net {
  private errnoPtr = 0;

  constructor(sender: SendtoSender) {
    // A connect or map change arrives as a burst of packets between two frames; the default 128 can overflow.
    super(sender, { maxPackets: 1024 });
  }

  /** Queue a packet from the server, presented as coming from `from`. */
  deliver(data: ArrayBuffer, from: Pick<Packet, "ip" | "port">): void {
    this.incoming.push({ data: new Int8Array(data), ip: from.ip, port: from.port });
  }

  override recvfrom(
    fd: number,
    bufPtr: number,
    bufLen: number,
    flags: number,
    sockaddrPtr: number,
    socklenPtr: number,
  ): number {
    if (!this.incoming.isEmpty()) return super.recvfrom(fd, bufPtr, bufLen, flags, sockaddrPtr, socklenPtr);
    // Upstream writes ETIMEDOUT to the address errno's *value* points at, so the real errno stays stale
    // (usually ENOENT from a file lookup) and the engine logs "NET_QueuePacket: No such file or directory".
    const em = this.em!;
    if (!this.errnoPtr) this.errnoPtr = (em.Module as EngineModule).ccall("getErrnoLocation", "number", [], []);
    if (this.errnoPtr) em.HEAP32[this.errnoPtr >> 2] = EWOULDBLOCK;
    return -1;
  }
}
