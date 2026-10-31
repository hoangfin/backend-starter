export const userStatuses = ['active', 'disabled'] as const;

export const userRoles = ['user', 'admin'] as const;

export const userDisabledByValues = ['self', 'admin'] as const;

export const AVATAR_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const AVATAR_MAX_INPUT_PIXELS = 50_000_000;
export const AVATAR_SIZE = 512;
export const avatarInputFormats: ReadonlySet<string> = new Set(['jpeg', 'png', 'webp']);
