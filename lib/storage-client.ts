import { BlobServiceClient, StorageSharedKeyCredential } from "@azure/storage-blob"
import { NextResponse } from "next/server"

import { ConnectionStringError, parseConnectionString } from "./storage-connection"

/**
 * The storage client for a request. The connection string arrives in the
 * Authorization header; the client is built from its checked parts only.
 *
 * Throws ConnectionStringError when the connection string can't be used.
 */
export function getBlobServiceClient(request: Request): BlobServiceClient {
	const header = request.headers.get("authorization") || ""
	const connection = parseConnectionString(header.replace(/^Bearer /, ""))

	if (connection.kind === "key") {
		return new BlobServiceClient(
			connection.url,
			new StorageSharedKeyCredential(connection.accountName, connection.accountKey)
		)
	}

	return new BlobServiceClient(`${connection.url}?${connection.sas}`)
}

/**
 * The response for a failed storage call. What Azure answered is logged here,
 * in brief, and never sent on to the caller.
 */
export function storageErrorResponse(route: string, error: unknown): NextResponse {
	if (error instanceof ConnectionStringError) {
		return NextResponse.json({ status: "fail", error: error.message }, { status: 400 })
	}

	const { name, code, statusCode } = (error ?? {}) as { name?: string; code?: string; statusCode?: number }
	console.error(`[azure-secure-files] ${route} failed`, { name, code, statusCode })

	return NextResponse.json({ status: "fail", error: "The storage request failed." }, { status: 502 })
}
