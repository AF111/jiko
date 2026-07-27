import { THEME_STORAGE_KEY } from '#/data/request-presentation.functions';
import { stringifySetCookie } from 'cookie';
import { createContext, useContext, useState, type ReactNode } from 'react';

type ThemeMode = 'light' | 'dark' | 'system';

interface AppContextValue {
	countryCode: string;
	theme: ThemeMode;
	language: string;
	changeTheme: (theme: ThemeMode) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

interface AppProviderProps {
	children: ReactNode;
	countryCode: string;
	theme: ThemeMode | 'system';
	language: string;
}

export function AppProvider({
	children,
	countryCode,
	theme: initialTheme,
	language,
}: AppProviderProps) {
	const [themeState, setThemeState] = useState<ThemeMode>(initialTheme);

	const value: AppContextValue = {
		countryCode,
		theme: themeState,
		language,
		changeTheme: (theme) => {
			// biome-ignore lint/suspicious/noDocumentCookie: eh
			document.cookie = stringifySetCookie({
				name: THEME_STORAGE_KEY,
				value: theme,
				path: '/',
				maxAge: 60 * 60 * 24 * 365, // 1 year
			});
			setThemeState(theme);
		},
	};

	return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext() {
	const context = useContext(AppContext);
	if (!context) {
		throw new Error('useAppContext must be used within a <AppProvider />');
	}
	return context;
}
