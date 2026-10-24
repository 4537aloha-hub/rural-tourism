import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, NetworkError, request } from '../utils/request';
import { networkCode, networkReason } from '../utils/network';
import { getToken, setToken } from '../utils/identity';
const runtime = globalThis as unknown as { uni: typeof uni | undefined };

test('transport failures retain a safe category without exposing request credentials', async () => {
	const previous = runtime.uni;
	const previousToken = getToken();
	try {
		for (const [errMsg, reason, code] of [
			['request:fail url not in domain list', 'domain', undefined],
			['request:fail timeout', 'timeout', undefined],
			['request:fail net::ERR_CERT_DATE_INVALID', 'tls', 'ERR_CERT_DATE_INVALID'],
			['request:fail net::ERR_NAME_NOT_RESOLVED', 'dns', 'ERR_NAME_NOT_RESOLVED'],
			['request:fail connect ECONNREFUSED secret=private', 'connection', 'ECONNREFUSED'],
			['request:fail unspecified secret=private', 'unknown', undefined],
		] as const) {
			runtime.uni = {
				request: (options: UniApp.RequestOptions) => {
					assert.equal(options.timeout, 10000);
					options.fail?.({ errMsg });
				},
			} as unknown as typeof uni;
			setToken('private-token');
			await assert.rejects(request('/villages'), (error: unknown) => {
				assert.ok(error instanceof NetworkError);
				assert.equal(error.status, 0);
				assert.equal(error.reason, reason);
				assert.equal(error.platformCode, code);
				assert.ok(!JSON.stringify(error).includes('private'));
				assert.equal(getToken(), 'private-token');
				return true;
			});
		}
	} finally {
		runtime.uni = previous;
		setToken(previousToken);
	}
});

test('HTTP authorization failures and valid responses retain the existing contract', async () => {
	const previous = runtime.uni;
	try {
		for (const statusCode of [200, 401, 403]) {
			runtime.uni = {
				request: (options: UniApp.RequestOptions) =>
					options.success?.({
						statusCode,
						data: { code: 0, data: { id: 1 } },
						header: {},
						cookies: [],
					}),
			} as unknown as typeof uni;
			if (statusCode === 200) assert.deepEqual(await request('/villages'), { id: 1 });
			else
				await assert.rejects(request('/villages'), (error: unknown) => {
					assert.ok(error instanceof ApiError);
					assert.equal(error.status, statusCode);
					assert.ok(!(error instanceof NetworkError));
					return true;
				});
		}
	} finally {
		runtime.uni = previous;
	}
});

test('TLS and DNS codes are not misreported as domain whitelist errors', () => {
	assert.equal(
		networkReason('request:fail domain name resolution failed ERR_NAME_NOT_RESOLVED'),
		'dns',
	);
	assert.equal(networkReason('request:fail SSL handshake failed'), 'tls');
	assert.equal(networkCode('request:fail token=private'), undefined);
});
