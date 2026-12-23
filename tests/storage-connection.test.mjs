// Run with `yarn test` (Node 22.18 or later, which reads the .ts file directly).
import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { ConnectionStringError, parseConnectionString } from "../lib/storage-connection.ts"

const KEY = "c2VjcmV0LWtleS1mb3ItdGVzdHM="
const account = `DefaultEndpointsProtocol=https;AccountName=myfiles;AccountKey=${KEY};EndpointSuffix=core.windows.net`

describe("parseConnectionString", () => {
	it("reads the connection string the Azure portal gives", () => {
		assert.deepEqual(parseConnectionString(account), {
			kind: "key",
			accountName: "myfiles",
			accountKey: KEY,
			url: "https://myfiles.blob.core.windows.net"
		})
	})

	it("always uses https and the account's own host", () => {
		const connection = parseConnectionString(`DefaultEndpointsProtocol=http;AccountName=MyFiles;AccountKey=${KEY}`)
		assert.equal(connection.url, "https://myfiles.blob.core.windows.net")
	})

	it("accepts the account's own BlobEndpoint, and a trailing semicolon", () => {
		const connection = parseConnectionString(`${account};BlobEndpoint=https://myfiles.blob.core.windows.net/;`)
		assert.equal(connection.url, "https://myfiles.blob.core.windows.net")
	})

	it("reads a SAS connection string, taking the account from the endpoint", () => {
		const sas = "sv=2022-11-02&ss=b&srt=sco&sp=rl&se=2030-01-01T00:00:00Z&spr=https&sig=abc%2Bdef%3D"
		assert.deepEqual(
			parseConnectionString(
				`BlobEndpoint=https://myfiles.blob.core.windows.net/;QueueEndpoint=https://myfiles.queue.core.windows.net/;SharedAccessSignature=?${sas}`
			),
			{ kind: "sas", accountName: "myfiles", sas, url: "https://myfiles.blob.core.windows.net" }
		)
	})

	const refused = {
		"an empty string": "",
		"the storage emulator": "UseDevelopmentStorage=true",
		"the emulator behind a proxy": "UseDevelopmentStorage=true;DevelopmentStorageProxyUri=http://127.0.0.1:9000",
		"the emulator flag in any case, anywhere": `${account};usedevelopmentstorage=true`,
		"a BlobEndpoint on another host": `${account};BlobEndpoint=https://example.com/`,
		"a BlobEndpoint on a loopback address": `${account};BlobEndpoint=http://127.0.0.1:10000/devstoreaccount1`,
		"a BlobEndpoint over http": `${account};BlobEndpoint=http://myfiles.blob.core.windows.net`,
		"a BlobEndpoint for another account": `${account};BlobEndpoint=https://other.blob.core.windows.net`,
		"a BlobEndpoint that only starts with the right host": `${account};BlobEndpoint=https://myfiles.blob.core.windows.net.example.com`,
		"a BlobEndpoint with credentials": `${account};BlobEndpoint=https://myfiles.blob.core.windows.net@example.com/`,
		"a BlobEndpoint with a port": `${account};BlobEndpoint=https://myfiles.blob.core.windows.net:8443`,
		"a BlobEndpoint with a path": `${account};BlobEndpoint=https://myfiles.blob.core.windows.net/x`,
		"a BlobEndpoint with a query": `${account};BlobEndpoint=https://myfiles.blob.core.windows.net/?x=1`,
		"a second BlobEndpoint": `${account};BlobEndpoint=https://myfiles.blob.core.windows.net;blobendpoint=https://example.com`,
		"another endpoint suffix": `DefaultEndpointsProtocol=https;AccountName=myfiles;AccountKey=${KEY};EndpointSuffix=example.com`,
		"an account name that is a host": `DefaultEndpointsProtocol=https;AccountName=example.com/;AccountKey=${KEY}`,
		"an account name with a hyphen": `DefaultEndpointsProtocol=https;AccountName=my-files;AccountKey=${KEY}`,
		"a key that is not base64": "DefaultEndpointsProtocol=https;AccountName=myfiles;AccountKey=not a key",
		"no key and no SAS": "DefaultEndpointsProtocol=https;AccountName=myfiles",
		"a SAS that would end the query": "BlobEndpoint=https://myfiles.blob.core.windows.net;SharedAccessSignature=sv=1#@example.com",
		"something that is not a connection string": "hello"
	}

	for (const [name, value] of Object.entries(refused)) {
		it(`refuses ${name}`, () => {
			assert.throws(() => parseConnectionString(value), ConnectionStringError)
		})
	}
})
