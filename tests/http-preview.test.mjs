import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeGuestResponse, guestResponseHasBody } from '../runtime/http.ts';

const encode = (value) => new TextEncoder().encode(value);
const decode = (response) => new TextDecoder().decode(response.body);
const chunked = (body) => encode('HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n' + body);

test('bodyless statuses and HEAD are safe for the Fetch Response constructor', () => {
  for (const status of [204, 205, 304]) {
    const result = decodeGuestResponse(encode('HTTP/1.1 ' + status + ' Status\r\nContent-Length: 0\r\n\r\n'));
    assert.equal(result.body.length, 0);
    assert.equal(guestResponseHasBody(status), false);
    assert.equal(new Response(guestResponseHasBody(status) ? result.body : null, { status }).status, status);
  }
  assert.equal(guestResponseHasBody(200, true), false);
  assert.equal(guestResponseHasBody(200), true);
  const head = decodeGuestResponse(encode('HTTP/1.1 200 OK\r\nContent-Length: 12\r\n\r\n'), true);
  assert.equal(head.body.length, 0);
});

test('complete chunked responses accept extensions and optional trailers', () => {
  assert.equal(decode(decodeGuestResponse(chunked('4\r\nWiki\r\n5;example=yes\r\npedia\r\n0\r\n\r\n'))), 'Wikipedia');
  assert.equal(decode(decodeGuestResponse(chunked('2\r\nOK\r\n0\r\nX-Example: value\r\n\r\n'))), 'OK');
  assert.equal(decode(decodeGuestResponse(chunked('0\r\n\r\n'))), '');
});

test('truncated, malformed and overlong chunked responses are rejected', () => {
  for (const body of ['2\r\nOK\r\n0\r\n', '0\r\nX-Test: value\r\n', '0\r\ninvalid\r\n\r\n', '0\r\n\r\nextra', '4\r\nOK\r\n']) {
    assert.throws(() => decodeGuestResponse(chunked(body)), /HTTP|chunk/i);
  }
});
