// This module is appended to the generated, verified asset map and origin policy.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!["GET", "HEAD"].includes(request.method)) return new Response("Method not allowed", {status:405});
    if (url.pathname.startsWith("/__webide_gzip/")) return new Response("Not found", {status:404});
    const asset = compressed[url.pathname];
    if (!asset && url.pathname !== "/") return env.ASSETS.fetch(request);
    url.pathname = asset ? asset.path : "/index.html";
    const response = await env.ASSETS.fetch(new Request(url,{method:request.method,headers:{"Accept-Encoding":"identity"}}));
    if (!response.ok) return response;
    const headers = new Headers(response.headers);
    for (const [key,value] of Object.entries(securityHeaders)) headers.set(key,value);
    if (!asset) return new Response(response.body,{status:response.status,headers});
    headers.set("Content-Type",asset.type);
    headers.delete("Content-Length");
    headers.delete("Content-Range");
    headers.delete("Accept-Ranges");
    headers.delete("ETag");
    headers.set("Vary","Accept-Encoding");
    const acceptsGzip = /(?:^|,)\s*gzip(?:\s*;\s*q=(?!0(?:\.0*)?\s*(?:,|$))[\d.]+)?\s*(?:,|$)/i.test(request.headers.get("Accept-Encoding")??"");
    if (acceptsGzip) {
      headers.set("Content-Encoding","gzip");
      return new Response(response.body,{status:200,headers,encodeBody:"manual"});
    }
    headers.delete("Content-Encoding");
    return new Response(response.body?.pipeThrough(new DecompressionStream("gzip"))??null,{status:200,headers});
  }
};
