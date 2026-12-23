/**
 * Reads an Azure Storage connection string.
 *
 * The connection string comes from the app's configuration, by way of the
 * browser, so it is read here and never handed to the Azure SDK as-is. The app
 * only ever talks to the storage account's own endpoint,
 * https://<account>.blob.core.windows.net, whatever else the string says.
 *
 * Not supported: the storage emulator, custom domains, and the other Azure
 * clouds (add their suffixes to ENDPOINT_SUFFIXES if a customer needs one).
 *
 * No imports, so this file can be unit tested on its own.
 */

/** Its message is safe to show to the person configuring the app. */
export class ConnectionStringError extends Error {
	constructor(message: string) {
		super(message)
		this.name = "ConnectionStringError"
	}
}

export type StorageConnection =
	| { kind: "key"; accountName: string; accountKey: string; url: string }
	| { kind: "sas"; accountName: string; sas: string; url: string }

const ENDPOINT_SUFFIXES = ["core.windows.net"]

const ACCOUNT_NAME = /^[a-z0-9]{3,24}$/
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/
const SAS = /^[A-Za-z0-9%&=._~:+/-]+$/

function readPairs(connectionString: string): Map<string, string> {
	const pairs = new Map<string, string>()

	for (const part of connectionString.split(";")) {
		const element = part.trim()
		if (!element) continue

		const separator = element.indexOf("=")
		if (separator < 1) throw new ConnectionStringError("The connection string is not valid.")

		const name = element.slice(0, separator).trim().toLowerCase()
		if (pairs.has(name)) throw new ConnectionStringError("The connection string is not valid.")
		pairs.set(name, element.slice(separator + 1).trim())
	}

	return pairs
}

export function parseConnectionString(connectionString: string): StorageConnection {
	const pairs = readPairs(connectionString || "")
	if (!pairs.size) throw new ConnectionStringError("The connection string is missing.")

	if (pairs.has("usedevelopmentstorage") || pairs.has("developmentstorageproxyuri")) {
		throw new ConnectionStringError("The storage emulator is not supported.")
	}

	const suffix = (pairs.get("endpointsuffix") || ENDPOINT_SUFFIXES[0]).toLowerCase()
	if (!ENDPOINT_SUFFIXES.includes(suffix)) {
		throw new ConnectionStringError("The connection string must be for an Azure Storage account on core.windows.net.")
	}

	const blobEndpoint = pairs.get("blobendpoint")
	let endpoint: URL | null = null
	if (blobEndpoint) {
		try {
			endpoint = new URL(blobEndpoint)
		} catch {
			throw new ConnectionStringError("The BlobEndpoint in the connection string is not valid.")
		}
	}

	// A SAS connection string from the portal has no AccountName: the endpoint names the account.
	const accountName = (pairs.get("accountname") || endpoint?.hostname.split(".")[0] || "").toLowerCase()
	if (!ACCOUNT_NAME.test(accountName)) {
		throw new ConnectionStringError("The AccountName in the connection string is not valid.")
	}

	const host = `${accountName}.blob.${suffix}`
	if (endpoint) {
		const plain =
			endpoint.protocol === "https:" &&
			endpoint.hostname === host &&
			!endpoint.port &&
			!endpoint.username &&
			!endpoint.password &&
			endpoint.pathname === "/" &&
			!endpoint.search &&
			!endpoint.hash
		if (!plain) throw new ConnectionStringError(`The BlobEndpoint in the connection string must be https://${host}.`)
	}

	const url = `https://${host}`

	const accountKey = pairs.get("accountkey")
	if (accountKey) {
		if (!BASE64.test(accountKey)) throw new ConnectionStringError("The AccountKey in the connection string is not valid.")
		return { kind: "key", accountName, accountKey, url }
	}

	const sas = (pairs.get("sharedaccesssignature") || "").replace(/^\?/, "")
	if (sas) {
		if (!SAS.test(sas)) throw new ConnectionStringError("The SharedAccessSignature in the connection string is not valid.")
		return { kind: "sas", accountName, sas, url }
	}

	throw new ConnectionStringError("The connection string needs an AccountKey or a SharedAccessSignature.")
}
