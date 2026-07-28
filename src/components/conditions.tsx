import type { ReactNode } from 'react';

type AppEnv = 'development' | Env['APP_ENV'];

export function RenderOnEnv({
	env,
	children,
}: {
	env: AppEnv | AppEnv[];
	children: ReactNode;
}) {
	const envs = Array.isArray(env) ? env : [env];

	if (!envs.includes(__APP_ENV__)) {
		return null;
	}

	return children;
}
