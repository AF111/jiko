export function safeRequestLogPath(pathname: string) {
	return pathname.startsWith('/display/') ? '/display/[redacted]' : pathname;
}

export function isRpcRequestPath(pathname: string) {
	return pathname === '/api/rpc' || pathname.startsWith('/api/rpc/');
}

export function isAllowedRpcMethod(pathname: string, method: string) {
	return (
		!isRpcRequestPath(pathname) ||
		['POST', 'GET'].includes(method.toUpperCase())
	);
}
