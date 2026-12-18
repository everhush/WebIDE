export interface GuestRequest {
  method: string;
  path: string;
  headers: [string, string][];
  body: Uint8Array;
}
export interface GuestResponse {
  status: number;
  headers: [string, string][];
  body: Uint8Array;
}
export function guestResponseHasBody(status: number, head = false): boolean {
  return !head && status !== 204 && status !== 205 && status !== 304;
}
const decoder = new TextDecoder("latin1");
function delimiter(bytes: Uint8Array, start: number, sequence: number[]) {
  for (let at = start; at <= bytes.length - sequence.length; at++) {
    if (sequence.every((byte, index) => bytes[at + index] === byte)) return at;
  }
  return -1;
}
export function decodeGuestResponse(bytes: Uint8Array, head = false): GuestResponse {
  if (bytes.length > 4 * 1024 * 1024) throw new Error("Preview response exceeds 4 MiB.");
  const split = delimiter(bytes, 0, [13, 10, 13, 10]);
  if (split < 0 || split > 32768) throw new Error("Guest returned invalid HTTP headers.");
  const lines = decoder.decode(bytes.subarray(0, split)).split("\r\n");
  const status = Number(/^HTTP\/1\.[01] (\d{3})\b/.exec(lines.shift() ?? "")?.[1]);
  if (status < 200 || status > 599 || !Number.isInteger(status))
    throw new Error("Guest returned unsupported HTTP status.");
  const headers: [string, string][] = [];
  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon <= 0) throw new Error("Guest returned malformed HTTP headers.");
    headers.push([line.slice(0, colon).toLowerCase(), line.slice(colon + 1).trim()]);
  }
  const values = (name: string) =>
    headers.filter(([key]) => key === name).map(([, value]) => value);
  const lengths = values("content-length");
  const transfers = values("transfer-encoding");
  if (lengths.length > 1 || transfers.length > 1 || (lengths.length && transfers.length))
    throw new Error("Guest returned ambiguous HTTP framing.");
  let body = bytes.slice(split + 4);
  if (!guestResponseHasBody(status, head)) body = new Uint8Array();
  else if (transfers.length) {
    if (transfers[0].toLowerCase() !== "chunked")
      throw new Error("Unsupported guest transfer encoding.");
    const chunks: Uint8Array[] = [];
    let offset = 0;
    for (;;) {
      const end = delimiter(body, offset, [13, 10]);
      if (end < 0 || end - offset > 128) throw new Error("Invalid HTTP chunk.");
      const raw = decoder.decode(body.subarray(offset, end)).split(";")[0];
      if (!/^[a-f0-9]+$/i.test(raw)) throw new Error("Invalid HTTP chunk size.");
      const size = Number.parseInt(raw, 16);
      if (!Number.isSafeInteger(size) || size > body.length)
        throw new Error("Invalid HTTP chunk size.");
      offset = end + 2;
      if (size === 0) {
        // A zero chunk must be followed by a complete trailer section, even
        // when there are no trailers. Never accept a truncated HTTP response.
        for (;;) {
          const trailerEnd = delimiter(body, offset, [13, 10]);
          if (trailerEnd < 0) throw new Error("Truncated HTTP chunk trailers.");
          if (trailerEnd === offset) {
            offset += 2;
            if (offset !== body.length) throw new Error("Excess HTTP response body.");
            break;
          }
          const trailer = decoder.decode(body.subarray(offset, trailerEnd));
          if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+:[^\r\n]*$/.test(trailer))
            throw new Error("Invalid HTTP chunk trailer.");
          offset = trailerEnd + 2;
        }
        break;
      }
      if (
        offset + size + 2 > body.length ||
        body[offset + size] !== 13 ||
        body[offset + size + 1] !== 10
      )
        throw new Error("Truncated HTTP chunk.");
      chunks.push(body.slice(offset, offset + size));
      offset += size + 2;
    }
    body = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
    let at = 0;
    for (const chunk of chunks) {
      body.set(chunk, at);
      at += chunk.length;
    }
  } else if (lengths.length) {
    if (!/^\d+$/.test(lengths[0])) throw new Error("Invalid HTTP content length.");
    const length = Number(lengths[0]);
    if (length !== body.length) throw new Error("Truncated or excess HTTP response body.");
  }
  if (values("content-encoding").some((value) => value !== "identity"))
    throw new Error("Guest must serve identity content encoding for preview.");
  return {
    status,
    body,
    headers: headers.filter(([name]) =>
      ["content-type", "location", "content-language"].includes(name),
    ),
  };
}
